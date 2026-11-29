import { io } from 'socket.io-client'
import { peticion } from './api'
import { auth } from './firebase'

export interface MensajeChat {
  id: string
  uid: string | null
  username: string
  text: string
}

type Confirmacion<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } }

export function crearSocketChat() {
  const url = import.meta.env.VITE_REALTIME_URL?.trim()

  if (!url) {
    throw new Error('Falta configurar VITE_REALTIME_URL.')
  }

  return io(url, {
    autoConnect: false,
    auth: async (callback) => {
      try {
        const token = await auth?.currentUser?.getIdToken()
        callback({ token: token ?? '' })
      } catch {
        callback({ token: '' })
      }
    },
  })
}

export type SocketChat = ReturnType<typeof crearSocketChat>

export function confirmarEvento<T>(
  socket: SocketChat,
  evento: string,
  datos: unknown,
): Promise<T> {
  return new Promise((resolve, reject) => {
    socket.timeout(10000).emit(
      evento,
      datos,
      (error: Error | null, respuesta: Confirmacion<T>) => {
        if (error) {
          reject(new Error('El servidor no confirmó la operación.'))
        } else if (!respuesta?.ok) {
          reject(new Error(
            respuesta?.error?.message ?? 'No se pudo completar la operación.',
          ))
        } else {
          resolve(respuesta.data)
        }
      },
    )
  })
}

export async function cargarHistorial(
  roomId: string,
  signal?: AbortSignal,
): Promise<MensajeChat[]> {
  const respuesta = await peticion(
    `/api/v1/rooms/${encodeURIComponent(roomId)}/messages`,
    { autenticada: true, signal },
  )

  const datos =
    typeof respuesta === 'object' &&
    respuesta !== null &&
    'data' in respuesta
      ? (respuesta as { data: unknown }).data
      : respuesta

  if (!Array.isArray(datos)) {
    throw new Error('El historial recibido no tiene el formato esperado.')
  }

  return datos as MensajeChat[]
}