import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import EstadoCargando from '../components/EstadoCargando'
import EstadoError from '../components/EstadoError'
import Boton from '../components/Boton'
import { ApiError } from '../services/api'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import type { SalaEstudio } from '../services/contrato'
import { obtenerSalaPorId } from '../services/salasService'
import Alerta from '../components/Alerta'
import AvisoTemporal from '../components/AvisoTemporal'
import DialogoPermisoMedios, { type DialogoMedios, type MedioPermiso } from '../components/DialogoPermisoMedios'
import type { EstadoPermiso } from '../hooks/useMediosLocales'
import Chat from '../components/chat'
import AvatarIniciales from '../components/AvatarIniciales'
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
import CuadriculaParticipantes from '../components/CuadriculaParticipantes'
import AvisosPresencia from '../components/AvisosPresencia'
import { construirParticipantes } from '../utils/participantesSala'
import { useVideollamada } from '../hooks/useVideollamada'

function obtenerIniciales(nombres: string, apellidos: string): string {
  return `${nombres.trim().charAt(0)}${apellidos.trim().charAt(0)}`.toUpperCase() || 'TU'
}

function Sala() {
  const socketRef = useRef<SocketChat | null>(null)
  const [socketChat, setSocketChat] = useState<SocketChat | null>(null)
  const [socketUnido, setSocketUnido] = useState<string | null>(null)
  const cargarAnterioresRef = useRef<(() => Promise<void>) | null>(null)
  const [mensajesChat, setMensajesChat] = useState<MensajeChat[]>([])
  const [estadoConexion, setEstadoConexion] = useState<EstadoConexionChat>('Reconectando…')
  const [reintentoChat, setReintentoChat] = useState(0)
  const chatConectado = estadoConexion === 'Conectado'
  const [errorChat, setErrorChat] = useState<string | null>(null)
  const [avisosPresencia, setAvisosPresencia] = useState<Array<{ id: string; texto: string }>>([])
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

  // Pestaña activa del panel lateral (escritorio: Chat | Participantes) y vista móvil (Sala | Chat | Participantes)
  const [pestanaLateral, setPestanaLateral] = useState<'chat' | 'participantes'>('chat')
  const [vistaMovil, setVistaMovil] = useState<'sala' | 'chat' | 'participantes'>('sala')
  const [mensajesSinLeer, setMensajesSinLeer] = useState(false)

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
        presencia: (texto) =>
          setAvisosPresencia((anteriores) =>
            [...anteriores, { id: crypto.randomUUID(), texto }].slice(-20),
          ),
        unido: setSocketUnido,
        presentes: setPresentes,
        avatar: perfil.avatar,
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
  }, [id, perfil?.uid, perfil?.avatar, salaEliminada, reintentoChat])

  const { medios, llamada, salir, aviso: avisoLlamada } = useVideollamada({
    socket: socketChat,
    socketId: socketUnido,
    roomId: id,
    salaEliminada: !!salaEliminada,
  })
  const microfonoActivo = medios.medios.audio
  const camaraActiva = medios.medios.video
  const pantallaActiva = medios.medios.screen

  const [dialogoMedios, setDialogoMedios] = useState<DialogoMedios | null>(null)
  const [errorEnDialogo, setErrorEnDialogo] = useState<Partial<Record<MedioPermiso, EstadoPermiso>>>({})
  const bloqueados = (['audio', 'camara'] as const).filter((ranura) => medios.permisos[ranura] === 'denegado')
  const anunciarBloqueo = bloqueados.some((ranura) => errorEnDialogo[ranura] !== 'denegado')
  const textoBloqueo = bloqueados.length === 2
    ? 'Permisos bloqueados. Puedes usar el chat. Habilita cámara o micrófono desde los permisos del navegador.'
    : bloqueados[0] === 'audio'
      ? 'Permiso de micrófono bloqueado. Puedes usar el chat. Habilítalo desde los permisos del navegador.'
      : 'Permiso de cámara bloqueado. Puedes usar el chat. Habilítala desde los permisos del navegador.'

  const erroresMedios = (['audio', 'camara', 'pantalla'] as const).flatMap((ranura) => {
    const mensaje = medios.errores[ranura]
    if (!mensaje || (ranura !== 'pantalla' && medios.permisos[ranura] === 'denegado')) return []
    const yaExplicado = ranura !== 'pantalla' && errorEnDialogo[ranura] === medios.permisos[ranura]
    return [{ ranura, mensaje, yaExplicado }]
  })

  async function activarMedio(medio: MedioPermiso) {
    const permiso = medio === 'audio' ? await medios.alternarMicrofono() : await medios.alternarCamara()
    if (!permiso) return
    if (permiso === 'concedido') {
      setErrorEnDialogo((anteriores) => ({ ...anteriores, [medio]: undefined }))
      return
    }
    setErrorEnDialogo((anteriores) => ({ ...anteriores, [medio]: permiso }))
    setDialogoMedios({ tipo: 'error', medio, permiso })
  }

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

  useEffect(() => {
    if (salaEliminada) setDialogoMedios(null)
  }, [salaEliminada])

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
    const mensaje = normalizarMensaje(confirmado)
    if (!mensaje) return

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

  function seleccionarPestanaLateral(pestana: 'chat' | 'participantes') {
    setPestanaLateral(pestana)
    setVistaMovil(pestana)
    if (pestana === 'chat') setMensajesSinLeer(false)
  }

  if (cargando) return <EstadoCargando />

  if (noEncontrada) {
    return (
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8">
        <section aria-labelledby="titulo-sala-no-encontrada" className="flex w-full flex-col gap-6">
          <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
            <div className="flex flex-col gap-1.5">
              <h1
                id="titulo-sala-no-encontrada"
                tabIndex={-1}
                className="text-3xl font-bold tracking-tight text-texto outline-none"
              >
                Sala no encontrada
              </h1>
              <p className="text-texto-suave">No pudimos conectar con el espacio de estudio solicitado.</p>
            </div>

            <Boton to="/salas" variante="primario" ancho="auto">
              Volver a Mis salas
            </Boton>
          </header>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div
              role="alert"
              className="flex flex-col justify-center gap-5 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-error/15 text-error">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="size-6"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 8v4M12 16h.01" />
                  </svg>
                </span>
                <h2 className="text-xl font-bold text-texto">Esta sala no existe o fue eliminada</h2>
              </div>

              <div className="rounded-lg border border-error/40 bg-error-tenue px-4 py-3 text-sm text-error">
                Esta sala no existe o fue eliminada. Comprueba el enlace con el anfitrión.
              </div>

              <p className="text-base leading-relaxed text-texto-suave">
                Si el anfitrión cerró la sesión o borró el grupo, el código deja de estar activo de inmediato.
              </p>
            </div>

            <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
              <h2 className="text-xl font-bold text-texto">¿Qué puedes hacer ahora?</h2>
              <ul className="flex flex-col gap-2.5 text-base leading-relaxed text-texto-suave">
                <li>• Regresar a <strong className="text-texto">Mis salas</strong> para entrar a otro grupo activo.</li>
                <li>• Solicitar al anfitrión un nuevo ID si crearon otra sala.</li>
                <li>• Crear tu propio espacio de estudio desde el menú lateral.</li>
              </ul>
            </aside>
          </div>
        </section>
      </div>
    )
  }

  if (error || !sala || !perfil) {
    return <EstadoError detalle={error ?? 'No encontramos esta sala.'} onReintentar={() => navigate('/salas')} />
  }

  const esAnfitrion = perfil.uid === sala.anfitrionUid
  const totalParticipantes = participantes.length

  return (
    <section
      aria-labelledby="titulo-sala-activa"
      className="flex h-[calc(100dvh-5rem)] max-h-[calc(100dvh-5rem)] w-full flex-col gap-2.5 overflow-hidden lg:h-[calc(100dvh-2rem)] lg:max-h-[calc(100dvh-2rem)] lg:gap-3"
    >
      {/* Cabecera superior compacta: aprovecha todo el ancho */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-borde pb-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1
            id="titulo-sala-activa"
            tabIndex={-1}
            className="truncate text-xl font-bold tracking-tight text-texto outline-none sm:text-2xl"
          >
            <span className="text-texto-suave"># </span>
            {sala.nombre}
            <span className="hidden font-normal text-texto-suave sm:inline"> · Grupo de estudio</span>
          </h1>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-2 rounded-lg border border-borde bg-barra px-2.5 py-1">
              <span className="hidden text-texto-suave sm:inline">ID:</span>
              <strong className="font-mono text-texto select-all">{sala.id}</strong>
              <button
                type="button"
                onClick={() => void copiarId()}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 font-semibold transition-colors ${
                  idCopiado
                    ? 'bg-exito/20 text-exito'
                    : 'bg-superficie text-texto hover:bg-primario hover:text-white'
                }`}
              >
                {idCopiado ? (
                  <>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                    <span>¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                    <span>Copiar ID</span>
                  </>
                )}
              </button>
            </div>

            {esAnfitrion && (
              <span className="rounded-full bg-acento/20 px-2.5 py-0.5 font-semibold text-acento">
                Anfitrión
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {esAnfitrion && !salaEliminada && (
            <>
              <Boton to={`/salas/${encodeURIComponent(id)}/editar`} variante="secundario" ancho="auto">
                Editar sala
              </Boton>
              <Boton to={`/salas/${encodeURIComponent(id)}/eliminar`} variante="peligro" ancho="auto">
                Eliminar sala
              </Boton>
            </>
          )}
        </div>
      </header>

      {estadoNav.aviso && <Alerta tipo="error">{estadoNav.aviso}</Alerta>}

      {salaEliminada && (
        <AvisoTemporal>
          <div role="alert" aria-atomic="true">
            El anfitrión eliminó la sala «{salaEliminada}». Volverás a Mis salas.
          </div>
        </AvisoTemporal>
      )}

      {/* Permisos bloqueados (US-12 · FE-06) */}
      {bloqueados.length > 0 && <Alerta tipo="aviso" anunciar={anunciarBloqueo}>{textoBloqueo}</Alerta>}

      {/* Entradas y salidas */}
      <AvisosPresencia avisos={avisosPresencia} />

      {/* Selector de pestañas en MÓVIL (Sala / Chat / Participantes) */}
      <div role="tablist" aria-label="Vistas de la sala" className="grid grid-cols-3 gap-1.5 rounded-xl bg-barra p-1 lg:hidden">
        <button
          type="button"
          role="tab"
          aria-selected={vistaMovil === 'sala'}
          onClick={() => setVistaMovil('sala')}
          className={`min-h-10 cursor-pointer rounded-lg text-sm font-semibold transition-colors ${
            vistaMovil === 'sala' ? 'bg-primario text-white' : 'text-texto-suave hover:text-texto'
          }`}
        >
          Sala
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={vistaMovil === 'chat'}
          onClick={() => seleccionarPestanaLateral('chat')}
          className={`relative min-h-10 cursor-pointer rounded-lg text-sm font-semibold transition-colors ${
            vistaMovil === 'chat' ? 'bg-primario text-white' : 'text-texto-suave hover:text-texto'
          }`}
        >
          Chat
          {mensajesSinLeer && vistaMovil !== 'chat' && (
            <span aria-hidden="true" className="ml-1.5 inline-block size-2 rounded-full bg-exito" />
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={vistaMovil === 'participantes'}
          onClick={() => seleccionarPestanaLateral('participantes')}
          className={`min-h-10 cursor-pointer rounded-lg text-sm font-semibold transition-colors ${
            vistaMovil === 'participantes' ? 'bg-primario text-white' : 'text-texto-suave hover:text-texto'
          }`}
        >
          Participantes ({totalParticipantes})
        </button>
      </div>

      {/* Área principal dividida: Escenario + Controles a la izquierda | Pestañas Chat/Participantes a la derecha */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Columna izquierda (8/12): Escenario de video + Barra de controles fija abajo */}
        <div
          className={`min-h-0 flex-col justify-between gap-2.5 overflow-y-auto lg:col-span-8 lg:overflow-hidden ${
            vistaMovil === 'sala' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <section aria-labelledby="titulo-participantes" className="flex min-h-0 flex-1 flex-col gap-2">
            <h2 id="titulo-participantes" className="sr-only">Participantes</h2>

            <CuadriculaParticipantes
              participantes={participantes}
              idSala={sala.id}
              idCopiado={idCopiado}
              onCopiarId={() => void copiarId()}
              onVerTodosParticipantes={() => seleccionarPestanaLateral('participantes')}
            />

            {avisoLlamada && <Alerta tipo="aviso">{avisoLlamada}</Alerta>}

            <p role="status" aria-live="polite" className="shrink-0 text-xs text-texto-suave empty:hidden">
              {llamada.mensaje ?? (llamada.estado === 'uniendo' ? 'Entrando a la videollamada…' : '')}
            </p>

            {erroresMedios.map(({ ranura, mensaje, yaExplicado }) =>
              yaExplicado ? (
                <AvisoTemporal key={ranura}>
                  <p className="rounded-lg border border-error/60 bg-error-tenue px-4 py-2 text-xs text-error">
                    {mensaje}
                  </p>
                </AvisoTemporal>
              ) : (
                <Alerta key={ranura} tipo="error">{mensaje}</Alerta>
              ),
            )}
          </section>

          {/* Barra inferior de controles (US-13 y US-14): siempre visible en una sola fila */}
          <div
            role="toolbar"
            aria-label="Controles de llamada"
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-borde bg-superficie px-3 py-2 shadow-md"
          >
            <div className="flex flex-wrap items-center gap-2">
              {/* Micrófono */}
              <button
                type="button"
                onClick={() => alPulsarMedio('audio')}
                aria-pressed={microfonoActivo}
                aria-busy={medios.permisos.audio === 'pidiendo' || undefined}
                // WCAG 2.5.3: el nombre accesible empieza con el texto visible del botón.
                aria-label={microfonoActivo ? 'Silenciar mic. (micrófono encendido)' : 'Activar mic. (micrófono apagado)'}
                title={microfonoActivo ? 'Silenciar micrófono' : 'Activar micrófono'}
                className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento xl:text-sm ${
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
                // WCAG 2.5.3: el nombre accesible empieza con el texto visible del botón.
                aria-label={camaraActiva ? 'Apagar cámara (cámara encendida)' : 'Encender cámara (cámara apagada)'}
                title={camaraActiva ? 'Apagar cámara' : 'Encender cámara'}
                className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento xl:text-sm ${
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

              {/* Compartir pantalla */}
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
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento xl:text-sm ${
                  !medios.puedeCompartirPantalla
                    ? 'cursor-not-allowed border-borde bg-secundario/50 text-texto-suave opacity-70'
                    : pantallaActiva
                      ? 'cursor-pointer border-acento bg-acento text-barra hover:bg-acento/90'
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

            <div className="ml-auto flex items-center border-l border-borde pl-2.5">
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

        {/* Columna derecha (4/12): Panel con pestañas Chat | Participantes */}
        <aside
          aria-label="Panel lateral de la sala"
          className={`min-h-0 flex-col gap-3 overflow-hidden rounded-2xl border border-borde/80 bg-barra p-3.5 sm:p-4 lg:col-span-4 ${
            vistaMovil === 'sala' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Pestañas del panel lateral (Escritorio) */}
          <div
            role="tablist"
            aria-label="Secciones del panel lateral"
            className="hidden shrink-0 grid-cols-2 gap-1 rounded-xl bg-superficie p-1 lg:grid"
          >
            <button
              type="button"
              role="tab"
              aria-selected={pestanaLateral === 'chat'}
              onClick={() => seleccionarPestanaLateral('chat')}
              className={`relative flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors ${
                pestanaLateral === 'chat'
                  ? 'bg-primario text-white shadow-sm'
                  : 'text-texto-suave hover:text-texto'
              }`}
            >
              <span>Chat</span>
              {mensajesSinLeer && pestanaLateral !== 'chat' && (
                <span
                  aria-label="Mensajes nuevos"
                  className="inline-block size-2 rounded-full bg-exito"
                />
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={pestanaLateral === 'participantes'}
              onClick={() => seleccionarPestanaLateral('participantes')}
              className={`flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                pestanaLateral === 'participantes'
                  ? 'bg-primario text-white shadow-sm'
                  : 'text-texto-suave hover:text-texto'
              }`}
            >
              <span>Participantes</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                  pestanaLateral === 'participantes'
                    ? 'bg-white/20 text-white'
                    : 'bg-barra text-texto-suave'
                }`}
              >
                {totalParticipantes}
              </span>
            </button>
          </div>

          {/* Contenido de la pestaña Chat */}
          <div
            role="tabpanel"
            aria-label="Chat de estudio"
            className={`min-h-0 flex-1 flex-col gap-2 overflow-hidden ${
              pestanaLateral === 'chat' || vistaMovil === 'chat' ? 'flex' : 'hidden'
            }`}
          >
            {errorChat && <Alerta tipo="error">{errorChat}</Alerta>}

            <Chat
              key={id}
              estadoConexion={estadoConexion}
              cargarAnteriores={async () => {
                const cargar = cargarAnterioresRef.current
                if (!cargar) {
                  throw new Error('El chat no está conectado. Vuelve a intentarlo al recuperar la conexión.')
                }
                await cargar()
              }}
              reintentarConexion={() => setReintentoChat((valor) => valor + 1)}
              userId={perfil.uid}
              sinPermisosMedios={bloqueados.length > 0}
              onMensajesNuevos={(nuevo) => {
                if (nuevo && pestanaLateral !== 'chat') setMensajesSinLeer(true)
              }}
              mensajes={mensajesChat.map((mensaje) => ({
                id: mensaje.id,
                autorUid: mensaje.userId ?? '',
                autor: mensaje.userName,
                texto: mensaje.text,
                fecha: fechaMensaje(mensaje.createdAt),
              }))}
              enviarMensaje={enviarMensajeReal}
            />
          </div>

          {/* Contenido de la pestaña Participantes */}
          <div
            role="tabpanel"
            aria-label="Lista de participantes"
            className={`min-h-0 flex-1 flex-col gap-3 ${
              pestanaLateral === 'participantes' || vistaMovil === 'participantes' ? 'flex' : 'hidden'
            }`}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-borde/70 pb-2.5">
              <h2 className="text-sm font-semibold text-texto">
                En la sala ({totalParticipantes})
              </h2>
              <button
                type="button"
                onClick={() => void copiarId()}
                className="cursor-pointer rounded-lg border border-borde bg-superficie px-2.5 py-1 text-xs font-medium text-texto transition-colors hover:bg-secundario"
              >
                {idCopiado ? 'ID copiado ✓' : 'Invitar (Copiar ID)'}
              </button>
            </div>

            <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
              {participantes.map((p) => {
                const esAnfitrionParticipante = p.uid === sala.anfitrionUid
                return (
                  <li
                    key={`lista-${p.uid}`}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                      p.propio
                        ? 'border-acento/40 bg-nav-activo'
                        : 'border-borde/70 bg-superficie'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AvatarIniciales iniciales={p.iniciales} avatar={p.avatar} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-texto">
                          {p.propio ? `Tú · ${p.nombre}` : p.nombre}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-texto-suave">
                          {esAnfitrionParticipante && (
                            <span className="font-semibold text-acento">Anfitrión</span>
                          )}
                          {p.media.screen && (
                            <span className="font-semibold text-exito">· Presentando</span>
                          )}
                          {!esAnfitrionParticipante && !p.media.screen && (
                            <span>Estudiante</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Indicadores de estado de micrófono y cámara */}
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        title={p.media.audio ? 'Micrófono activo' : 'Micrófono silenciado'}
                        className={`inline-flex size-7 items-center justify-center rounded-lg border ${
                          p.media.audio
                            ? 'border-exito/40 bg-exito/15 text-exito'
                            : 'border-borde bg-barra text-texto-suave'
                        }`}
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                          <rect x="9" y="2" width="6" height="12" rx="3" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <path d="M12 19v3" />
                          {!p.media.audio && <path d="M3 3l18 18" />}
                        </svg>
                        <span className="sr-only">
                          {p.media.audio ? 'Micrófono activo' : 'Micrófono silenciado'}
                        </span>
                      </span>

                      <span
                        title={p.media.video ? 'Cámara encendida' : 'Cámara apagada'}
                        className={`inline-flex size-7 items-center justify-center rounded-lg border ${
                          p.media.video
                            ? 'border-exito/40 bg-exito/15 text-exito'
                            : 'border-borde bg-barra text-texto-suave'
                        }`}
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                          <rect x="2" y="6" width="13" height="12" rx="2" />
                          <path d="m15 10 6-3v10l-6-3" />
                          {!p.media.video && <path d="M3 3l18 18" />}
                        </svg>
                        <span className="sr-only">
                          {p.media.video ? 'Cámara encendida' : 'Cámara apagada'}
                        </span>
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </aside>
      </div>

      {vistaMovil !== 'sala' && (
        <div className="lg:hidden">
          <Boton variante="peligro" onClick={salirDeLaSala}>Salir de la sala</Boton>
        </div>
      )}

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