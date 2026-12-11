import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import EstadoCargando from '../components/EstadoCargando'
import EstadoError from '../components/EstadoError'
import Boton from '../components/Boton'
import {ApiError} from '../services/api'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import type { SalaEstudio } from '../services/contrato'
import { obtenerSalaPorId } from '../services/salasService'
import Alerta from '../components/Alerta'
import AvisoTemporal from '../components/AvisoTemporal'
import DialogoPermisoMedios, { type DialogoMedios, type MedioPermiso } from '../components/DialogoPermisoMedios'
import type { EstadoPermiso } from '../hooks/useMediosLocales'
import Chat from '../components/chat'
import {
  conectarSalaChat,
  confirmarEvento,
  fechaMensaje,
  ordenarMensajes,
  normalizarMensaje,
  type MensajeChat,
  type SocketChat,
  type EstadoConexionChat,
  type UsuarioPresente,
} from '../services/chatServices'
import { useRef } from 'react'
import CuadriculaParticipantes from '../components/CuadriculaParticipantes'
import AvisosPresencia from '../components/AvisosPresencia'
import { construirParticipantes } from '../utils/participantesSala'
import { useVideollamada } from '../hooks/useVideollamada'




function obtenerIniciales(nombres: string, apellidos: string): string {
  return `${nombres.trim().charAt(0)}${apellidos.trim().charAt(0)}`.toUpperCase() || 'TU'
}

