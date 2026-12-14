import type { ParticipanteSala } from '../services/contrato'
import type { UsuarioPresente } from '../services/chatServices'
import type { ParVista } from '../services/mallaWebRTC'
import { MEDIOS_APAGADOS, type EstadoMedios } from '../services/webrtcSenal'
import { inicialesDeNombre } from './nombres'
import AvatarIniciales from '../components/AvatarIniciales'

/**
 * Modelo de la cuadrícula de la sala (US-09). Función pura: no abre sockets ni guarda estado.
 *
 * - Quién se muestra: uno mismo (siempre, primero) y quienes están presentes según
 *   presence:update. También quien ya está conectado en la malla WebRTC aunque su
 *   presence:update aún no haya llegado: para estar en la malla tuvo que entrar a la sala.
 *   sala.participantes NO decide quién aparece; solo aporta avatar e iniciales.
 * - Un recuadro por uid. Si alguien tiene varias pestañas (varios pares WebRTC con el mismo
 *   userId), sus medios se combinan: un medio cuenta como activo si lo está en alguna conexión.
 *   Se conserva el audio de TODAS sus conexiones.
 * - Mis otras pestañas o conexiones (pares con mi propio uid) no ocupan otro recuadro y su
 *   audio NO se reproduce: sería mi propia voz y produciría eco. Sus conexiones, video y
 *   estados no se tocan: siguen en la malla como en TS-03.
 * - Si el backend no envía el estado de medios, la señalización entrega MEDIOS_APAGADOS:
 *   se muestra apagado, nunca se supone encendido.
 */

export type EstadoConexionParticipante = 'propio' | 'conectada' | 'conectando' | 'sin-llamada'

export interface AudioRemoto {
  /** socketId de la conexión de la que sale el audio (clave estable para React). */
  clave: string
  flujo: MediaStream
}

export interface ParticipanteVista {
  uid: string
  nombre: string
  iniciales: string
  avatar?: string
  propio: boolean
  media: EstadoMedios
  /** Flujo de cámara a mostrar; null si la cámara está apagada o aún no llega. */
  camara: MediaStream | null
  /** Flujo de pantalla compartida; null si no comparte. */
  pantalla: MediaStream | null
  /** Un audio por conexión remota. Siempre vacío para uno mismo (sin eco de mis otras pestañas). */
  audios: AudioRemoto[]
  conexion: EstadoConexionParticipante
}

export interface DatosPropios {
  uid: string
  nombre: string
  iniciales: string
  avatar?: string
  media: EstadoMedios
  camara: MediaStream | null
  pantalla: MediaStream | null
}

export interface EntradaParticipantes {
  propio: DatosPropios
  /** null mientras no haya llegado presence:update (o tras perder el socket). */
  presentes: UsuarioPresente[] | null
  pares: ParVista[]
  /** Perfiles de la sala: solo para avatar e iniciales. */
  perfiles: ParticipanteSala[]
}

function combinarMedios(pares: ParVista[]): EstadoMedios {
  return pares.reduce<EstadoMedios>(
    (acumulado, par) => ({
      audio: acumulado.audio || par.media.audio,
      video: acumulado.video || par.media.video,
      screen: acumulado.screen || par.media.screen,
    }),
    MEDIOS_APAGADOS,
  )
}

function estadoConexion(pares: ParVista[]): EstadoConexionParticipante {
  if (pares.length === 0) return 'sin-llamada'
  return pares.some((par) => par.conexion === 'connected') ? 'conectada' : 'conectando'
}

export function construirParticipantes({ propio, presentes, pares, perfiles }: EntradaParticipantes): ParticipanteVista[] {
  // Orden: el de presence:update (orden de llegada en el servidor) y después quien solo esté en la malla.
  const orden: Array<{ uid: string; nombre: string; iniciales?: string; avatar?: string }> = []
  const vistos = new Set<string>([propio.uid])
  for (const usuario of presentes ?? []) {
    if (vistos.has(usuario.uid)) continue
    vistos.add(usuario.uid)
    orden.push({
      uid: usuario.uid,
      nombre: usuario.username,
      iniciales: usuario.iniciales,
      avatar: usuario.avatar,
    })
  }
  for (const par of pares) {
    if (!par.userId || vistos.has(par.userId)) continue
    vistos.add(par.userId)
    orden.push({
      uid: par.userId,
      nombre: par.userName,
      iniciales: perfiles.find((p) => p.uid === par.userId)?.iniciales,
      avatar: perfiles.find((p) => p.uid === par.userId)?.avatar,
    })
  }

  const paresPorUid = new Map<string, ParVista[]>()
  for (const par of pares) {
    if (!par.userId) continue
    const lista = paresPorUid.get(par.userId) ?? []
    lista.push(par)
    paresPorUid.set(par.userId, lista)
  }
  const perfilPorUid = new Map(perfiles.map((perfil) => [perfil.uid, perfil]))

  const yo: ParticipanteVista = {
    uid: propio.uid,
    nombre: propio.nombre,
    iniciales: propio.iniciales,
    avatar: propio.avatar,
    propio: true,
    media: propio.media,
    camara: propio.media.video ? propio.camara : null,
    pantalla: propio.media.screen ? propio.pantalla : null,
    audios: [],
    conexion: 'propio',
  }

  const otros = orden.map(({ uid, nombre, iniciales, avatar }): ParticipanteVista => {
    const suyos = paresPorUid.get(uid) ?? []
    const perfil = perfilPorUid.get(uid)
    const media = combinarMedios(suyos)
    const nombreVisible = nombre.trim() || perfil?.username || 'Participante'
    return {
      uid,
      nombre: nombreVisible,
      iniciales: iniciales || perfil?.iniciales || inicialesDeNombre(nombreVisible),
      avatar: avatar || perfil?.avatar,
      propio: false,
      media,
      camara: suyos.find((par) => par.media.video && par.flujos.camara)?.flujos.camara ?? null,
      pantalla: suyos.find((par) => par.media.screen && par.flujos.pantalla)?.flujos.pantalla ?? null,
      audios: audiosDe(suyos),
      conexion: estadoConexion(suyos),
    }
  })

  return [yo, ...otros]
}

function audiosDe(pares: ParVista[]): AudioRemoto[] {
  return pares.flatMap((par) => (par.flujos.audio ? [{ clave: par.socketId, flujo: par.flujos.audio }] : []))
}
