import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alerta from '../components/Alerta'
import Boton from '../components/Boton'
import EstadoCargando from '../components/EstadoCargando'
import EstadoError from '../components/EstadoError'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import type { SalaEstudio } from '../services/contrato'
import { eliminarSalaEstudio, obtenerSalaPorId } from '../services/salasService'

function EliminarSala() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { perfil } = useAuth()
  const [sala, setSala] = useState<SalaEstudio | null>(null)
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [eliminada, setEliminada] = useState(false)
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null)

  useTituloPagina(eliminada ? 'La sala fue eliminada' : 'Eliminar sala')

  useEffect(() => {
    if (!perfil || !id) return
    const controller = new AbortController()
    setCargando(true)
    setErrorCarga(null)

    obtenerSalaPorId(id, perfil.uid, controller.signal)
      .then((datos) => {
        if (!controller.signal.aborted) {
          setSala(datos)
          setCargando(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setErrorCarga(err instanceof Error ? err.message : 'No pudimos cargar la sala.')
          setCargando(false)
        }
      })

    return () => controller.abort()
  }, [id, perfil])

  useEffect(() => {
    const manejarEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !eliminando && !eliminada) {
        e.preventDefault()
        navigate('/salas')
      }
    }
    window.addEventListener('keydown', manejarEsc)
    return () => window.removeEventListener('keydown', manejarEsc)
  }, [eliminando, eliminada, navigate])

  async function confirmarEliminacion() {
    if (!perfil || !sala || !id || eliminando || sala.anfitrionUid !== perfil.uid) return
    setEliminando(true)
    setErrorEliminar(null)
    try {
      await eliminarSalaEstudio(id, perfil.uid)
      setEliminada(true)
    } catch (err) {
      setErrorEliminar(err instanceof Error ? err.message : 'No pudimos eliminar la sala. Inténtalo de nuevo.')
      setEliminando(false)
    }
  }

  if (eliminada) {
    return (
      <section aria-labelledby="titulo-sala-eliminada" className="flex w-full flex-col gap-6">
        <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1.5">
            <h1
              id="titulo-sala-eliminada"
              tabIndex={-1}
              className="text-3xl font-bold tracking-tight text-texto outline-none"
            >
              La sala fue eliminada
            </h1>
            <p className="text-texto-suave">El espacio y su historial se cerraron correctamente.</p>
          </div>

          <Boton to="/salas" variante="primario" ancho="auto">
            Volver a Mis salas
          </Boton>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="flex flex-col justify-center gap-5 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7">
            <div className="flex items-center gap-3">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-exito/15 text-exito">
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
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              <h2 className="text-xl font-bold text-texto">
                {sala ? `«${sala.nombre}» ya no está disponible` : 'Sala eliminada correctamente'}
              </h2>
            </div>

            <div className="rounded-lg border border-exito/40 bg-exito-tenue px-4 py-3 text-sm text-exito">
              La sala y su historial se eliminaron correctamente.
            </div>

            <p className="text-base leading-relaxed text-texto-suave">
              Todos los participantes conectados han sido desconectados y el código de acceso quedó deshabilitado.
            </p>
          </div>

          <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
            <h2 className="text-xl font-bold text-texto">¿Qué puedes hacer ahora?</h2>
            <ul className="flex flex-col gap-2.5 text-base leading-relaxed text-texto-suave">
              <li>• Regresar a <strong className="text-texto">Mis salas</strong> para entrar a otro grupo activo.</li>
              <li>• Crear una nueva sala de estudio con un nuevo código de invitación.</li>
              <li>• Unirte a la sala de un compañero usando su ID.</li>
            </ul>
          </aside>
        </div>
      </section>
    )
  }

  if (cargando) return <EstadoCargando />

  if (errorCarga || !sala) {
    return (
      <section aria-labelledby="titulo-sala-no-encontrada" className="flex w-full flex-col gap-6">
        <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1.5">
            <h1
              id="titulo-sala-no-encontrada"
              tabIndex={-1}
              className="text-3xl font-bold tracking-tight text-texto outline-none"
            >
              Sala no disponible
            </h1>
            <p className="text-texto-suave">No pudimos encontrar el espacio de estudio solicitado.</p>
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
              <h2 className="text-xl font-bold text-texto">
                {errorCarga ?? 'La sala no existe.'}
              </h2>
            </div>

            <div className="rounded-lg border border-error/40 bg-error-tenue px-4 py-3 text-sm text-error">
              Es posible que la sala haya sido eliminada por su anfitrión o que el enlace sea incorrecto.
            </div>

            <p className="text-base leading-relaxed text-texto-suave">
              Regresa a tus grupos activos para continuar estudiando o crea una sala nueva.
            </p>
          </div>

          <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
            <h2 className="text-xl font-bold text-texto">¿Qué puedes hacer ahora?</h2>
            <ul className="flex flex-col gap-2.5 text-base leading-relaxed text-texto-suave">
              <li>• Revisar tus grupos disponibles en <strong className="text-texto">Mis salas</strong>.</li>
              <li>• Pedirle al anfitrión un nuevo código de invitación si la sala fue recreada.</li>
              <li>• Crear tu propia sala de estudio desde el menú lateral.</li>
            </ul>
          </aside>
        </div>
      </section>
    )
  }

  const totalParticipantes = sala.participantes.length || 1

  return (
    <section aria-labelledby="titulo-eliminar-sala" className="flex w-full flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <h1 id="titulo-eliminar-sala" tabIndex={-1} className="text-3xl font-bold tracking-tight text-texto outline-none">
            Eliminar sala
          </h1>
          <p className="text-texto-suave">Confirma si deseas cerrar permanentemente este espacio.</p>
        </div>

        <Boton to="/salas" variante="secundario" ancho="auto">
          Volver a Mis salas
        </Boton>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Tarjeta izquierda: limpia, igual que Eliminar cuenta */}
        <div
          role="region"
          aria-labelledby="subtitulo-confirmar-sala"
          aria-describedby="descripcion-eliminar-sala"
          className="flex flex-col justify-center gap-5 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7"
        >
          <h2 id="subtitulo-confirmar-sala" className="text-xl font-bold text-texto">
            ¿Eliminar {sala.nombre}?
          </h2>

          <div className="rounded-lg border border-error/40 bg-error-tenue px-4 py-3 text-sm text-error">
            Esta acción no se puede deshacer.
          </div>

          {errorEliminar && <Alerta tipo="error">{errorEliminar}</Alerta>}

          <div className="mt-1 flex flex-col gap-3 sm:flex-row">
            <Boton onClick={() => navigate('/salas')} disabled={eliminando} variante="secundario">
              Cancelar
            </Boton>

            <Boton
              variante="peligro"
              cargando={eliminando}
              onClick={() => {
                void confirmarEliminacion()
              }}
            >
              {eliminando ? 'Eliminando sala…' : 'Eliminar sala'}
            </Boton>
          </div>
        </div>

        {/* Tarjeta derecha: consecuencias + datos clave de la sala */}
        <aside
          id="descripcion-eliminar-sala"
          className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5"
        >
          <h2 className="text-xl font-bold text-texto">¿Qué ocurre al eliminarla?</h2>

          <ul className="flex flex-col gap-2.5 text-base leading-relaxed text-texto-suave">
            <li>• Se eliminan permanentemente la sala y todo su historial de chat.</li>
            <li>
              •{' '}
              {totalParticipantes === 1
                ? 'Los participantes recibirán un aviso y volverán a Mis salas.'
                : `Los ${totalParticipantes} participantes recibirán un aviso y volverán a Mis salas.`}
            </li>
            <li>
              • El código <span className="font-mono text-sm text-texto">{sala.id}</span> dejará de funcionar de inmediato.
            </li>
          </ul>
        </aside>
      </div>
    </section>
  )
}

export default EliminarSala