function Sala() {
  // Dentro de Sala():
const socketRef = useRef<SocketChat | null>(null)
// Socket y socket.id confirmado tras join-room: la videollamada (TS-03) los necesita como estado.
const [socketChat, setSocketChat] = useState<SocketChat | null>(null)
const [socketUnido, setSocketUnido] = useState<string | null>(null)
const cargarAnterioresRef = useRef<(() => Promise<void>) | null>(null)
const [mensajesChat, setMensajesChat] = useState<MensajeChat[]>([])
const [estadoConexion, setEstadoConexion] = useState<EstadoConexionChat>('Reconectando…')
const [reintentoChat, setReintentoChat] = useState(0)
const chatConectado = estadoConexion === 'Conectado'
const [errorChat, setErrorChat] = useState<string | null>(null)
const [avisosPresencia, setAvisosPresencia] = useState<Array<{ id: string; texto: string }>>([])
// Presentes según presence:update (US-09); null hasta el primero o tras perder el socket.
const [presentes, setPresentes] = useState<UsuarioPresente[] | null>(null)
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
      unido: setSocketUnido,
      presentes: setPresentes,
    })
    socketRef.current = conexion.socket
    setSocketChat(conexion.socket)
    cargarAnterioresRef.current = conexion.cargarAnteriores
    return () => {
      conexion.cerrar()
      setSocketChat((actual) => (actual === conexion.socket ? null : actual))
      setSocketUnido(null)
      setPresentes(null)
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

// Videollamada (TS-03). Interfaz mínima de prueba: la del prototipo llega con las HU.
const { medios, llamada, salir, aviso: avisoLlamada } = useVideollamada({
  socket: socketChat,
  socketId: socketUnido,
  roomId: id,
  salaEliminada: !!salaEliminada,
})
const microfonoActivo = medios.medios.audio
const camaraActiva = medios.medios.video
const pantallaActiva = medios.medios.screen

// Permisos de micrófono y cámara (US-12 · FE-06): diálogo previo y diálogo de error del prototipo.
const [dialogoMedios, setDialogoMedios] = useState<DialogoMedios | null>(null)
// Último error de cada medio ya explicado en un diálogo: se deja visible pero sin volver a anunciarlo.
const [errorEnDialogo, setErrorEnDialogo] = useState<Partial<Record<MedioPermiso, EstadoPermiso>>>({})
// Micrófono o cámara bloqueados (por la Permissions API o por el rechazo de getUserMedia).
const bloqueados = (['audio', 'camara'] as const).filter((ranura) => medios.permisos[ranura] === 'denegado')
// El banner solo se anuncia si algún bloqueo no lo explicó ya el diálogo de error.
const anunciarBloqueo = bloqueados.some((ranura) => errorEnDialogo[ranura] !== 'denegado')
const textoBloqueo = bloqueados.length === 2
  ? 'Permisos bloqueados. Puedes usar el chat. Habilita cámara o micrófono desde los permisos del navegador.'
  : bloqueados[0] === 'audio'
    ? 'Permiso de micrófono bloqueado. Puedes usar el chat. Habilítalo desde los permisos del navegador.'
    : 'Permiso de cámara bloqueado. Puedes usar el chat. Habilítala desde los permisos del navegador.'

const erroresMedios = (['audio', 'camara', 'pantalla'] as const).flatMap((ranura) => {
  const mensaje = medios.errores[ranura]
  // El bloqueo se explica en el banner de permisos bloqueados.
  if (!mensaje || (ranura !== 'pantalla' && medios.permisos[ranura] === 'denegado')) return []
  const yaExplicado = ranura !== 'pantalla' && errorEnDialogo[ranura] === medios.permisos[ranura]
  return [{ ranura, mensaje, yaExplicado }]
})

/** Pide (o apaga/silencia) el medio. Si la petición falla, abre el diálogo de error. */
async function activarMedio(medio: MedioPermiso) {
  const permiso = medio === 'audio' ? await medios.alternarMicrofono() : await medios.alternarCamara()
  if (!permiso) return // Apagar, silenciar, petición en curso o anulada al salir.
  if (permiso === 'concedido') {
    setErrorEnDialogo((anteriores) => ({ ...anteriores, [medio]: undefined }))
    return
  }
  setErrorEnDialogo((anteriores) => ({ ...anteriores, [medio]: permiso }))
  setDialogoMedios({ tipo: 'error', medio, permiso })
}

/**
 * Botón de micrófono o cámara. El diálogo previo «Permitir…» solo aparece si de verdad se va a
 * preguntar al navegador: no al apagar o silenciar, ni si ya está concedido, ni si se sabe que está
 * bloqueado o no es compatible (ahí se muestra directamente el error).
 */
function alPulsarMedio(medio: MedioPermiso) {
  const permiso = medios.permisos[medio]
  const yaTienePista = medio === 'audio' ? !!medios.pistas.audio : !!medios.pistas.camara
  const sinPreguntar = permiso === 'concedido' || permiso === 'denegado' || permiso === 'no-soportado' || permiso === 'pidiendo'
  if (yaTienePista || sinPreguntar) {
    void activarMedio(medio)
    return
  }
  setDialogoMedios({ tipo: 'previo', medio })
}

function pedirDesdeDialogo() {
  if (!dialogoMedios) return
  const { medio } = dialogoMedios
  setDialogoMedios(null)
  void activarMedio(medio)
}

// Si la sala se elimina con un diálogo abierto, se cierra.
useEffect(() => {
  if (salaEliminada) setDialogoMedios(null)
}, [salaEliminada])

// Cuadrícula (US-09): solo presentes; sala.participantes aporta avatar e iniciales.
const participantes = useMemo(() => {
  if (!perfil) return []
  return construirParticipantes({
    propio: {
      uid: perfil.uid,
      nombre: perfil.firstName,
      iniciales: obtenerIniciales(perfil.firstName, perfil.lastName),
      avatar: perfil.avatar,
      media: medios.medios,
      camara: medios.flujoCamara,
      pantalla: medios.flujoPantalla,
    },
    presentes,
    pares: llamada.pares,
    perfiles: sala?.participantes ?? [],
  })
}, [perfil, medios.medios, medios.flujoCamara, medios.flujoPantalla, presentes, llamada.pares, sala?.participantes])

function salirDeLaSala() {
  salir()
  navigate('/salas')
}
async function enviarMensajeReal(texto: string): Promise<void> {
  const contenido = texto.trim()
  const socket = socketRef.current

  if (!contenido || contenido.length > 4000) {
    throw new Error('Escribe un mensaje de entre 1 y 4000 caracteres.')
  }

  if (!socket?.connected || !chatConectado || salaEliminada) {
    throw new Error('El chat no está conectado.')
  }

  const confirmado = await confirmarEvento<unknown>(
    socket,
    'message:send',
    { roomId: id, text: contenido },
  )
  // El servidor ya guardó el mensaje; si la confirmación no trae un mensaje válido, llegará por new-message.
  const mensaje = normalizarMensaje(confirmado)
  if (!mensaje) return

  // La confirmación y new-message pueden llegar para el mismo mensaje.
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
  const totalParticipantes = participantes.length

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
  <AvisoTemporal>
  <div role="alert" aria-atomic="true">
    El anfitrión eliminó la sala «{salaEliminada}».
    Volverás a Mis salas.
  </div>
  </AvisoTemporal>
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

      {/* Permisos bloqueados (US-12 · FE-06): fuera de las pestañas, visible en Sala y en Chat. */}
      {bloqueados.length > 0 && <Alerta tipo="aviso" anunciar={anunciarBloqueo}>{textoBloqueo}</Alerta>}

      {/* Entradas y salidas: fuera de las pestañas para que se vean y se anuncien en ambas. */}
      <AvisosPresencia avisos={avisosPresencia} />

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
          {/* Participantes (US-09): cuadrícula con quienes están presentes y sus estados de medios */}
          <section aria-labelledby="titulo-participantes" className="flex flex-col gap-3">
            <h2 id="titulo-participantes" className="sr-only">Participantes</h2>
            <CuadriculaParticipantes
              participantes={participantes}
              idSala={sala.id}
              onDetenerPantalla={() => void medios.alternarPantalla()}
            />
            {/* Solo estado de la videollamada: las entradas y salidas se anuncian en AvisosPresencia. */}
            {avisoLlamada && (
              <Alerta tipo="aviso">{avisoLlamada}</Alerta>
            )}
            <p role="status" aria-live="polite" className="text-xs text-texto-suave empty:-mt-3">
              {llamada.mensaje
                ?? (llamada.estado === 'uniendo' ? 'Entrando a la videollamada…' : '')}
            </p>
            {erroresMedios.map(({ ranura, mensaje, yaExplicado }) => (yaExplicado
              // Ya se anunció en el diálogo de error: se recuerda como texto, sin role="alert".
              ? <AvisoTemporal key={ranura}><p className="rounded-lg border border-error/60 bg-error-tenue px-4 py-3 text-sm text-error">{mensaje}</p></AvisoTemporal>
              : <Alerta key={ranura} tipo="error">{mensaje}</Alerta>))}
          </section>

          {/* Barra inferior de controles (US-13 y US-14) */}
          <div
            role="toolbar"
            aria-label="Controles de llamada"
            className="flex flex-col gap-3 rounded-2xl border border-borde bg-superficie p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            {/* Grupo de medios: 2 columnas en móvil, fila única compacta en escritorio */}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              {/* Micrófono */}
              <button
                type="button"
                onClick={() => alPulsarMedio('audio')}
                aria-pressed={microfonoActivo}
                aria-busy={medios.permisos.audio === 'pidiendo' || undefined}
                aria-label={microfonoActivo ? 'Micrófono encendido. Pulsar para silenciar' : 'Micrófono apagado. Pulsar para activar'}
                title={microfonoActivo ? 'Silenciar micrófono' : 'Activar micrófono'}
                className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${
                  microfonoActivo
                    ? 'border-exito/40 bg-exito/15 text-exito hover:bg-exito/25'
                    : 'border-borde bg-secundario text-texto hover:bg-borde'
                }`}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0">
                  <rect x="9" y="2" width="6" height="12" rx="3" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <path d="M12 19v3" />
                  {!microfonoActivo && <path d="M3 3l18 18" />}
                </svg>
                <span>{microfonoActivo ? 'Silenciar mic.' : 'Activar mic.'}</span>
              </button>

              {/* Cámara */}
              <button
                type="button"
                onClick={() => alPulsarMedio('camara')}
                aria-pressed={camaraActiva}
                aria-busy={medios.permisos.camara === 'pidiendo' || undefined}
                aria-label={camaraActiva ? 'Cámara encendida. Pulsar para apagar' : 'Cámara apagada. Pulsar para encender'}
                title={camaraActiva ? 'Apagar cámara' : 'Encender cámara'}
                className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${
                  camaraActiva
                    ? 'border-exito/40 bg-exito/15 text-exito hover:bg-exito/25'
                    : 'border-borde bg-secundario text-texto hover:bg-borde'
                }`}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0">
                  <rect x="2" y="6" width="13" height="12" rx="2" />
                  <path d="m15 10 6-3v10l-6-3" />
                  {!camaraActiva && <path d="M3 3l18 18" />}
                </svg>
                <span>{camaraActiva ? 'Apagar cámara' : 'Encender cámara'}</span>
              </button>

              {/* Compartir pantalla (en móvil ocupa 2 columnas si está en la fila de abajo o se adapta limpio) */}
              <button
                type="button"
                onClick={() => void medios.alternarPantalla()}
                aria-pressed={pantallaActiva}
                aria-disabled={!medios.puedeCompartirPantalla || undefined}
                aria-busy={medios.permisos.pantalla === 'pidiendo' || undefined}
                aria-label={
                  !medios.puedeCompartirPantalla
                    ? 'Compartir pantalla no disponible en este navegador o dispositivo'
                    : pantallaActiva
                      ? 'Estás presentando. Pulsar para dejar de compartir'
                      : 'Compartir pantalla con la sala'
                }
                title={
                  !medios.puedeCompartirPantalla
                    ? 'Este navegador o dispositivo móvil no permite compartir pantalla'
                    : pantallaActiva
                      ? 'Dejar de compartir pantalla'
                      : 'Compartir pantalla'
                }
                className={`col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento sm:col-span-1 ${
                  !medios.puedeCompartirPantalla
                    ? 'cursor-not-allowed border-borde bg-secundario/50 text-texto-suave opacity-70'
                    : pantallaActiva
                      ? 'cursor-pointer border-acento bg-acento text-white hover:bg-acento/90'
                      : 'cursor-pointer border-borde bg-secundario text-texto hover:bg-borde'
                }`}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0">
                  <rect x="2" y="3" width="20" height="14" rx="2" />
                  <path d="M8 21h8M12 17v4" />
                  {!medios.puedeCompartirPantalla && <path d="M3 3l18 18" />}
                </svg>
                <span>
                  {!medios.puedeCompartirPantalla
                    ? 'Pantalla no disponible'
                    : pantallaActiva
                      ? 'Dejar de compartir'
                      : 'Compartir pantalla'}
                </span>
              </button>
            </div>

            {/* Separador visual + Botón Salir diferenciado (S5-C02) */}
            <div className="flex justify-center border-t border-borde pt-2.5 sm:justify-end sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
              <Boton
                variante="peligro"
                ancho="auto"
                onClick={salirDeLaSala}
                aria-label="Salir de la sala de estudio"
                title="Abandonar la sala"
              >
                Salir
              </Boton>
            </div>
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
  cargarAnteriores={async () => {
    const cargar = cargarAnterioresRef.current
    if (!cargar) throw new Error('El chat no está conectado. Vuelve a intentarlo al recuperar la conexión.')
    await cargar()
  }}
  reintentarConexion={() => setReintentoChat((valor) => valor + 1)}
  userId={perfil.uid}
  sinPermisosMedios={bloqueados.length > 0}
  mensajes={mensajesChat.map((mensaje) => ({
    id: mensaje.id,
    autorUid: mensaje.userId ?? '',
    autor: mensaje.userName,
    texto: mensaje.text,
    fecha: fechaMensaje(mensaje.createdAt),
  }))}
  enviarMensaje={enviarMensajeReal}
/>
        </aside>
      </div>
      {pestanaMovil === 'chat' && <div className="lg:hidden"><Boton variante="peligro" onClick={salirDeLaSala}>Salir de la sala</Boton></div>}

      {/* Fuera de las pestañas: un <dialog> dentro de un panel con display:none no se mostraría. */}
      <DialogoPermisoMedios
        dialogo={dialogoMedios}
        onPermitir={pedirDesdeDialogo}
        onReintentar={pedirDesdeDialogo}
        onCerrar={() => setDialogoMedios(null)}
      />
    </section>
  )
}

export default Sala
