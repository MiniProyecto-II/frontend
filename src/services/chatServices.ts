import { io } from 'socket.io-client'
import { peticion } from './api'
import { auth } from './firebase'

/** Mensaje del chat con el formato del backend (US-10): API REST, new-message y ack de send-message. */
export interface MensajeChat {
  id: string
  roomId?: string
  userId: string | null
  userName: string
  text: string
  createdAt?: string | { seconds?: number; _seconds?: number; nanoseconds?: number; _nanoseconds?: number }
}

/**
 * Convierte lo que llega del servidor en un MensajeChat, o null si no es un mensaje válido
 * (sin id o sin texto). Acepta el formato actual (userId, userName) y el anterior a US-10
 * (uid, username), por si quedan datos o clientes antiguos.
 */
export function normalizarMensaje(valor: unknown): MensajeChat | null {
  if (typeof valor !== 'object' || valor === null) return null
  const m = valor as Record<string, unknown>
  if (typeof m.id !== 'string' || !m.id || typeof m.text !== 'string') return null
  const userId = typeof m.userId === 'string' ? m.userId : typeof m.uid === 'string' ? m.uid : null
  const userName = typeof m.userName === 'string' ? m.userName : typeof m.username === 'string' ? m.username : ''
  return {
    id: m.id,
    roomId: typeof m.roomId === 'string' ? m.roomId : undefined,
    userId,
    userName: userName.trim() || 'Usuario',
    text: m.text,
    createdAt: m.createdAt as MensajeChat['createdAt'],
  }
}

export function fechaMensaje(valor: MensajeChat['createdAt']): string | undefined {
  const segundos = typeof valor === 'object' && valor !== null ? valor.seconds ?? valor._seconds : undefined
  const nanos = typeof valor === 'object' && valor !== null ? valor.nanoseconds ?? valor._nanoseconds ?? 0 : 0
  const fecha = typeof valor === 'string' ? new Date(valor)
    : typeof segundos === 'number' ? new Date(segundos * 1000 + nanos / 1e6) : null
  return fecha && Number.isFinite(fecha.getTime()) ? fecha.toISOString() : undefined
}

export function ordenarMensajes(mensajes: MensajeChat[]): MensajeChat[] {
  const unicos = new Map(mensajes.map((mensaje) => [mensaje.id, mensaje]))
  return [...unicos.values()].sort((a, b) => {
    const fechaA = fechaMensaje(a.createdAt)
    const fechaB = fechaMensaje(b.createdAt)
    return (fechaA ? Date.parse(fechaA) : 0) - (fechaB ? Date.parse(fechaB) : 0)
      || a.id.localeCompare(b.id)
  })
}

type Confirmacion<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } }

export function crearSocketChat(avatar?: string) {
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
        callback({ token: token ?? '', avatar: avatar ?? '' })
      } catch {
        callback({ token: '', avatar: '' })
      }
    },
  })
}

export type SocketChat = ReturnType<typeof crearSocketChat>

/** Usuario presente en la sala según presence:update (una entrada por uid, aunque tenga varias pestañas). */
export interface UsuarioPresente {
  uid: string
  username: string
  iniciales?: string
  avatar?: string
}

export type EstadoConexionChat = 'Conectado' | 'Reconectando…' | 'Sin conexión'

