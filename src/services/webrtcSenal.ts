/**
 * Señalización WebRTC sobre el socket autenticado del chat, con el contrato de backend-realtime
 * (origin/main, realtime.ts y mesh.ts):
 *
 * - join-room { roomId } (alias room:join): ack { socketId, peers: [{ socketId, userId, userName }],
 *   iceServers, ... }. Repetirlo no duplica la presencia ni la malla (no reemite peer-joined).
 * - peer-joined / peer-left (servidor → demás): { roomId, socketId, userId, userName[, reason] }.
 * - webrtc-offer / webrtc-answer: { roomId, to, sdp: { type, sdp } } → { roomId, from, fromUserId,
 *   fromUserName, sdp }. webrtc-ice-candidate: { roomId, to, candidate } → { ..., candidate }.
 *   Ack { ok, data | error }. Sin callback el servidor responde con realtime:error incluso si
 *   todo salió bien: por eso siempre se emiten con callback.
 * - No hay evento para salir de la malla: el servidor quita al par al desconectarse (peer-left).
 * - El servidor no limita la malla a 4: el límite lo aplica el cliente (MAX_PARTICIPANTES_MALLA).
 * - webrtc:media-state { roomId, audio, video, screen } (ack): cada participante declara qué envía.
 *   El servidor guarda el último estado, lo reenvía a los demás con { socketId, userId } y lo
 *   entrega en peers[].media del ack de join-room a quien entra después. Con un backend antiguo
 *   (sin media en peers ni el evento), la malla deduce el estado de las pistas.
 *
 * iceServers del ack (STUN/TURN de las variables ICE_* del servidor) se validan aquí y la malla los
 * usa para sus RTCPeerConnection; si no llegan, se recurre a las VITE_* (iceConfig.ts).
 *
 * Los pares se identifican por socketId (un mismo usuario puede tener varias pestañas).
 * Si Backend cambia nombres o datos, se ajusta solo este archivo.
 */
import { confirmarEvento, type SocketChat } from './chatServices'

export const EVENTOS_WEBRTC = {
  /** Cliente → servidor (ack): { roomId } → { socketId, peers, iceServers, ... }. Es el join-room del chat. */
  unirse: 'join-room',
  /** Servidor → los demás: { roomId, socketId, userId, userName } (sin estado de medios) */
  parEntro: 'peer-joined',
  /** Servidor → sala: { roomId, socketId, userId, userName, reason, detail? } */
  parSalio: 'peer-left',
  /** Cliente → servidor (ack): { roomId, to, sdp: { type: 'offer', sdp } } · Servidor → destino: { roomId, from, fromUserId, fromUserName, sdp } */
  oferta: 'webrtc-offer',
  /** Igual que oferta, con sdp.type 'answer'. */
  respuesta: 'webrtc-answer',
  /** Cliente → servidor (ack): { roomId, to, candidate } · Servidor → destino: { roomId, from, fromUserId, fromUserName, candidate } */
  candidato: 'webrtc-ice-candidate',
  /** Cliente → servidor (ack): { roomId, audio, video, screen } · Servidor → demás de la sala: + { socketId, userId } */
  estadoMedios: 'webrtc:media-state',
} as const

/** Máximo de participantes en la malla (incluido uno mismo). */
export const MAX_PARTICIPANTES_MALLA = 12

export interface EstadoMedios {
  audio: boolean
  video: boolean
  screen: boolean
}

export const MEDIOS_APAGADOS: EstadoMedios = { audio: false, video: false, screen: false }

export interface ParRemoto {
  socketId: string
  userId: string
  userName: string
  media: EstadoMedios
  /** true si media viene declarado por el servidor (peers[].media o peer-joined.media). */
  mediaConfirmada: boolean
}

export interface RespuestaUnirse {
  selfId: string
  peers: ParRemoto[]
  /** STUN/TURN del servidor (ack de join-room). null si no vinieron o no eran válidos. */
  iceServers: RTCIceServer[] | null
}

