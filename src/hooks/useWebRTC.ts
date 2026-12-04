import { useCallback, useEffect, useRef, useState } from 'react'
import type { SocketChat } from '../services/chatServices'
import {
  crearMalla,
  RANURAS,
  type EstadoMalla,
  type Malla,
  type ParVista,
  type PistasLocales,
} from '../services/mallaWebRTC'
import type { EstadoMedios } from '../services/webrtcSenal'

export interface OpcionesUseWebRTC {
  /** Socket autenticado del chat. */
  socket: SocketChat | null
  /** socket.id confirmado tras join-room; null mientras no esté unido. Si cambia, se reconstruye la malla. */
  socketId: string | null
  roomId: string
  /** false para no entrar a la videollamada (p. ej. sala eliminada). */
  habilitado: boolean
  pistas: PistasLocales
  medios: EstadoMedios
}

export interface ResultadoUseWebRTC {
  pares: ParVista[]
  estado: EstadoMalla | 'inactiva'
  /** Mensaje para el usuario (errores o pérdida de conexión). */
  mensaje: string | null
  /** Cierra la malla ya, de forma síncrona (p. ej. en pagehide, donde React no llega a desmontar). */
  cerrarAhora: () => void
  /** Crea una malla nueva con el mismo socket (p. ej. al volver del bfcache). */
  reiniciar: () => void
}

/**
 * Conecta la malla WebRTC al ciclo de vida de React. Una malla por (socket, socketId, sala):
 * al reconectar llega otro socketId y se crea una nueva tras cerrar la anterior, sin duplicados.
 * Con StrictMode, el montaje doble cierra la primera malla antes de crear la segunda.
 */
export function useWebRTC({ socket, socketId, roomId, habilitado, pistas, medios }: OpcionesUseWebRTC): ResultadoUseWebRTC {
  const [pares, setPares] = useState<ParVista[]>([])
  const [estado, setEstado] = useState<{ estado: EstadoMalla | 'inactiva'; mensaje: string | null }>({
    estado: 'inactiva',
    mensaje: null,
  })
  const mallaRef = useRef<Malla | null>(null)
  const [generacion, setGeneracion] = useState(0)
  // Micrófono silenciado: no se envía su pista (replaceTrack(null)) y al reactivarlo se vuelve a
  // poner. Así se deja de enviar audio y el otro lado ve su pista remota en muted: sin
  // webrtc:media-state en el backend, es lo que le indica «Micrófono silenciado». Sin renegociar.
  const enviadas: PistasLocales = { ...pistas, audio: medios.audio ? pistas.audio : null }

  // Valores actuales para crear la malla sin que cambiar de pista la reconstruya.
  const pistasRef = useRef(enviadas)
  const mediosRef = useRef(medios)

  useEffect(() => {
    pistasRef.current = enviadas
    mediosRef.current = medios
  })

  useEffect(() => {
    if (!habilitado || !socket || !socketId || !roomId) {
      setPares([])
      setEstado({ estado: 'inactiva', mensaje: null })
      return
    }
    const malla = crearMalla({
      socket,
      roomId,
      pistas: pistasRef.current,
      medios: mediosRef.current,
      cambio: setPares,
      estado: (nuevo, mensaje) => setEstado({ estado: nuevo, mensaje: mensaje ?? null }),
    })
    mallaRef.current = malla
    return () => {
      malla.cerrar()
      if (mallaRef.current === malla) mallaRef.current = null
      setPares([])
    }
  }, [socket, socketId, roomId, habilitado, generacion])

  const cerrarAhora = useCallback(() => {
    mallaRef.current?.cerrar()
    mallaRef.current = null
    setPares([])
    setEstado({ estado: 'inactiva', mensaje: null })
  }, [])

  const reiniciar = useCallback(() => setGeneracion((anterior) => anterior + 1), [])

  const { audio, camara, pantalla } = enviadas
  useEffect(() => {
    const malla = mallaRef.current
    if (!malla) return
    const actuales: PistasLocales = { audio, camara, pantalla }
    for (const ranura of RANURAS) malla.establecerPista(ranura, actuales[ranura])
  }, [audio, camara, pantalla])

  const { audio: conAudio, video: conVideo, screen: conPantalla } = medios
  useEffect(() => {
    mallaRef.current?.establecerMedios({ audio: conAudio, video: conVideo, screen: conPantalla })
  }, [conAudio, conVideo, conPantalla])

  return { pares, estado: estado.estado, mensaje: estado.mensaje, cerrarAhora, reiniciar }
}
