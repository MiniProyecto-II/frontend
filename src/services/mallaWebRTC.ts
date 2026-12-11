/**
 * Malla P2P de la sala (TS-03): una RTCPeerConnection por par, de 2 a 4 participantes.
 *
 * Reglas:
 * - Ofrece quien entra: al unirse crea una conexión "impolite" con cada par que ya estaba.
 *   Quien ya estaba crea la suya como "polite" y espera la oferta.
 * - Las colisiones se resuelven con "perfect negotiation" (el polite cede y acepta la oferta ajena).
 * - Quien ofrece crea 3 transceivers fijos en este orden: audio, cámara, pantalla.
 *   Quien responde NO crea transceivers: reutiliza los que llegan con la oferta y los pone en
 *   sendrecv antes de crear la respuesta.
 * - Encender, apagar o cambiar una pista usa replaceTrack. Solo se renegocia si un transceiver
 *   no está en un modo que permita enviar (el navegador dispara negotiationneeded).
 * - Los candidatos ICE que llegan antes de la descripción remota se guardan en cola.
 *
 * No detiene las pistas locales: son de quien las creó (useMediosLocales). Sí cierra las
 * conexiones, quita sus manejadores y suelta los flujos remotos.
 */
import type { SocketChat } from './chatServices'
import { elegirConfiguracionIce, type OrigenIce } from './iceConfig'
import {
  MAX_PARTICIPANTES_MALLA,
  MEDIOS_APAGADOS,
  enviarCandidato,
  enviarDescripcion,
  enviarEstadoMedios,
  escucharSenal,
  salirMalla,
  unirseMalla,
  type EstadoMedios,
  type ParRemoto,
} from './webrtcSenal'

export type Ranura = 'audio' | 'camara' | 'pantalla'
export const RANURAS: readonly Ranura[] = ['audio', 'camara', 'pantalla']
const TIPO_RANURA: Record<Ranura, 'audio' | 'video'> = { audio: 'audio', camara: 'video', pantalla: 'video' }

export type PistasLocales = Record<Ranura, MediaStreamTrack | null>
export const SIN_PISTAS: PistasLocales = { audio: null, camara: null, pantalla: null }

export type FlujosRemotos = Record<Ranura, MediaStream | null>

/** Lo que la interfaz necesita de cada par. Objeto nuevo en cada cambio; los MediaStream se reutilizan. */
export interface ParVista {
  socketId: string
  userId: string
  userName: string
  media: EstadoMedios
  conexion: RTCPeerConnectionState
  flujos: FlujosRemotos
}

export type EstadoMalla = 'uniendo' | 'conectada' | 'sin-conexion' | 'error'

export interface OpcionesMalla {
  socket: SocketChat
  roomId: string
  pistas: PistasLocales
  medios: EstadoMedios
  cambio: (pares: ParVista[]) => void
  estado: (estado: EstadoMalla, mensaje?: string) => void
  alRelevarPantalla?: (nombrePresentador: string) => void
}

export interface Malla {
  establecerPista: (ranura: Ranura, pista: MediaStreamTrack | null) => void
  establecerMedios: (medios: EstadoMedios) => void
  cerrar: () => void
}

interface Par {
  info: ParRemoto
  pc: RTCPeerConnection
  educado: boolean
  haciendoOferta: boolean
  ignorarOferta: boolean
  aplicandoRespuesta: boolean
  candidatosPendientes: RTCIceCandidateInit[]
  transceptores: Record<Ranura, RTCRtpTransceiver> | null
  flujos: FlujosRemotos
  cola: Promise<void>
  /**
   * true cuando el estado de medios lo declaró el par: con webrtc:media-state o en peers[].media /
   * peer-joined.media del servidor. Mientras sea false (backend antiguo), el estado se deduce de las
   * pistas que llegan (mediosDePistas), lo que en Firefox no detecta cuándo el otro deja de enviar.
   */
  mediaConfirmada: boolean
}

const MAX_CANDIDATOS_EN_COLA = 200

/** Una pista remota cuenta como encendida si existe, sigue viva y está recibiendo datos (no muted). */
function pistaActiva(flujo: MediaStream | null): boolean {
  const pista = flujo?.getTracks()[0]
  return !!pista && pista.readyState === 'live' && !pista.muted
}