export interface DescripcionRecibida {
  from: string
  /** Usuario del socket que envía (lo añade el servidor); '' si no vino. */
  fromUserId: string
  fromUserName: string
  description: RTCSessionDescriptionInit
}

export interface CandidatoRecibido {
  from: string
  candidate: RTCIceCandidateInit
}

export interface EstadoMediosRecibido extends EstadoMedios {
  socketId: string
  userId: string
  userName?: string
}

export interface ManejadoresSenal {
  parEntro: (par: ParRemoto) => void
  parSalio: (datos: { socketId: string; userId: string }) => void
  descripcion: (datos: DescripcionRecibida) => void
  candidato: (datos: CandidatoRecibido) => void
  estadoMedios: (datos: EstadoMediosRecibido) => void
}

// ---------------------------------------------------------------------------
// Validación: todo lo que llega por la red se comprueba antes de usarlo.
// ---------------------------------------------------------------------------

type Registro = Record<string, unknown>

function esRegistro(valor: unknown): valor is Registro {
  return typeof valor === 'object' && valor !== null
}

function esTextoCorto(valor: unknown, maximo = 256): valor is string {
  return typeof valor === 'string' && valor.length > 0 && valor.length <= maximo
}

const TIPOS_SDP: ReadonlySet<string> = new Set(['offer', 'answer', 'pranswer', 'rollback'])

function esDescripcion(valor: unknown): valor is RTCSessionDescriptionInit {
  if (!esRegistro(valor) || typeof valor.type !== 'string' || !TIPOS_SDP.has(valor.type)) return false
  // rollback no lleva SDP; los demás tipos sí.
  return valor.type === 'rollback' || (typeof valor.sdp === 'string' && valor.sdp.length <= 100_000)
}

function esCandidato(valor: unknown): valor is RTCIceCandidateInit {
  return esRegistro(valor)
    && typeof valor.candidate === 'string'
    && valor.candidate.length <= 2048
    && (valor.sdpMid === undefined || valor.sdpMid === null || typeof valor.sdpMid === 'string')
    && (valor.sdpMLineIndex === undefined || valor.sdpMLineIndex === null || Number.isInteger(valor.sdpMLineIndex))
}

/** Límites del servidor (realtime.ts): SDP ≤ 30 000 caracteres, candidato ≤ 2000. */
const SDP_MAXIMO = 30_000

function leerMedios(valor: unknown): EstadoMedios {
  const datos = esRegistro(valor) ? valor : {}
  return { audio: datos.audio === true, video: datos.video === true, screen: datos.screen === true }
}

/** ¿Trae los tres estados como booleanos? Solo entonces se considera declarado por el servidor. */
function esEstadoMedios(valor: unknown): boolean {
  return esRegistro(valor)
    && typeof valor.audio === 'boolean'
    && typeof valor.video === 'boolean'
    && typeof valor.screen === 'boolean'
}

function leerPar(valor: unknown): ParRemoto | null {
  if (!esRegistro(valor) || !esTextoCorto(valor.socketId) || !esTextoCorto(valor.userId)) return null
  return {
    socketId: valor.socketId,
    userId: valor.userId,
    userName: esTextoCorto(valor.userName, 120) ? valor.userName : 'Participante',
    media: leerMedios(valor.media),
    mediaConfirmada: esEstadoMedios(valor.media),
  }
}

const ESQUEMAS_ICE = ['stun:', 'stuns:', 'turn:', 'turns:']
const MAX_SERVIDORES_ICE = 10

function esUrlIce(valor: unknown): valor is string {
  if (typeof valor !== 'string' || valor.length > 512 || /\s/.test(valor)) return false
  const minuscula = valor.toLowerCase()
  return ESQUEMAS_ICE.some((esquema) => minuscula.startsWith(esquema) && minuscula.length > esquema.length)
}

/**
 * Valida los iceServers del ack: { urls: string | string[], username?, credential? }. Descarta
 * las URL que no son stun/stuns/turn/turns y los TURN sin usuario o credencial.
 * Devuelve null si el campo no es una lista (servidor antiguo); [] si es una lista vacía.
 */
