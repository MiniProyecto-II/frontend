import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Alerta from '../components/Alerta'
import Boton from '../components/Boton'
import CampoTexto from '../components/CampoTexto'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import { crearSalaEstudio } from '../services/salasService'

function obtenerIniciales(nombres: string, apellidos: string): string {
  const n = nombres.trim().charAt(0)
  const a = apellidos.trim().charAt(0)
  return `${n}${a}`.toUpperCase() || 'US'
}

function CrearSala() {
  const navigate = useNavigate()
  const { perfil } = useAuth()

  const [nombre, setNombre] = useState('')
  const [errorNombre, setErrorNombre] = useState<string | null>(null)
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [creando, setCreando] = useState(false)

  const hayError = Boolean(errorNombre || errorGeneral)
  const tituloActual = hayError ? 'Tu sala necesita un nombre' : 'Crear una sala'
  useTituloPagina(tituloActual)

  async function manejarSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (!perfil || creando) return

    const limpio = nombre.trim()
    if (limpio.length === 0) {
      setErrorNombre('Escribe un nombre para crear la sala.')
      return
    }
    if (limpio.length < 3) {
      setErrorNombre('El nombre de la sala debe tener al menos 3 caracteres.')
      return
    }

    setCreando(true)
    setErrorNombre(null)
    setErrorGeneral(null)

    try {
      const salaCreada = await crearSalaEstudio(
        { nombre: limpio },
        {
          uid: perfil.uid,
          username: perfil.username,
          iniciales: obtenerIniciales(perfil.firstName, perfil.lastName),
          avatar: perfil.avatar,
        },
      )
      navigate(`/salas/${encodeURIComponent(salaCreada.id)}`, {
        replace: true,
        state: { salaRecienCreada: salaCreada, esAnfitrion: true },
      })
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : 'No pudimos crear la sala. Inténtalo de nuevo.')
      setCreando(false)
    }
  }

  return (
    <section aria-labelledby="titulo-crear-sala" className="flex w-full flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <h1 id="titulo-crear-sala" tabIndex={-1} className="text-3xl font-bold tracking-tight text-texto outline-none">
            {tituloActual}
          </h1>
          <p className="text-texto-suave">
            {hayError ? 'Corrige el campo marcado para continuar.' : 'Dale a tu grupo un espacio propio para estudiar.'}
          </p>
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
          <h2 className="text-xl font-bold text-texto">{hayError ? 'Revisa este campo' : 'Datos de la sala'}</h2>

          {errorGeneral && <Alerta tipo="error">{errorGeneral}</Alerta>}

          <CampoTexto
            id="nombre-sala"
            etiqueta="Nombre de la sala"
            valor={nombre}
            onChange={(v) => {
              setNombre(v)
              if (errorNombre) setErrorNombre(null)
            }}
            error={errorNombre}
            maxLength={60}
          />

          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <Boton type="submit" variante="primario" cargando={creando}>
              {hayError ? 'Corregir' : 'Crear sala y entrar'}
            </Boton>
            <Boton to="/salas" variante="secundario">
              {hayError ? 'Volver a Mis salas' : 'Cancelar'}
            </Boton>
          </div>
        </form>

        <aside className="flex flex-col gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
          <h2 className="text-lg font-bold text-texto">¿Cómo funciona tu sala?</h2>
          <ul className="flex flex-col gap-3 text-sm leading-relaxed text-texto-suave">
            <li className="flex items-start gap-2.5">
              <span className="mt-1 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>Al crearla entrarás automáticamente como <strong className="text-texto">anfitrión</strong> y se generará un ID único.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>Comparte ese ID con tus compañeros para que se unan desde <strong className="text-texto">Unirse con ID</strong>.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>Tendrás audio, cámara, pantalla compartida y chat en tiempo real sin límite de mensajes.</span>
            </li>
          </ul>
        </aside>
      </div>
    </section>
  )
}

export default CrearSala