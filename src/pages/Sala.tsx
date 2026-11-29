import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import AvatarIniciales from '../components/AvatarIniciales'
import EstadoCargando from '../components/EstadoCargando'
import EstadoError from '../components/EstadoError'
import Boton from '../components/Boton'
import {ApiError} from '../services/api'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import type { SalaEstudio } from '../services/contrato'
import { obtenerSalaPorId } from '../services/salasService'
import Alerta from '../components/Alerta'
import Chat from '../components/chat'
import {
  conectarSalaChat,
  confirmarEvento,
  fechaMensaje,
  ordenarMensajes,
  type MensajeChat,
  type SocketChat,
  type EstadoConexionChat,
} from '../services/chatServices'
import { useRef } from 'react'




function obtenerIniciales(nombres: string, apellidos: string): string {
  return `${nombres.trim().charAt(0)}${apellidos.trim().charAt(0)}`.toUpperCase() || 'TU'
}

function Sala() {
  // Dentro de Sala():
const socketRef = useRef<SocketChat | null>(null)
const cargarAnterioresRef = useRef<(() => Promise<void>) | null>(null)
const [mensajesChat, setMensajesChat] = useState<MensajeChat[]>([])
const [estadoConexion, setEstadoConexion] = useState<EstadoConexionChat>('Reconectando…')
const [reintentoChat, setReintentoChat] = useState(0)
const chatConectado = estadoConexion === 'Conectado'
const [errorChat, setErrorChat] = useState<string | null>(null)
const [avisosPresencia, setAvisosPresencia] = useState<Array<{ id: string; texto: string }>>([])
interface EstadoSalaNav {
  salaRecienCreada?: SalaEstudio
  esAnfitrion?: boolean
  aviso?: string
}
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { perfil } = useAuth()
  const [noEncontrada, setNoEncontrada] = useState(false)
  const estadoNav = (useLocation().state ?? {}) as EstadoSalaNav
  const [salaEliminada, setSalaEliminada] = useState<string | null>(null)
  const [sala, setSala] = useState<SalaEstudio | null>(estadoNav.salaRecienCreada ?? null)
  const [cargando, setCargando] = useState(!estadoNav.salaRecienCreada)
  const [error, setError] = useState<string | null>(null)
  const [idCopiado, setIdCopiado] = useState(false)
  const [pestanaMovil, setPestanaMovil] = useState<'sala' | 'chat'>('sala')

  // Estados locales de los controles multimedia
  const [microfonoActivo, setMicrofonoActivo] = useState(false)
  const [camaraActiva, setCamaraActiva] = useState(false)



  const nombreSala = sala?.nombre ?? 'Sala de estudio'
  useTituloPagina(`${nombreSala} · Grupo de estudio`)
useEffect(() => {
  if (!perfil || !id || salaEliminada) {
    setEstadoConexion('Sin conexión')
    return
  }
  setErrorChat(null)
  try {
    const conexion = conectarSalaChat(id, {
      mensajes: setMensajesChat,
      estado: setEstadoConexion,
      error: setErrorChat,
      presencia: (texto) => setAvisosPresencia((anteriores) => [
        ...anteriores, { id: crypto.randomUUID(), texto },
      ].slice(-20)),
    })
    socketRef.current = conexion.socket
    cargarAnterioresRef.current = conexion.cargarAnteriores
    return () => {
      conexion.cerrar()
      if (socketRef.current === conexion.socket) {
        socketRef.current = null
        cargarAnterioresRef.current = null
      }
    }
  } catch (err) {
    setEstadoConexion('Sin conexión')
    setErrorChat(err instanceof Error ? err.message : 'No pudimos conectar el chat.')
  }
}, [id, perfil?.uid, salaEliminada, reintentoChat, conectarSalaChat])
async function enviarMensajeReal(texto: string): Promise<void> {
  const contenido = texto.trim()
  const socket = socketRef.current

  if (!contenido || contenido.length > 4000) {
    throw new Error('Escribe un mensaje de entre 1 y 4000 caracteres.')
  }

  if (!socket?.connected || !chatConectado || salaEliminada) {
    throw new Error('El chat no está conectado.')
  }

  const mensaje = await confirmarEvento<MensajeChat>(
    socket,
    'message:send',
    { roomId: id, text: contenido },
  )

  // La confirmación y message:new pueden llegar para el mismo mensaje.
  setMensajesChat((anteriores) =>
    anteriores.some((item) => item.id === mensaje.id)
      ? anteriores
      : ordenarMensajes([...anteriores, mensaje]),
  )
}
useEffect(() => {
  if (!salaEliminada) return

  const temporizador = window.setTimeout(() => {
    navigate('/salas', {
      replace: true,
      state: {
        aviso: `El anfitrión eliminó la sala «${salaEliminada}».`,
      },
    })
  }, 3000)

  return () => window.clearTimeout(temporizador)
}, [salaEliminada, navigate])

  useEffect(() => {
    if (!perfil || !id) return
    const controller = new AbortController()
    setCargando(true)
    setSalaEliminada(null)
    setMensajesChat([])
    setAvisosPresencia([])

    setNoEncontrada(false)
    setError(null)

    obtenerSalaPorId(id, perfil.uid, controller.signal)
      .then((datos) => {
        if (!controller.signal.aborted) {
          setSala(datos)
          setCargando(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'No pudimos cargar la sala.')
          setNoEncontrada(err instanceof ApiError && err.status === 404)
          setCargando(false)

        }
      })


    return () => controller.abort()
  }, [id, perfil?.uid])

  // La API actual no publica room-deleted. Comprobamos cambios sin simular avisos remotos.
  useEffect(() => {
    if (!perfil || !id || !sala || sala.id !== id || cargando || salaEliminada) return
    const controller = new AbortController()
    let consultando = false
    const timer = window.setInterval(async () => {
      if (consultando) return
      consultando = true
      try {
        const actual = await obtenerSalaPorId(id, perfil.uid, controller.signal)
        if (!controller.signal.aborted) setSala(actual)
      } catch (err) {
        if (!controller.signal.aborted && err instanceof ApiError && err.status === 404) {
          setSalaEliminada(sala.nombre)
          setMensajesChat([])

        }
      } finally {
        consultando = false
      }
    }, 5000)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [id, perfil?.uid, sala?.id, sala?.nombre, cargando, salaEliminada])

  async function copiarId() {
    if (!sala) return
    try {
      await navigator.clipboard.writeText(sala.id)
      setIdCopiado(true)
      setTimeout(() => setIdCopiado(false), 2500)
    } catch {
      // ignorar si el navegador bloquea el portapapeles
    }
  }

  if (cargando) return <EstadoCargando />
  if (noEncontrada) {
  return (
    <section className="mx-auto flex max-w-lg flex-col gap-6">
      <h1 className="text-3xl font-bold text-texto">
        Sala no encontrada
      </h1>

      <Alerta tipo="error">
        Esta sala no existe o fue eliminada.
        Comprueba el enlace con el anfitrión.
      </Alerta>

      <Boton to="/salas">Volver a Mis salas</Boton>
    </section>
  )
}

  if (error || !sala || !perfil) {
    return <EstadoError detalle={error ?? 'No encontramos esta sala.'} onReintentar={() => navigate('/salas')} />
  }

  const esAnfitrion = perfil.uid === sala.anfitrionUid
  const inicialesUsuario = obtenerIniciales(perfil.firstName, perfil.lastName)
  const otrosParticipantes = sala.participantes.filter((p) => p.uid !== perfil.uid)
  const totalParticipantes = 1 + otrosParticipantes.length

  return (

    <section aria-labelledby="titulo-sala-activa" className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      {/* Cabecera superior con nombre, ID copiable y estado */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-borde pb-4">
        <div className="flex flex-col gap-1">
          <h1 id="titulo-sala-activa" tabIndex={-1} className="text-2xl font-bold tracking-tight text-texto outline-none">
            <span className="text-texto-suave"># </span>
            {sala.nombre} · Grupo de estudio
          </h1>
          {estadoNav.aviso && (
  <Alerta tipo="error">{estadoNav.aviso}</Alerta>
)}
{salaEliminada && (
  <div role="alert" aria-atomic="true">
    El anfitrión eliminó la sala «{salaEliminada}».
    Volverás a Mis salas.
  </div>
)}

          <div className="flex flex-wrap items-center gap-3 text-xs text-texto-suave">
            <span>
              ID: <strong className="font-mono text-texto">{sala.id}</strong>
            </span>
            <button
              type="button"
              onClick={() => void copiarId()}
              className="cursor-pointer rounded-md border border-borde bg-secundario px-2.5 py-1 font-semibold text-texto transition-colors hover:bg-superficie"
            >
              {idCopiado ? 'ID copiado ✓' : 'Copiar ID'}
            </button>
            {esAnfitrion && (
              <span className="rounded-full bg-acento/20 px-2.5 py-0.5 font-semibold text-acento">Anfitrión</span>
            )}
          </div>
        </div>

        <p className="text-sm font-medium text-exito">
          {totalParticipantes === 1 ? '1 participante' : `${totalParticipantes} participantes`}
        </p>
      </header>

      {esAnfitrion && !salaEliminada && (
        <div className="flex flex-wrap gap-3">
          <Boton to={`/salas/${encodeURIComponent(id)}/editar`} variante="secundario" ancho="auto">Editar sala</Boton>
          <Boton to={`/salas/${encodeURIComponent(id)}/eliminar`} variante="peligro" ancho="auto">Eliminar sala</Boton>
        </div>
      )}

      {/* Selector de pestañas solo en móvil (Sala / Chat) */}
      <div role="tablist" aria-label="Vistas de la sala" className="grid grid-cols-2 gap-2 lg:hidden">
        <button
          type="button"
          role="tab"
          aria-selected={pestanaMovil === 'sala'}
          onClick={() => setPestanaMovil('sala')}
          className={`min-h-11 cursor-pointer rounded-lg font-semibold transition-colors ${
            pestanaMovil === 'sala' ? 'bg-acento text-white' : 'bg-superficie text-texto'
          }`}
        >
          Sala
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={pestanaMovil === 'chat'}
          onClick={() => setPestanaMovil('chat')}
          className={`min-h-11 cursor-pointer rounded-lg font-semibold transition-colors ${
            pestanaMovil === 'chat' ? 'bg-acento text-white' : 'bg-superficie text-texto'
          }`}
        >
          Chat
        </button>
      </div>

      {/* Contenido principal: Cuadrícula de participantes + Chat lateral */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Columna izquierda (2/3): Participantes + Barra de controles */}
        <div className={`flex flex-col gap-5 lg:col-span-2 ${pestanaMovil === 'chat' ? 'hidden lg:flex' : 'flex'}`}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Tarjeta del usuario actual (Anfitrión / Tú) */}
            <article className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-acento/50 bg-acento/15 p-6 text-center">
              <AvatarIniciales iniciales={inicialesUsuario} avatar={perfil.avatar} tamano="lg" />
              <p className="mt-1 font-bold text-texto">Tú · {perfil.firstName}</p>
              <p className="text-xs text-texto-suave">
                {microfonoActivo ? 'Micrófono activo' : 'Micrófono silenciado'}
              </p>
              <p className="text-xs text-texto-suave">{camaraActiva ? 'Cámara encendida' : 'Cámara apagada'}</p>
            </article>

            {/* Demás participantes o tarjeta de invitación */}
            {otrosParticipantes.length === 0 ? (
              <article className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-borde bg-superficie p-6 text-center">
                <p className="font-semibold text-texto">Esperando a tu grupo</p>
                <p className="max-w-xs text-xs leading-relaxed text-texto-suave">
                  Comparte el ID <span className="font-mono font-semibold text-texto">{sala.id}</span> para que tus
                  compañeros se unan.
                </p>
              </article>
            ) : (
              otrosParticipantes.map((p) => (
                <article
                  key={p.uid || p.username}
                  className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-borde bg-superficie p-6 text-center"
                >
                  <AvatarIniciales iniciales={p.iniciales} avatar={p.avatar} tamano="lg" />
                  <p className="mt-1 font-bold text-texto">{p.username}</p>
                  <p className="text-xs text-texto-suave">Micrófono silenciado</p>
                </article>
              ))
            )}
          </div>

          {/* Barra inferior de controles */}
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-borde bg-superficie p-3">
            <button
              type="button"
              onClick={() => setMicrofonoActivo((v) => !v)}
              aria-pressed={microfonoActivo}
              className="min-h-11 cursor-pointer rounded-lg bg-secundario px-4 py-2 text-sm font-semibold text-texto transition-colors hover:bg-borde"
            >
              {microfonoActivo ? 'Silenciar mic.' : 'Activar mic.'}
            </button>

            <button
              type="button"
              onClick={() => setCamaraActiva((v) => !v)}
              aria-pressed={camaraActiva}
              className="min-h-11 cursor-pointer rounded-lg bg-secundario px-4 py-2 text-sm font-semibold text-texto transition-colors hover:bg-borde"
            >
              {camaraActiva ? 'Apagar cámara' : 'Encender cámara'}
            </button>

            <Boton to="/salas" variante="peligro" ancho="auto">
              Salir
            </Boton>
          </div>
        </div>

        {/* Columna derecha (1/3): Chat de estudio */}
        <aside
          aria-label="Chat de estudio"
          className={`flex min-w-0 flex-col gap-4 rounded-3xl bg-barra p-5 sm:p-6 ${
            pestanaMovil === 'sala' ? 'hidden lg:flex' : 'flex'
          }`}
        >
{errorChat && <Alerta tipo="error">{errorChat}</Alerta>}

<Chat
  key={id}
  estadoConexion={estadoConexion}
  avisosPresencia={avisosPresencia}
  cargarAnteriores={async () => {
    const cargar = cargarAnterioresRef.current
    if (!cargar) throw new Error('El chat no está conectado. Vuelve a intentarlo al recuperar la conexión.')
    await cargar()
  }}
  reintentarConexion={() => setReintentoChat((valor) => valor + 1)}
  userId={perfil.uid}
  mensajes={mensajesChat.map((mensaje) => ({
    id: mensaje.id,
    autorUid: mensaje.uid ?? '',
    autor: mensaje.username,
    texto: mensaje.text,
    fecha: fechaMensaje(mensaje.createdAt),
  }))}
  enviarMensaje={enviarMensajeReal}
/>
        </aside>
      </div>
      {pestanaMovil === 'chat' && <div className="lg:hidden"><Boton to="/salas" variante="peligro">Salir de la sala</Boton></div>}
    </section>
  )
}

export default Sala