export function leerIceServers(valor: unknown): RTCIceServer[] | null {
  if (!Array.isArray(valor)) return null
  const servidores: RTCIceServer[] = []
  for (const entrada of valor.slice(0, MAX_SERVIDORES_ICE)) {
    if (!esRegistro(entrada)) continue
    const urls = (Array.isArray(entrada.urls) ? entrada.urls : [entrada.urls]).filter(esUrlIce)
    if (urls.length === 0) continue
    const esTurn = urls.some((url) => url.toLowerCase().startsWith('turn'))
    const { username, credential } = entrada
    if (esTurn) {
      if (!esTextoCorto(username, 512) || !esTextoCorto(credential, 512)) continue
      servidores.push({ urls, username, credential })
    } else {
      servidores.push({ urls })
    }
  }
  return servidores
}

// ---------------------------------------------------------------------------
// Envío
// ---------------------------------------------------------------------------

type Confirmacion = { ok?: boolean; error?: { code?: string; message?: string } }

/**
 * Emite una señal con callback: el servidor responde por ack (sin callback emitiría realtime:error).
 * Un rechazo (p. ej. PEER_NOT_FOUND si el par ya se fue) no es grave: solo se avisa en desarrollo.
 */
function emitirSenal(socket: SocketChat, evento: string, datos: Record<string, unknown>): void {
  if (!socket.connected) return
  socket.emit(evento, datos, (respuesta: Confirmacion | undefined) => {
    if (respuesta?.ok === false && import.meta.env.DEV) {
      console.warn(`[WebRTC] ${evento} rechazado: ${respuesta.error?.code ?? '?'} ${respuesta.error?.message ?? ''}`)
    }
  })
}

/**
 * Entra a la malla de la sala repitiendo join-room (el chat ya lo hizo; repetirlo no duplica nada).
 * Devuelve el socketId propio y los pares que ya estaban.
 */
export async function unirseMalla(socket: SocketChat, roomId: string): Promise<RespuestaUnirse> {
  const datos = await confirmarEvento<unknown>(socket, EVENTOS_WEBRTC.unirse, { roomId })
  if (!esRegistro(datos) || !esTextoCorto(datos.socketId) || !Array.isArray(datos.peers)) {
    throw new Error('El servidor respondió a la videollamada con un formato inesperado.')
  }
  const selfId = datos.socketId
  const peers = datos.peers
    .map(leerPar)
    .filter((par): par is ParRemoto => par !== null && par.socketId !== selfId)
  return { selfId, peers, iceServers: leerIceServers(datos.iceServers) }
}

/**
 * El backend no tiene un evento para salir solo de la malla (room:leave también sacaría del chat):
 * al cerrar la sala se cierra el socket y el servidor avisa peer-left a los demás. No emite nada.
 */
export function salirMalla(_socket: SocketChat, _roomId: string): void {}

export function enviarDescripcion(
  socket: SocketChat,
  roomId: string,
  to: string,
  description: RTCSessionDescriptionInit,
): void {
  // Solo offer y answer viajan: el rollback del perfect negotiation es local.
  if (description.type !== 'offer' && description.type !== 'answer') return
  const sdp = description.sdp ?? ''
  if (!sdp || sdp.length > SDP_MAXIMO) {
    if (import.meta.env.DEV) console.warn(`[WebRTC] SDP ${description.type} vacío o demasiado largo (${sdp.length}).`)
    return
  }
  // Objeto plano: RTCSessionDescription no siempre se serializa igual.
  emitirSenal(socket, description.type === 'offer' ? EVENTOS_WEBRTC.oferta : EVENTOS_WEBRTC.respuesta, {
    roomId,
    to,
    sdp: { type: description.type, sdp },
  })
}

export function enviarCandidato(
  socket: SocketChat,
  roomId: string,
  to: string,
  candidate: RTCIceCandidate | RTCIceCandidateInit,
): void {
  const plano = 'toJSON' in candidate && typeof candidate.toJSON === 'function'
    ? candidate.toJSON()
    : candidate
  emitirSenal(socket, EVENTOS_WEBRTC.candidato, { roomId, to, candidate: plano })
}

