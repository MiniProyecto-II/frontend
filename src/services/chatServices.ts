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
    reconnectionDelay: 1000,
    reconnectionDelayMax: 3000,
    timeout: 10000,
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
export type EstadoConexionChat = 'Conectado' | 'Reconectando…' | 'Sin conexión'

/** Reingresa y recupera el historial en cada conexión, incluida una reconexión. */
export function conectarSalaChat(roomId: string, callbacks: {
  mensajes: (mensajes: MensajeChat[]) => void
  estado: (estado: EstadoConexionChat) => void
  error: (mensaje: string | null) => void
}) {
  const socket = crearSocketChat()
  let cerrado = false
  let version = 0
  let consulta: AbortController | null = null
  let mensajes: MensajeChat[] = []
  let sincronizando = false
  let listo = false
  let reintento: ReturnType<typeof setTimeout> | undefined

  function programarReintento() {
    if (cerrado || reintento !== undefined) return
    reintento = setTimeout(() => {
      reintento = undefined
      recuperar()
    }, 3000)
  }

  function recuperar() {
    if (cerrado || listo) return
    if (!navigator.onLine) {
      callbacks.estado('Sin conexión')
      programarReintento()
      return
    }
    // navigator.onLine puede seguir siendo true aunque el servidor sea inaccesible.
    if (!socket.connected) {
      callbacks.estado('Sin conexión')
      socket.connect()
    }
    else if (!sincronizando) void entrar()
    programarReintento()
  }

  function incorporar(nuevos: MensajeChat[], historial = false) {
    const base = historial ? nuevos : mensajes
    const adicionales = historial ? mensajes : nuevos
    const porId = new Map(base.map((mensaje) => [mensaje.id, mensaje]))
    for (const mensaje of adicionales) porId.set(mensaje.id, mensaje)
    mensajes = [...porId.values()]
    callbacks.mensajes(mensajes)
  }

  async function entrar() {
    if (cerrado || sincronizando) return
    sincronizando = true
    listo = false
    const intento = ++version
    consulta?.abort()
    const controller = new AbortController()
    consulta = controller
    callbacks.estado('Reconectando…')
    try {
      await confirmarEvento(socket, 'room:join', { roomId })
      if (cerrado || intento !== version || !socket.connected) return
      const historial = await cargarHistorial(roomId, controller.signal)
      if (cerrado || intento !== version || !socket.connected) return
      incorporar(historial, true)
      listo = true
      clearTimeout(reintento)
      reintento = undefined
      callbacks.error(null)
      callbacks.estado('Conectado')
    } catch (err) {
      if (cerrado || intento !== version) return
      callbacks.estado('Sin conexión')
      callbacks.error(err instanceof Error ? err.message : 'No pudimos recuperar el chat.')
      programarReintento()
    } finally {
      if (intento === version) sincronizando = false
    }
  }

  function recibir(mensaje: MensajeChat & { roomId: string }) {
    if (!cerrado && mensaje.roomId === roomId) incorporar([mensaje])
  }
  function desconectado() {
    version++
    listo = false
    sincronizando = false
    consulta?.abort()
    callbacks.estado('Sin conexión')
    programarReintento()
  }
  function errorConexion() {
    callbacks.estado('Sin conexión')
    callbacks.error('No pudimos conectar el chat. Comprueba tu sesión y la conexión.')
    programarReintento()
  }
  function reconectando() {
    callbacks.estado(socket.connected && navigator.onLine ? 'Reconectando…' : 'Sin conexión')
  }
  function sinConexion() {
    callbacks.estado('Sin conexión')
    programarReintento()
  }
  function offline() {
    socket.disconnect()
    sinConexion()
  }
  function online() {
    if (cerrado) return
    clearTimeout(reintento)
    reintento = undefined
    recuperar()
  }

  socket.on('connect', entrar)
  socket.on('message:new', recibir)
  socket.on('disconnect', desconectado)
  socket.on('connect_error', errorConexion)
  socket.io.on('reconnect_attempt', reconectando)
  socket.io.on('reconnect_failed', sinConexion)
  window.addEventListener('offline', offline)
  window.addEventListener('online', online)
  if (navigator.onLine) online()
  else sinConexion()

  return {
    socket,
    cerrar() {
      cerrado = true
      clearTimeout(reintento)
      version++
      consulta?.abort()
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
      socket.io.off('reconnect_attempt', reconectando)
      socket.io.off('reconnect_failed', sinConexion)
      socket.removeAllListeners()
      socket.disconnect()
    },
  }
}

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