/** Reingresa y recupera el historial en cada conexión, incluida una reconexión. */
export function conectarSalaChat(roomId: string, callbacks: {
  mensajes: (mensajes: MensajeChat[]) => void
  estado: (estado: EstadoConexionChat) => void
  error: (mensaje: string | null) => void
  presencia?: (mensaje: string) => void
  /**
   * Avisa con el socket.id cuando el servidor confirma la entrada a la sala, y con null
   * cuando el socket se desconecta. Lo usa la videollamada (TS-03) para unirse a la malla.
   */
  unido?: (socketId: string | null) => void
  /**
   * Lista de presentes en cada presence:update (US-09). null cuando el socket se desconecta:
   * la lista deja de ser fiable hasta el siguiente presence:update.
   */
  presentes?: (usuarios: UsuarioPresente[] | null) => void
  avatar?: string
}) {
  const socket = crearSocketChat(callbacks.avatar)
  let cerrado = false
  let version = 0
  let consulta: AbortController | null = null
  let mensajes: MensajeChat[] = []
  let sincronizando = false
  let listo = false
  let reintento: ReturnType<typeof setTimeout> | undefined
  let esperaRecuperacion: ReturnType<typeof setTimeout> | undefined
  let falloDetectado = false
  let presentes: Map<string, string> | null = null

  function presenciaActualizada(datos: {
    roomId: string
    users: Array<{ uid: string; username: string; iniciales?: string; avatar?: string }>
  }) {
    if (cerrado || datos?.roomId !== roomId || !Array.isArray(datos.users)) return
    const usuarios = datos.users.filter((usuario): usuario is UsuarioPresente =>
      typeof usuario?.uid === 'string' && usuario.uid !== '' && typeof usuario.username === 'string')
    const actuales = new Map(usuarios.map((usuario) => [usuario.uid, usuario]))
    if (presentes) {
      const propios = auth?.currentUser?.uid
      for (const [uid, usuario] of actuales) {
        if (uid !== propios && !presentes.has(uid)) callbacks.presencia?.(`${usuario.username} entró a la sala.`)
      }
      for (const [uid, nombre] of presentes) {
        if (uid !== propios && !actuales.has(uid)) callbacks.presencia?.(`${nombre} salió de la sala.`)
      }
    }
    presentes = new Map([...actuales].map(([uid, u]) => [uid, u.username]))
    callbacks.presentes?.([...actuales.values()])
  }

  function ocultarHistorial() {
    mensajes = []
    callbacks.mensajes([])
  }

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
      ocultarHistorial()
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
    mensajes = ordenarMensajes([...porId.values()])
    if (listo || historial) callbacks.mensajes(mensajes)
  }

  async function entrar() {
    if (cerrado || sincronizando) return
    sincronizando = true
    listo = false
    const intento = ++version
    consulta?.abort()
    const controller = new AbortController()
    consulta = controller
    callbacks.estado(falloDetectado ? 'Sin conexión' : 'Reconectando…')
    clearTimeout(esperaRecuperacion)
    esperaRecuperacion = setTimeout(() => {
      if (cerrado || intento !== version) return
      version++
      sincronizando = false
      falloDetectado = true
      controller.abort()
      ocultarHistorial()
      callbacks.estado('Sin conexión')
      callbacks.error('El servidor no responde. Reintentaremos la conexión automáticamente.')
      programarReintento()
    }, 8000)
    try {
      const union = await confirmarEvento<{
        roomId?: string
        users?: Array<{ uid: string; username: string; iniciales?: string; avatar?: string }>
      }>(socket, 'room:join', { roomId, ...(callbacks.avatar ? { avatar: callbacks.avatar } : {}) })
      if (cerrado || intento !== version || !socket.connected) return
      if (Array.isArray(union?.users)) {
        presenciaActualizada({ roomId, users: union.users })
      }
      if (socket.id) callbacks.unido?.(socket.id)
      // Solo mostrar recuperación tras recibir una confirmación real del servidor.
      callbacks.estado('Reconectando…')
      callbacks.error(null)
      const historial = await cargarHistorial(roomId, controller.signal)
      if (cerrado || intento !== version || !socket.connected) return
      incorporar(historial, true)
      listo = true
      falloDetectado = false
      clearTimeout(reintento)
      reintento = undefined
      callbacks.error(null)
      callbacks.estado('Conectado')
    } catch (err) {
      if (cerrado || intento !== version) return
      falloDetectado = true
      ocultarHistorial()
      callbacks.estado('Sin conexión')
      callbacks.error(err instanceof Error ? err.message : 'No pudimos recuperar el chat.')
      programarReintento()
    } finally {
      if (intento === version) {
        sincronizando = false
        clearTimeout(esperaRecuperacion)
      }
    }
  }

  function recibir(datos: unknown) {
    const mensaje = normalizarMensaje(datos)
    if (!cerrado && mensaje && mensaje.roomId === roomId) incorporar([mensaje])
  }
  function desconectado() {
    callbacks.unido?.(null)
    presentes = null
    callbacks.presentes?.(null)
    version++
    falloDetectado = true
    clearTimeout(esperaRecuperacion)
    listo = false
    sincronizando = false
    consulta?.abort()
    ocultarHistorial()
    callbacks.estado('Sin conexión')
    programarReintento()
  }
  function errorConexion() {
    falloDetectado = true
    listo = false
    ocultarHistorial()
    callbacks.estado('Sin conexión')
    callbacks.error('No pudimos conectar el chat. Comprueba tu sesión y la conexión.')
    programarReintento()
  }
  function reconectando() {
    if (!listo) callbacks.estado('Sin conexión')
  }
  function sinConexion() {
    falloDetectado = true
    listo = false
    ocultarHistorial()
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
  // new-message es el nombre actual (US-10); message:new, el anterior. Los duplicados se descartan por id.
  socket.on('new-message', recibir)
  socket.on('message:new', recibir)
  socket.on('presence:update', presenciaActualizada)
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
    async cargarAnteriores() {
      if (!listo || !socket.connected) throw new Error('Espera a recuperar la conexión para cargar mensajes anteriores.')
      const intento = version
      const historial = await cargarHistorial(roomId)
      if (cerrado || intento !== version || !listo) throw new Error('Se interrumpió la conexión. Vuelve a intentarlo.')
      incorporar(historial, true)
    },
    cerrar() {
      cerrado = true
      clearTimeout(reintento)
      clearTimeout(esperaRecuperacion)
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

  const mensajes = datos.map(normalizarMensaje).filter((mensaje): mensaje is MensajeChat => mensaje !== null)
  // Un mensaje dañado no debe impedir ver el resto del historial: se omite.
  if (mensajes.length < datos.length && import.meta.env.DEV) {
    console.warn(`[chat] Se omitieron ${datos.length - mensajes.length} mensajes del historial con formato incorrecto.`)
  }
  return ordenarMensajes(mensajes)
}

export function observarPresenciaSalas(
  roomIds: string[],
  alActualizar: (mapa: Record<string, UsuarioPresente[]>) => void,
): () => void {
  if (roomIds.length === 0) return () => {}

  let cerrado = false
  let timer: number | undefined
  const socket = crearSocketChat()

  const consultar = () => {
    if (cerrado || !socket.connected) return
    confirmarEvento<Record<string, UsuarioPresente[]>>(socket, 'rooms:presence', { roomIds })
      .then((datos) => {
        if (!cerrado && datos) alActualizar(datos)
      })
      .catch(() => {
        // Ignorar errores transitorios en la consulta de vista previa
      })
  }

  socket.on('connect', () => {
    consultar()
    window.clearInterval(timer)
    timer = window.setInterval(consultar, 4000)
  })

  socket.connect()

  return () => {
    cerrado = true
    window.clearInterval(timer)
    socket.removeAllListeners()
    socket.disconnect()
  }
}