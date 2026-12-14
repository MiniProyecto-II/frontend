import AvatarIniciales from '../components/AvatarIniciales'
import Boton from '../components/Boton'
import EstadoCargando from '../components/EstadoCargando'
import EstadoError from '../components/EstadoError'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'

const TITULO = 'Mi perfil'

function obtenerIniciales(nombres: string, apellidos: string): string {
  const n = nombres.trim().charAt(0)
  const a = apellidos.trim().charAt(0)
  return `${n}${a}`.toUpperCase() || 'US'
}

function Perfil() {
  useTituloPagina(TITULO)
  const { estado, perfil, errorSesion, reintentarSesion } = useAuth()

  if (estado === 'cargando') {
    return <EstadoCargando />
  }

  if (estado === 'error' || !perfil) {
    return (
      <EstadoError
        detalle={errorSesion ?? 'No encontramos los datos de tu perfil.'}
        onReintentar={() => {
          void reintentarSesion()
        }}
      />
    )
  }

  const iniciales = obtenerIniciales(perfil.firstName, perfil.lastName)

  return (
    <section aria-labelledby="titulo-perfil" className="flex w-full flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <h1 id="titulo-perfil" tabIndex={-1} className="text-3xl font-bold tracking-tight text-texto outline-none">
            {TITULO}
          </h1>
          <p className="text-texto-suave">Así te verá tu equipo dentro de las salas.</p>
        </div>

        <Boton to="/salas" variante="secundario" ancho="auto">
          Volver a Mis salas
        </Boton>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <AvatarIniciales iniciales={iniciales} avatar={perfil.avatar} tamano="lg" />
            <div className="flex flex-col gap-1">
              <h2 className="text-2xl font-bold text-texto">
                {perfil.firstName} {perfil.lastName}
              </h2>
              <p className="text-base font-semibold text-acento">@{perfil.username}</p>
              <p className="text-sm text-texto-suave">{perfil.email}</p>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-borde/70 pt-5 sm:flex-row sm:flex-wrap">
            <Boton to="/perfil/editar" variante="primario" ancho="auto">
              Editar perfil
            </Boton>
            <div className="sm:ml-auto">
              <Boton to="/perfil/eliminar" variante="peligro" ancho="auto">
                Eliminar cuenta
              </Boton>
            </div>
          </div>
        </div>

        <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
          <h2 className="text-xl font-bold text-texto">Tu identidad en clase</h2>
          <p className="text-base leading-relaxed text-texto-suave">
            Tu nombre, iniciales y color de avatar identifican tus mensajes en el chat y tu tarjeta en la videollamada.
          </p>
        </aside>
      </div>
    </section>
  )
}

export default Perfil