/** Declara a los demás qué envía este participante (al unirse y en cada cambio). Con ack. */
export function enviarEstadoMedios(socket: SocketChat, roomId: string, medios: EstadoMedios): void {
  emitirSenal(socket, EVENTOS_WEBRTC.estadoMedios, {
    roomId,
    audio: medios.audio,
    video: medios.video,
    screen: medios.screen,
  })
}

// ---------------------------------------------------------------------------
// Recepción
// ---------------------------------------------------------------------------

/**
 * Registra los manejadores de señalización de una sala y devuelve la función que los quita.
 * Descarta en silencio los datos de otras salas o con formato incorrecto.
 */
export function escucharSenal(
  socket: SocketChat,
  roomId: string,
  manejadores: ManejadoresSenal,
): () => void {
  const deEstaSala = (datos: unknown): datos is Registro => esRegistro(datos) && datos.roomId === roomId

  const alEntrar = (datos: unknown) => {
    if (!deEstaSala(datos)) return
    const par = leerPar(datos)
    if (par) manejadores.parEntro(par)
  }
  const alSalir = (datos: unknown) => {
    if (!deEstaSala(datos) || !esTextoCorto(datos.socketId)) return
    manejadores.parSalio({
      socketId: datos.socketId,
      userId: esTextoCorto(datos.userId) ? datos.userId : '',
    })
  }
  // webrtc-offer y webrtc-answer: { from, fromUserId, fromUserName, sdp: { type, sdp } }.
  const alDescripcion = (tipo: 'offer' | 'answer') => (datos: unknown) => {
    if (!deEstaSala(datos) || !esTextoCorto(datos.from) || !esDescripcion(datos.sdp)) return
    if (datos.sdp.type !== tipo) return
    manejadores.descripcion({
      from: datos.from,
      fromUserId: esTextoCorto(datos.fromUserId) ? datos.fromUserId : '',
      fromUserName: esTextoCorto(datos.fromUserName, 120) ? datos.fromUserName : '',
      description: { type: datos.sdp.type, sdp: datos.sdp.sdp },
    })
  }
  const alOferta = alDescripcion('offer')
  const alRespuesta = alDescripcion('answer')
  const alCandidato = (datos: unknown) => {
    if (!deEstaSala(datos) || !esTextoCorto(datos.from) || !esCandidato(datos.candidate)) return
    manejadores.candidato({ from: datos.from, candidate: datos.candidate })
  }
  const alEstadoMedios = (datos: unknown) => {
    if (!deEstaSala(datos) || !esTextoCorto(datos.socketId)) return
    manejadores.estadoMedios({
      socketId: datos.socketId,
      userId: esTextoCorto(datos.userId) ? datos.userId : '',
      userName: esTextoCorto(datos.userName, 120) ? datos.userName : undefined,
      ...leerMedios(datos),
    })
  }

  socket.on(EVENTOS_WEBRTC.parEntro, alEntrar)
  socket.on(EVENTOS_WEBRTC.parSalio, alSalir)
  socket.on(EVENTOS_WEBRTC.oferta, alOferta)
  socket.on(EVENTOS_WEBRTC.respuesta, alRespuesta)
  socket.on(EVENTOS_WEBRTC.candidato, alCandidato)
  socket.on(EVENTOS_WEBRTC.estadoMedios, alEstadoMedios)

  return () => {
    socket.off(EVENTOS_WEBRTC.parEntro, alEntrar)
    socket.off(EVENTOS_WEBRTC.parSalio, alSalir)
    socket.off(EVENTOS_WEBRTC.oferta, alOferta)
    socket.off(EVENTOS_WEBRTC.respuesta, alRespuesta)
    socket.off(EVENTOS_WEBRTC.candidato, alCandidato)
    socket.off(EVENTOS_WEBRTC.estadoMedios, alEstadoMedios)
  }
}
