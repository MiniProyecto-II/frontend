import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import Alerta from '../components/Alerta'
import Boton from '../components/Boton'
import CampoTexto from '../components/CampoTexto'
import EstadoCargando from '../components/EstadoCargando'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import { ApiError } from '../services/api'
import type { SalaEstudio } from '../services/contrato'
import { actualizarSala, obtenerSalaPorId } from '../services/salasService'

interface ErroresFormulario {
  name?: string
  general?: string
}

function EditarSala() {
  const { estado, perfil } = useAuth()
  const { id = '' } = useParams()
  const [sala, setSala] = useState<SalaEstudio | null>(null)
  const [cargandoSala, setCargandoSala] = useState(true)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [guardadoExitoso, setGuardadoExitoso] = useState(false)
  const [errores, setErrores] = useState<ErroresFormulario>({})

  useEffect(() => {
    if (!perfil || !id) {
      setSala(null)
      setErrorCarga('No pudimos identificar la sala o la sesión.')
      setCargandoSala(false)
      return
    }
    const controller = new AbortController()
    setCargandoSala(true)
    setSala(null)
    setErrorCarga(null)
    setGuardadoExitoso(false)
    setErrores({})
    obtenerSalaPorId(id, perfil.uid, controller.signal)
      .then((datos) => {
        if (controller.signal.aborted) return
        setSala(datos)
        setName(datos.nombre)
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setErrorCarga(err instanceof Error ? err.message : 'No pudimos cargar la sala.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargandoSala(false)
      })
    return () => controller.abort()
  }, [id, perfil?.uid])

  const hayErrores = Boolean(errores.name || errores.general)

  const tituloActual = guardadoExitoso
    ? 'Sala actualizada'
    : hayErrores
      ? 'No pudimos guardar los cambios'
      : 'Editar sala'

  useTituloPagina(tituloActual)

  if (estado === 'cargando' || cargandoSala) {
    return <EstadoCargando />
  }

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

  if (guardadoExitoso) {
    return (
      <section aria-labelledby="titulo-exito-sala" className="flex w-full flex-col gap-6">
        <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1.5">
            <h1
              id="titulo-exito-sala"
              tabIndex={-1}
              className="text-3xl font-bold tracking-tight text-texto outline-none"
            >
              Sala actualizada
            </h1>
            <p className="text-texto-suave">Los cambios ya están visibles para todos los participantes.</p>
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
              <h2 className="text-xl font-bold text-texto">Nuevo nombre: «{sala.nombre}»</h2>
            </div>

            <div className="rounded-lg border border-exito/40 bg-exito-tenue px-4 py-3 text-sm text-exito">
              El nombre de la sala se actualizó correctamente.
            </div>

            <p className="text-base leading-relaxed text-texto-suave">
              El cambio ya se refleja en tu lista de salas y dentro de la sesión de estudio.
            </p>
          </div>

          <aside className="flex flex-col justify-center gap-3 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
            <h2 className="text-xl font-bold text-texto">Acceso sin cambios</h2>
            <p className="text-base leading-relaxed text-texto-suave">
              El código <span className="font-mono text-sm text-texto">{sala.id}</span> sigue siendo exactamente el mismo; nadie tendrá que volver a unirse.
            </p>
          </aside>
        </div>
      </section>
    )
  }

  function validarLocalmente(): ErroresFormulario {
    const nuevos: ErroresFormulario = {}
    if (name.trim().length < 2 || name.trim().length > 60) {
      nuevos.name = 'Escribe entre 2 y 60 caracteres para el nombre de la sala.'
    }
    return nuevos
  }

  async function manejarSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (!sala || !perfil || guardando || sala.anfitrionUid !== perfil.uid) return

    const validacion = validarLocalmente()
    if (Object.keys(validacion).length > 0) {
      setErrores(validacion)
      return
    }

    setGuardando(true)
    setErrores({})

    try {
      const actualizado = await actualizarSala(sala.id, name, perfil.uid)
      setSala(actualizado)
      setGuardadoExitoso(true)
    } catch (err) {
      if (err instanceof ApiError) {
        const nuevosErrores: ErroresFormulario = {}
        if (err.campos?.name) nuevosErrores.name = err.campos.name
        if (err.codigo === 'INVALID_ROOM_NAME') nuevosErrores.name = err.message
        if (Object.keys(nuevosErrores).length === 0) {
          nuevosErrores.general = err.message
        }
        setErrores(nuevosErrores)
      } else {
        setErrores({ general: 'No pudimos guardar los cambios. Inténtalo de nuevo.' })
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section aria-labelledby="titulo-editar-sala" className="flex w-full flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <h1
            id="titulo-editar-sala"
            tabIndex={-1}
            className="text-3xl font-bold tracking-tight text-texto outline-none"
          >
            {tituloActual}
          </h1>
          <p className="text-texto-suave">Actualiza el nombre visible de tu grupo de estudio.</p>
        </div>

        <Boton to="/salas" variante="secundario" ancho="auto">
          Volver a Mis salas
        </Boton>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={(e) => {
            void manejarSubmit(e)
          }}
          noValidate
          className="flex flex-col gap-5 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7"
        >
          <h2 className="text-xl font-bold text-texto">{hayErrores ? 'Revisa los datos' : 'Editar sala'}</h2>

          {errores.general && <Alerta tipo="error">{errores.general}</Alerta>}

          <CampoTexto
            id="sala"
            valor={name}
            etiqueta="Nombre de la sala"
            onChange={(v) => {
              setName(v)
              if (errores.name) setErrores((prev) => ({ ...prev, name: undefined }))
            }}
            error={errores.name}
            maxLength={60}
          />

          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <Boton type="submit" variante="primario" cargando={guardando}>
              {guardando ? 'Guardando…' : hayErrores ? 'Corregir' : 'Guardar cambios'}
            </Boton>
            <Boton to="/salas" variante="secundario">
              Cancelar
            </Boton>
          </div>
        </form>

        <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
          <h2 className="text-xl font-bold text-texto">Detalles de la sala</h2>
          <p className="text-sm text-texto-suave">
            ID de acceso: <strong className="font-mono text-texto">{sala.id}</strong>
          </p>
          <p className="text-sm leading-relaxed text-texto-suave">
            El ID de la sala no cambia al renombrarla; tus compañeros podrán seguir entrando con el mismo enlace o código.
          </p>
        </aside>
      </div>
    </section>
  )
}

export default EditarSala