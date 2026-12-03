/**
 * Señalización WebRTC (TS-03) sobre el socket autenticado del chat.
 *
 * ⚠️ CONTRATO PROPUESTO, pendiente de acordar con Backend: backend-realtime todavía no
 * implementa estos eventos. Si Backend cambia nombres o datos, se ajusta solo este archivo.
 *
 * Requisito previo: el socket debe estar unido a la sala del chat (join-room confirmado).
 * Los pares se identifican por socketId (un mismo usuario puede tener varias pestañas).
 */
import { confirmarEvento, type SocketChat } from './chatServices'

export const EVENTOS_WEBRTC = {
  /** Cliente → servidor (ack): { roomId } → { selfId, peers } */
  unirse: 'webrtc:join',
  /** Cliente → servidor: { roomId } */
  salir: 'webrtc:leave',
  /** Servidor → los demás: { roomId, socketId, userId, userName, media } */
  parEntro: 'webrtc:peer-joined',
  /** Servidor → sala: { roomId, socketId, userId } */
  parSalio: 'webrtc:peer-left',
  /** Cliente → servidor: { roomId, to, description } · Servidor → destino: { roomId, from, description } */
  descripcion: 'webrtc:description',
  /** Cliente → servidor: { roomId, to, candidate } · Servidor → destino: { roomId, from, candidate } */
  candidato: 'webrtc:ice-candidate',
  /** Cliente → servidor: { roomId, audio, video, screen } · Servidor → sala: + { socketId, userId } */
  estadoMedios: 'webrtc:media-state',
} as const

/** Máximo de participantes en la malla (incluido uno mismo). */
export const MAX_PARTICIPANTES_MALLA = 4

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
}

export interface RespuestaUnirse {
  selfId: string
  peers: ParRemoto[]
}

export interface DescripcionRecibida {
  from: string
  description: RTCSessionDescriptionInit
}

export interface CandidatoRecibido {
  from: string
  candidate: RTCIceCandidateInit
}

export interface EstadoMediosRecibido extends EstadoMedios {
  socketId: string
  userId: string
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

function leerMedios(valor: unknown): EstadoMedios {
  const datos = esRegistro(valor) ? valor : {}
  return { audio: datos.audio === true, video: datos.video === true, screen: datos.screen === true }
}

function leerPar(valor: unknown): ParRemoto | null {
  if (!esRegistro(valor) || !esTextoCorto(valor.socketId) || !esTextoCorto(valor.userId)) return null
  return {
    socketId: valor.socketId,
    userId: valor.userId,
    userName: esTextoCorto(valor.userName, 120) ? valor.userName : 'Participante',
    media: leerMedios(valor.media),
  }
}

// ---------------------------------------------------------------------------
// Envío
// ---------------------------------------------------------------------------

/** Entra a la malla de la sala. Devuelve el socketId propio y los pares que ya estaban. */
export async function unirseMalla(socket: SocketChat, roomId: string): Promise<RespuestaUnirse> {
  const datos = await confirmarEvento<unknown>(socket, EVENTOS_WEBRTC.unirse, { roomId })
  if (!esRegistro(datos) || !esTextoCorto(datos.selfId) || !Array.isArray(datos.peers)) {
    throw new Error('El servidor respondió a la videollamada con un formato inesperado.')
  }
  const selfId = datos.selfId
  const peers = datos.peers
    .map(leerPar)
    .filter((par): par is ParRemoto => par !== null && par.socketId !== selfId)
  return { selfId, peers }
}

/** Sale de la malla. Sin ack: debe funcionar también al cerrar la pestaña. */
export function salirMalla(socket: SocketChat, roomId: string): void {
  if (socket.connected) socket.emit(EVENTOS_WEBRTC.salir, { roomId })
}

export function enviarDescripcion(
  socket: SocketChat,
  roomId: string,
  to: string,
  description: RTCSessionDescriptionInit,
): void {
  // Se envía un objeto plano: RTCSessionDescription no siempre se serializa igual.
  socket.emit(EVENTOS_WEBRTC.descripcion, {
    roomId,
    to,
    description: { type: description.type, sdp: description.sdp ?? '' },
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
  socket.emit(EVENTOS_WEBRTC.candidato, { roomId, to, candidate: plano })
}

export function enviarEstadoMedios(socket: SocketChat, roomId: string, medios: EstadoMedios): void {
  if (socket.connected) socket.emit(EVENTOS_WEBRTC.estadoMedios, { roomId, ...medios })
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
  const alDescripcion = (datos: unknown) => {
    if (!deEstaSala(datos) || !esTextoCorto(datos.from) || !esDescripcion(datos.description)) return
    manejadores.descripcion({ from: datos.from, description: datos.description })
  }
  const alCandidato = (datos: unknown) => {
    if (!deEstaSala(datos) || !esTextoCorto(datos.from) || !esCandidato(datos.candidate)) return
    manejadores.candidato({ from: datos.from, candidate: datos.candidate })
  }
  const alEstadoMedios = (datos: unknown) => {
    if (!deEstaSala(datos) || !esTextoCorto(datos.socketId)) return
    manejadores.estadoMedios({
      socketId: datos.socketId,
      userId: esTextoCorto(datos.userId) ? datos.userId : '',
      ...leerMedios(datos),
    })
  }

  socket.on(EVENTOS_WEBRTC.parEntro, alEntrar)
  socket.on(EVENTOS_WEBRTC.parSalio, alSalir)
  socket.on(EVENTOS_WEBRTC.descripcion, alDescripcion)
  socket.on(EVENTOS_WEBRTC.candidato, alCandidato)
  socket.on(EVENTOS_WEBRTC.estadoMedios, alEstadoMedios)

  return () => {
    socket.off(EVENTOS_WEBRTC.parEntro, alEntrar)
    socket.off(EVENTOS_WEBRTC.parSalio, alSalir)
    socket.off(EVENTOS_WEBRTC.descripcion, alDescripcion)
    socket.off(EVENTOS_WEBRTC.candidato, alCandidato)
    socket.off(EVENTOS_WEBRTC.estadoMedios, alEstadoMedios)
  }
}