/**
 * Estado deducido de las pistas recibidas, para cuando no hay webrtc:media-state: si llega video o
 * audio real, no se muestra como apagado. Apagar cámara o pantalla, o silenciar el micrófono, deja
 * de enviar la pista (replaceTrack(null)) y la pista remota pasa a muted.
 */
function mediosDePistas(flujos: FlujosRemotos): EstadoMedios {
  return { audio: pistaActiva(flujos.audio), video: pistaActiva(flujos.camara), screen: pistaActiva(flujos.pantalla) }
}

function advertir(contexto: string, error?: unknown) {
  if (import.meta.env.DEV) console.warn(`[WebRTC] ${contexto}`, error ?? '')
}

// --- DIAGNÓSTICO TEMPORAL ------------------------------------------------------
// Se muestra también en producción, para comprobar el video entre redes distintas. Quitar cuando
// esté confirmado. Solo escribe tipos y protocolos: nunca IPs, puertos ni credenciales.

/** Resume los servidores ICE en uso: cuántas URL de cada tipo y de dónde salieron. */
function diagnosticarServidores(origen: OrigenIce, servidores: RTCIceServer[]) {
  const urls = servidores.flatMap((s) => (Array.isArray(s.urls) ? s.urls : [s.urls]))
  const contar = (prefijo: string) => urls.filter((u) => u.toLowerCase().startsWith(prefijo)).length
  console.info(
    `[WebRTC-diag] servidores ICE de ${origen}: STUN ${contar('stun')}, TURN ${contar('turn:')}, TURNS ${contar('turns:')}`,
  )
}

type InformeCandidato = { candidateType?: string; protocol?: string; relayProtocol?: string }

/** Lee de getStats el par de candidatos elegido y escribe si es host, srflx, prflx o relay. */
async function diagnosticarRuta(pc: RTCPeerConnection, nombre: string) {
  try {
    const informes = await pc.getStats()
    let parElegido: Record<string, unknown> | undefined
    informes.forEach((informe: Record<string, unknown>) => {
      if (informe.type === 'transport' && typeof informe.selectedCandidatePairId === 'string') {
        parElegido = informes.get(informe.selectedCandidatePairId)
      }
    })
    if (!parElegido) {
      // Firefox no informa selectedCandidatePairId: marca el par con selected.
      informes.forEach((informe: Record<string, unknown>) => {
        if (informe.type === 'candidate-pair' && (informe.selected === true
          || (informe.nominated === true && informe.state === 'succeeded'))) parElegido ??= informe
      })
    }
    if (!parElegido) {
      console.info(`[WebRTC-diag] ${nombre}: conectado, sin par de candidatos en getStats`)
      return
    }
    const local = informes.get(String(parElegido.localCandidateId)) as InformeCandidato | undefined
    const remoto = informes.get(String(parElegido.remoteCandidateId)) as InformeCandidato | undefined
    const describir = (c?: InformeCandidato) =>
      `${c?.candidateType ?? '?'}/${c?.protocol ?? '?'}${c?.relayProtocol ? ` (TURN por ${c.relayProtocol})` : ''}`
    console.info(`[WebRTC-diag] ${nombre}: local=${describir(local)} remoto=${describir(remoto)}`)
  } catch {
    console.info(`[WebRTC-diag] ${nombre}: no se pudo leer getStats`)
  }
}
// --- FIN DIAGNÓSTICO TEMPORAL ---------------------------------------------------

