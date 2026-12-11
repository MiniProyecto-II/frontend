import { useCallback, useEffect, useRef, useState } from 'react'
import type { SocketChat } from '../services/chatServices'
import { useMediosLocales, type ResultadoMediosLocales } from './useMediosLocales'
import { useWebRTC, type ResultadoUseWebRTC } from './useWebRTC'

/**
 * Videollamada de la sala (TS-03 · FE-02): une medios locales y malla, y garantiza la limpieza.
 *
 * Conexiones:
 * - Se cierran al salir, desmontar, cerrar la pestaña, eliminarse la sala o perder el socket.
 * - Si se va un par, la malla cierra solo su conexión (webrtc:peer-left).
 *
 * Pistas locales (micrófono, cámara, pantalla):
 * - Se detienen al salir, desmontar (también con StrictMode), cerrar la pestaña, eliminarse la sala
 *   o si la reconexión falla definitivamente (reconnect_failed o PLAZO_RECONEXION_MS sin reconectar).
 * - Si solo se cae el socket se MANTIENEN: al reconectar llega otro socketId, se crea una malla
 *   nueva con las pistas actuales y se vuelven a enviar solas.
 *
 * El srcObject de cada <video>/<audio> lo vacía el componente que lo muestra al desmontarse.
 */

/** Evento existente de backend-realtime: { roomId, roomName }. */
const EVENTO_SALA_ELIMINADA = 'room-deleted'

/** Tiempo máximo esperando la reconexión antes de apagar los medios. */
export const PLAZO_RECONEXION_MS = 60_000

export interface OpcionesVideollamada {
  socket: SocketChat | null
  /** socket.id tras join-room confirmado; null si no está unido o se perdió el socket. */
  socketId: string | null
  roomId: string
  /** La página ya sabe que la sala fue eliminada. */
  salaEliminada: boolean
}

export interface ResultadoVideollamada {
  medios: ResultadoMediosLocales
  llamada: ResultadoUseWebRTC
  /** Cierra la videollamada y apaga micrófono, cámara y pantalla. Llamar antes de navegar fuera. */
  salir: () => void
  /** Aviso de reconexión o limpieza, para mostrar en pantalla y anunciar al lector de pantalla. */
  aviso: string | null
  /** true mientras se espera la reconexión del socket. */
  reconectando: boolean
}

