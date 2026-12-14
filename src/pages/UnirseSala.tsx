import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Alerta from '../components/Alerta'
import Boton from '../components/Boton'
import CampoTexto from '../components/CampoTexto'
import EstadoCargando from '../components/EstadoCargando'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import { ApiError } from '../services/api'
import { obtenerSalaPorId, unirseASala } from '../services/salasService'

interface ErroresFormulario {
  id?: string
  general?: string
}

function UnirseSala() {
  const { estado, perfil } = useAuth()
  const navigate = useNavigate()
  const [id, setId] = useState('')
  const [uniendo, setUniendo] = useState(false)
  const [errores, setErrores] = useState<ErroresFormulario>({})

  useTituloPagina(errores.id || errores.general ? 'No pudimos entrar a la sala' : 'Unirse a una sala')

  async function manejarSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (uniendo) return
    const codigo = id.trim()
    if (!codigo) {
      setErrores({ id: 'Escribe el ID que te compartió el anfitrión.' })
      return
    }
    if (!/^[a-zA-Z0-9_-]{2,60}$/.test(codigo)) {
      setErrores({ id: 'El ID debe tener entre 2 y 60 caracteres: letras, números, guion o guion bajo.' })
      return
    }
    if (!perfil) {
      setErrores({ general: 'Inicia sesión para unirte a una sala.' })
      return
    }

    setUniendo(true)
    setErrores({})
    try {
      try {
        await unirseASala(codigo)
      } catch (err) {
        if (err instanceof ApiError && err.status === 404 && err.codigo === 'ROOM_NOT_FOUND') throw err
        if (import.meta.env.DEV) console.warn('[Salas] No se pudo registrar la membresía', err)
      }
      const sala = await obtenerSalaPorId(codigo, perfil.uid)
      if (!sala.id || sala.id !== codigo) {
        setErrores({ id: 'Sala no encontrada. Comprueba el ID con el anfitrión e inténtalo de nuevo.' })
        return
      }
      navigate(`/salas/${encodeURIComponent(sala.id)}`, {
        state: { salaRecienCreada: sala, esAnfitrion: sala.anfitrionUid === perfil.uid },
      })
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setErrores({ id: 'Sala no encontrada. Comprueba el ID con el anfitrión e inténtalo de nuevo.' })
      } else {
        setErrores({ general: err instanceof Error ? err.message : 'No pudimos entrar a la sala. Inténtalo de nuevo.' })
      }
    } finally {
      setUniendo(false)
    }
  }

  if (estado === 'cargando') return <EstadoCargando />

  return (
    <section aria-labelledby="unirse-sala-titulo" className="flex w-full flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <h1 id="unirse-sala-titulo" tabIndex={-1} className="text-3xl font-bold tracking-tight text-texto outline-none">
            Unirse a una sala
          </h1>
          <p className="text-texto-suave">Pídele el ID al anfitrión de tu grupo para entrar directamente.</p>
        </div>

        <Boton to="/salas" variante="secundario" ancho="auto">
          Volver a Mis salas
        </Boton>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={(evento) => { void manejarSubmit(evento) }}
          noValidate
          aria-busy={uniendo}
          className="flex flex-col gap-5 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7"
        >
          <h2 className="text-xl font-bold text-texto">Ingresar código de sala</h2>

          <div className="sr-only" aria-live="assertive" aria-atomic="true">{errores.id}</div>
          {errores.general && <Alerta tipo="error">{errores.general}</Alerta>}

          <CampoTexto
            id="id-sala"
            valor={id}
            etiqueta="ID de la sala"
            autoComplete="off"
            onChange={(valor) => {
              setId(valor)
              setErrores({})
            }}
            error={errores.id}
            maxLength={60}
          />

          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <Boton type="submit" variante="primario" cargando={uniendo}>
              {uniendo ? 'Uniéndome…' : 'Unirse a la sala'}
            </Boton>
            <Boton to="/salas" variante="secundario">
              Cancelar
            </Boton>
          </div>
        </form>

        <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
          <h2 className="text-xl font-bold text-texto">Antes de entrar</h2>
          <ul className="flex flex-col gap-3 text-base leading-relaxed text-texto-suave">
            <li className="flex items-start gap-2.5">
              <span className="mt-1 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>El código tiene <strong className="text-texto">20 caracteres</strong> (letras, números).</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>Una vez te unas, la sala quedará guardada en <strong className="text-base leading-relaxed text-texto-suave">Mis salas</strong> para volver cuando quieras.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>Entrarás con el micrófono y la cámara apagados por privacidad.</span>
            </li>
          </ul>
        </aside>
      </div>
    </section>
  )
}

export default UnirseSala