export function crearMalla(opciones: OpcionesMalla): Malla {
  const { socket, roomId } = opciones
  /**
   * Se fija con los iceServers del ack de join-room. Antes no se crea ninguna conexión: los pares
   * solo se crean con la malla unida (ver parEntro y descripcion).
   */
  let configuracion: RTCConfiguration = { iceServers: [] }
  const pares = new Map<string, Par>()
  /** Candidatos de pares que aún no tienen conexión (llegaron antes que la oferta). */
  const candidatosHuerfanos = new Map<string, RTCIceCandidateInit[]>()
  let pistas: PistasLocales = { ...opciones.pistas }
  let medios: EstadoMedios = { ...opciones.medios }
  let unida = false
  let cerrada = false

  function vista(par: Par): ParVista {
    return {
      socketId: par.info.socketId,
      userId: par.info.userId,
      userName: par.info.userName,
      media: par.mediaConfirmada ? { ...par.info.media } : mediosDePistas(par.flujos),
      conexion: par.pc.connectionState,
      flujos: { ...par.flujos },
    }
  }

  function avisar() {
    if (!cerrada) opciones.cambio([...pares.values()].map(vista))
  }

  /** Solo se emite con el socket conectado: así Socket.IO no acumula señales viejas para la reconexión. */
  function emitir(enviar: () => void) {
    if (!cerrada && socket.connected) enviar()
  }

  /** Serializa el trabajo asíncrono de un par (descripciones y candidatos) para evitar carreras. */
  function encolar(par: Par, tarea: () => Promise<void>) {
    par.cola = par.cola
      .then(() => (pares.get(par.info.socketId) === par && !cerrada ? tarea() : undefined))
      .catch((error) => advertir(`Señalización con ${par.info.socketId}`, error))
  }

  /**
   * Asocia los transceivers de la conexión a las ranuras. En quien responde salen de la oferta,
   * en el orden de sus m-lines (audio, cámara, pantalla).
   */
  function asignarTransceptores(par: Par): boolean {
    if (par.transceptores) return true
    const lista = par.pc.getTransceivers().filter((t) => t.direction !== 'stopped')
    if (lista.length < RANURAS.length) return false
    const asignados = {} as Record<Ranura, RTCRtpTransceiver>
    for (const [indice, ranura] of RANURAS.entries()) {
      const transceptor = lista[indice]
      if (transceptor.receiver.track.kind !== TIPO_RANURA[ranura]) {
        advertir(`La oferta de ${par.info.socketId} no trae los medios en el orden esperado.`)
        return false
      }
      asignados[ranura] = transceptor
    }
    par.transceptores = asignados
    return true
  }

  function ranuraDe(par: Par, transceptor: RTCRtpTransceiver): Ranura | null {
    if (!asignarTransceptores(par) || !par.transceptores) return null
    return RANURAS.find((ranura) => par.transceptores?.[ranura] === transceptor) ?? null
  }

  async function aplicarPista(par: Par, ranura: Ranura) {
    const transceptor = par.transceptores?.[ranura]
    if (!transceptor || par.pc.signalingState === 'closed') return
    const pista = pistas[ranura]
    // Renegociar solo si hace falta: si el transceiver no puede enviar, el cambio de dirección
    // dispara negotiationneeded y perfect negotiation se encarga del resto.
    if (pista && transceptor.direction !== 'sendrecv' && transceptor.direction !== 'sendonly') {
      transceptor.direction = 'sendrecv'
    }
    if (transceptor.sender.track === pista) return
    try {
      await transceptor.sender.replaceTrack(pista)
    } catch (error) {
      advertir(`No se pudo cambiar la pista de ${ranura} con ${par.info.socketId}`, error)
    }
  }

  async function aplicarPistas(par: Par) {
    for (const ranura of RANURAS) await aplicarPista(par, ranura)
  }

  async function agregarCandidato(par: Par, candidato: RTCIceCandidateInit) {
    try {
      await par.pc.addIceCandidate(candidato)
    } catch (error) {
      // Los candidatos de una oferta ignorada fallan a propósito; no son errores.
      if (!par.ignorarOferta) advertir(`Candidato ICE rechazado de ${par.info.socketId}`, error)
    }
  }

  async function vaciarCandidatos(par: Par) {
    const pendientes = par.candidatosPendientes.splice(0)
    for (const candidato of pendientes) await agregarCandidato(par, candidato)
  }

  function crearPar(info: ParRemoto, educado: boolean): Par {
    const pc = new RTCPeerConnection(configuracion)
    const par: Par = {
      info: { ...info, media: { ...info.media } },
      pc,
      educado,
      haciendoOferta: false,
      ignorarOferta: false,
      aplicandoRespuesta: false,
      candidatosPendientes: candidatosHuerfanos.get(info.socketId) ?? [],
      transceptores: null,
      flujos: { audio: null, camara: null, pantalla: null },
      cola: Promise.resolve(),
      mediaConfirmada: info.mediaConfirmada,
    }
    candidatosHuerfanos.delete(info.socketId)
    pares.set(info.socketId, par)

    pc.onnegotiationneeded = async () => {
      try {
        par.haciendoOferta = true
        await pc.setLocalDescription()
        const descripcion = pc.localDescription
        if (descripcion) emitir(() => enviarDescripcion(socket, roomId, info.socketId, descripcion))
      } catch (error) {
        advertir(`No se pudo crear la oferta para ${info.socketId}`, error)
      } finally {
        par.haciendoOferta = false
      }
    }

    pc.onicecandidate = ({ candidate }) => {
      // candidate null = fin de candidatos; no hace falta enviarlo.
      if (candidate) emitir(() => enviarCandidato(socket, roomId, info.socketId, candidate))
    }

    pc.ontrack = ({ track, transceiver }) => {
      const ranura = ranuraDe(par, transceiver)
      if (!ranura) return
      const actual = par.flujos[ranura]
      if (actual?.getTracks()[0] === track) return
      par.flujos[ranura] = new MediaStream([track])
      // Sin webrtc:media-state, el estado sale de la pista: se actualiza al recibir o dejar de recibir datos.
      track.addEventListener('mute', avisar)
      track.addEventListener('unmute', avisar)
      track.addEventListener('ended', avisar)
      avisar()
    }

    pc.onconnectionstatechange = () => {
      // DIAGNÓSTICO TEMPORAL: tipo de candidato al conectar, y aviso si falla.
      if (pc.connectionState === 'connected') void diagnosticarRuta(pc, par.info.userName)
      if (pc.connectionState === 'failed') console.info(`[WebRTC-diag] ${par.info.userName}: la conexión ICE falló`)
      // Solo quien ofreció reinicia ICE, para que los dos lados no lo hagan a la vez.
      if (pc.connectionState === 'failed' && !par.educado) pc.restartIce()
      avisar()
    }

    if (!educado) {
      // Quien ofrece crea los 3 transceivers. Al añadirlos se dispara negotiationneeded.
      const creados = {} as Record<Ranura, RTCRtpTransceiver>
      for (const ranura of RANURAS) {
        creados[ranura] = pc.addTransceiver(pistas[ranura] ?? TIPO_RANURA[ranura], { direction: 'sendrecv' })
      }
      par.transceptores = creados
    }
    return par
  }

  function cerrarPar(par: Par) {
    const { pc } = par
    pc.onnegotiationneeded = null
    pc.onicecandidate = null
    pc.ontrack = null
    pc.onconnectionstatechange = null
    pc.close()
    par.flujos = { audio: null, camara: null, pantalla: null }
    par.candidatosPendientes = []
    pares.delete(par.info.socketId)
  }

  function cerrarPares() {
    for (const par of [...pares.values()]) cerrarPar(par)
    candidatosHuerfanos.clear()
  }

  function hayLugar() {
    return pares.size < MAX_PARTICIPANTES_MALLA - 1
  }

  // --- Señales recibidas -----------------------------------------------------

  const quitarEscucha = escucharSenal(socket, roomId, {
    parEntro(info) {
      const existente = pares.get(info.socketId)
      if (existente) {
        // peer-joined no trae el estado de medios: se conserva el que ya se conocía.
        existente.info = { ...info, media: { ...existente.info.media } }
      } else if (unida && hayLugar()) {
        crearPar(info, true) // polite: espera la oferta del que entra
      }
      avisar()
    },

    parSalio({ socketId }) {
      const par = pares.get(socketId)
      candidatosHuerfanos.delete(socketId)
      if (par) {
        cerrarPar(par)
        avisar()
      }
    },

    descripcion({ from, fromUserId, fromUserName, description }) {
      let par = pares.get(from)
      if (!par) {
        // Oferta de alguien cuyo aviso de entrada aún no llegó: se le atiende como polite, con el
        // usuario que el servidor adjunta a la oferta (así US-09 lo agrupa con sus otras pestañas).
        if (!unida || description.type !== 'offer' || !hayLugar()) return
        par = crearPar({
          socketId: from,
          userId: fromUserId,
          userName: fromUserName || 'Participante',
          media: { ...MEDIOS_APAGADOS },
          mediaConfirmada: false,
        }, true)
        avisar()
      } else if (!par.info.userId && fromUserId) {
        par.info = { ...par.info, userId: fromUserId, userName: fromUserName || par.info.userName }
        avisar()
      }
      const actual = par
      encolar(actual, async () => {
        const { pc } = actual
        if (pc.signalingState === 'closed') return
        const listoParaOferta = !actual.haciendoOferta
          && (pc.signalingState === 'stable' || actual.aplicandoRespuesta)
        const colision = description.type === 'offer' && !listoParaOferta
        actual.ignorarOferta = !actual.educado && colision
        if (actual.ignorarOferta) return

        actual.aplicandoRespuesta = description.type === 'answer'
        try {
          await pc.setRemoteDescription(description)
        } finally {
          actual.aplicandoRespuesta = false
        }
        await vaciarCandidatos(actual)

        if (description.type === 'offer') {
          // Reutiliza los transceivers de la oferta, en sendrecv, antes de responder.
          if (asignarTransceptores(actual) && actual.transceptores) {
            for (const ranura of RANURAS) actual.transceptores[ranura].direction = 'sendrecv'
            await aplicarPistas(actual)
          }
          await pc.setLocalDescription()
          const respuesta = pc.localDescription
          if (respuesta) emitir(() => enviarDescripcion(socket, roomId, from, respuesta))
        }
      })
    },

    candidato({ from, candidate }) {
      const par = pares.get(from)
      if (!par) {
        const cola = candidatosHuerfanos.get(from) ?? []
        if (cola.length < MAX_CANDIDATOS_EN_COLA) cola.push(candidate)
        candidatosHuerfanos.set(from, cola)
        return
      }
      encolar(par, async () => {
        if (!par.pc.remoteDescription) {
          if (par.candidatosPendientes.length < MAX_CANDIDATOS_EN_COLA) par.candidatosPendientes.push(candidate)
          return
        }
        await agregarCandidato(par, candidate)
      })
    },

    estadoMedios({ socketId, userName, audio, video, screen }) {
      // Si el servidor nos apagó screen: false porque otro compañero tomó el turno de presentar
      if (socketId === socket.id && !screen && pistas.pantalla) {
        const quien = [...pares.values()].find((p) => p.info.media.screen)?.info.userName ?? 'Otro participante'
        opciones.alRelevarPantalla?.(quien)
        return
      }
      const par = pares.get(socketId)
      if (!par) return
      if (userName) par.info.userName = userName
      par.info.media = { audio, video, screen }
      par.mediaConfirmada = true
      avisar()
    },
  })

  function alDesconectar() {
    unida = false
    cerrarPares()
    avisar()
    opciones.estado('sin-conexion', 'Se perdió la conexión. La videollamada se reanudará al reconectar.')
  }
  socket.on('disconnect', alDesconectar)

  // --- Entrada a la malla ----------------------------------------------------

  opciones.estado('uniendo')
  unirseMalla(socket, roomId)
    .then(({ peers, iceServers }) => {
      if (cerrada) return
      const elegida = elegirConfiguracionIce(iceServers)
      configuracion = elegida.configuracion
      diagnosticarServidores(elegida.origen, configuracion.iceServers ?? []) // DIAGNÓSTICO TEMPORAL
      if (peers.length >= MAX_PARTICIPANTES_MALLA) {
        salirMalla(socket, roomId)
        opciones.estado('error', `La videollamada admite hasta ${MAX_PARTICIPANTES_MALLA} participantes.`)
        return
      }
      unida = true
      for (const par of peers) {
        if (!pares.has(par.socketId)) crearPar(par, false) // impolite: ofrece quien entra
      }
      emitir(() => enviarEstadoMedios(socket, roomId, medios))
      opciones.estado('conectada')
      avisar()
    })
    .catch((error: unknown) => {
      if (cerrada) return
      advertir('No se pudo entrar a la videollamada', error)
      opciones.estado('error', 'La videollamada no está disponible ahora. El chat sigue funcionando.')
    })

  // --- API -------------------------------------------------------------------

  return {
    establecerPista(ranura, pista) {
      if (cerrada || pistas[ranura] === pista) return
      pistas = { ...pistas, [ranura]: pista }
      for (const par of pares.values()) void aplicarPista(par, ranura)
    },

    establecerMedios(nuevos) {
      if (cerrada) return
      medios = { ...nuevos }
      if (unida) emitir(() => enviarEstadoMedios(socket, roomId, medios))
    },

    cerrar() {
      if (cerrada) return
      // Se avisa al servidor antes de marcarla cerrada (emitir comprueba "cerrada").
      salirMalla(socket, roomId)
      cerrada = true
      unida = false
      quitarEscucha()
      socket.off('disconnect', alDesconectar)
      cerrarPares()
    },
  }
}