export function useVideollamada({ socket, socketId, roomId, salaEliminada }: OpcionesVideollamada): ResultadoVideollamada {
  const medios = useMediosLocales()
  const { detenerTodo } = medios
  const [eliminadaEnVivo, setEliminadaEnVivo] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [reconectando, setReconectando] = useState(false)

  const eliminada = salaEliminada || eliminadaEnVivo
  const llamada = useWebRTC({
    socket,
    socketId,
    roomId,
    habilitado: !eliminada,
    pistas: medios.pistas,
    medios: medios.medios,
  })
  const { cerrarAhora, reiniciar } = llamada

  // Otra sala, otro estado.
  useEffect(() => {
    setEliminadaEnVivo(false)
    setAviso(null)
    setReconectando(false)
  }, [roomId])

  // Sala eliminada avisada por el servidor (más rápido que el sondeo de la página).
  useEffect(() => {
    if (!socket) return
    const alEliminar = (datos: unknown) => {
      if (typeof datos === 'object' && datos !== null && (datos as { roomId?: unknown }).roomId === roomId) {
        setEliminadaEnVivo(true)
      }
    }
    socket.on(EVENTO_SALA_ELIMINADA, alEliminar)
    return () => {
      socket.off(EVENTO_SALA_ELIMINADA, alEliminar)
    }
  }, [socket, roomId])

  // Sala eliminada: la malla se cierra con habilitado = false; aquí se apagan los medios.
  useEffect(() => {
    if (!eliminada) return
    detenerTodo()
    setReconectando(false)
    setAviso('La sala fue eliminada: se cerró la videollamada y se apagaron micrófono, cámara y pantalla.')
  }, [eliminada, detenerTodo])

  // Si otro participante empieza a compartir pantalla, el servidor nos releva (screen: false).
  const pantallaActivaRef = useRef(medios.medios.screen)
  pantallaActivaRef.current = medios.medios.screen
  const paresRef = useRef(llamada.pares)
  paresRef.current = llamada.pares
  const { alternarPantalla } = medios

  // Limpia automáticamente el aviso de relevo a los 6 segundos o si vuelves a presentar
  useEffect(() => {
    if (!aviso?.includes('empezó a compartir pantalla')) return
    if (medios.medios.screen) {
      setAviso(null)
      return
    }
    const timer = window.setTimeout(() => {
      setAviso(null)
    }, 6000)
    return () => window.clearTimeout(timer)
  }, [aviso, medios.medios.screen])

  useEffect(() => {
    if (!socket) return

    const mostrarAvisoRelevo = (nombre?: string) => {
      setAviso(
        nombre
          ? `${nombre} empezó a compartir pantalla. Tu presentación se detuvo automáticamente.`
          : 'Otro participante empezó a compartir pantalla. Tu presentación se detuvo automáticamente.',
      )
    }

    const alCambiarMedios = (datos: unknown) => {
      if (typeof datos !== 'object' || datos === null) return
      const evento = datos as { roomId?: unknown; socketId?: unknown; screen?: unknown; userName?: unknown }
      if (evento.roomId !== roomId) return

      const miSocketId = socket.id ?? socketId
      const esOtro = Boolean(miSocketId && evento.socketId !== miSocketId)

      if (esOtro && evento.screen === true) {
        const nombreEvento = typeof evento.userName === 'string' && evento.userName.trim()
          ? evento.userName.trim()
          : undefined
        if (pantallaActivaRef.current) {
          void alternarPantalla()
          mostrarAvisoRelevo(nombreEvento)
        } else if (nombreEvento) {
          setAviso((actual) =>
            actual === 'Otro participante empezó a compartir pantalla. Tu presentación se detuvo automáticamente.'
              ? `${nombreEvento} empezó a compartir pantalla. Tu presentación se detuvo automáticamente.`
              : actual,
          )
        }
      } else if (!esOtro && evento.screen === false && pantallaActivaRef.current) {
        const parPresentando = paresRef.current.find((p) => p.media.screen)
        void alternarPantalla()
        mostrarAvisoRelevo(parPresentando?.userName)
      }
    }

    socket.on('webrtc:media-state', alCambiarMedios)
    return () => {
      socket.off('webrtc:media-state', alCambiarMedios)
    }
  }, [socket, socketId, roomId, alternarPantalla])

  const fallaDefinitiva = useCallback(() => {
    detenerTodo()
    setReconectando(false)
    setAviso('No pudimos reconectar la videollamada: se apagaron micrófono, cámara y pantalla.')
  }, [detenerTodo])

  // Caída y vuelta del socket. La malla se cierra y se recrea sola por el cambio de socketId.
  const estabaUnidoRef = useRef(false)
  const perdidoRef = useRef(false)
  useEffect(() => {
    const unido = !!socketId
    if (unido) {
      if (perdidoRef.current) setAviso('Videollamada reconectada.')
      perdidoRef.current = false
      setReconectando(false)
      estabaUnidoRef.current = true
      return
    }
    if (!estabaUnidoRef.current || eliminada) return
    // Se perdió el socket: se mantienen las pistas y se espera la reconexión con un plazo.
    perdidoRef.current = true
    setReconectando(true)
    setAviso('Reconectando la videollamada… Tu micrófono y tu cámara siguen activos.')
    const plazo = window.setTimeout(fallaDefinitiva, PLAZO_RECONEXION_MS)
    return () => window.clearTimeout(plazo)
  }, [socketId, eliminada, fallaDefinitiva])

  // Socket.IO agotó sus reintentos: falla definitiva.
  useEffect(() => {
    if (!socket) return
    const manager = socket.io
    manager.on('reconnect_failed', fallaDefinitiva)
    return () => {
      manager.off('reconnect_failed', fallaDefinitiva)
    }
  }, [socket, fallaDefinitiva])

  // Cerrar o recargar la pestaña: React no desmonta, así que se limpia de forma síncrona.
  // Si el navegador guarda la página en el bfcache y la restaura, se vuelve a entrar a la malla.
  useEffect(() => {
    const alOcultar = () => {
      cerrarAhora()
      detenerTodo()
    }
    const alMostrar = (evento: PageTransitionEvent) => {
      if (evento.persisted) reiniciar()
    }
    window.addEventListener('pagehide', alOcultar)
    window.addEventListener('pageshow', alMostrar)
    return () => {
      window.removeEventListener('pagehide', alOcultar)
      window.removeEventListener('pageshow', alMostrar)
    }
  }, [cerrarAhora, detenerTodo, reiniciar])

  const salir = useCallback(() => {
    cerrarAhora()
    detenerTodo()
  }, [cerrarAhora, detenerTodo])

  return { medios, llamada, salir, aviso, reconectando }
}
