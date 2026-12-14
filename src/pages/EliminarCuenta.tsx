import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alerta from '../components/Alerta'
import Boton from '../components/Boton'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'

const TITULO = 'Eliminar cuenta'

function EliminarCuenta() {
  useTituloPagina(TITULO)
  const navigate = useNavigate()
  const { eliminarCuenta } = useAuth()

  const [eliminando, setEliminando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const contenedorRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const manejarTeclado = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape' && !eliminando) {
        evento.preventDefault()
        navigate('/perfil')
      }
      if (evento.key === 'Tab' && contenedorRef.current) {
        const enfocables = contenedorRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )
        if (enfocables.length === 0) return
        const primero = enfocables[0]
        const ultimo = enfocables[enfocables.length - 1]
        if (evento.shiftKey && document.activeElement === primero) {
          evento.preventDefault()
          ultimo.focus()
        } else if (!evento.shiftKey && document.activeElement === ultimo) {
          evento.preventDefault()
          primero.focus()
        }
      }
    }

    window.addEventListener('keydown', manejarTeclado)
    return () => window.removeEventListener('keydown', manejarTeclado)
  }, [eliminando, navigate])

  async function confirmarEliminacion() {
    if (eliminando) return
    setEliminando(true)
    setError(null)
    try {
      await eliminarCuenta()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos eliminar tu cuenta. Inténtalo de nuevo.')
      setEliminando(false)
    }
  }

  return (
    <section aria-labelledby="titulo-eliminar-cuenta" className="flex w-full flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <h1
            id="titulo-eliminar-cuenta"
            tabIndex={-1}
            className="text-3xl font-bold tracking-tight text-texto outline-none"
          >
            {TITULO}
          </h1>
          <p className="text-texto-suave">Esta operación elimina permanentemente tu perfil y salas creadas.</p>
        </div>

        <Boton to="/perfil" variante="secundario" ancho="auto">
          Volver a Mi perfil
        </Boton>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div
          ref={contenedorRef}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="subtitulo-confirmar-eliminacion"
          aria-describedby="descripcion-eliminar-cuenta"
          className="flex flex-col gap-5 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7"
        >
          <h2 id="subtitulo-confirmar-eliminacion" className="text-xl font-bold text-texto">
            ¿Quieres eliminar tu cuenta?
          </h2>

          <div className="rounded-lg border border-error/40 bg-error-tenue px-4 py-3 text-sm text-error">
            Eliminar tu cuenta es definitivo.
          </div>

          

          {error && <Alerta tipo="error">{error}</Alerta>}

          <div className="mt-1 flex flex-col gap-3 sm:flex-row">
            <Boton to="/perfil" variante="secundario">
              Conservar mi cuenta
            </Boton>

            <Boton
              variante="peligro"
              cargando={eliminando}
              onClick={() => {
                void confirmarEliminacion()
              }}
            >
              {eliminando ? 'Eliminando cuenta…' : 'Eliminar cuenta'}
            </Boton>
          </div>
        </div>

        <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
          <h2 className="text-xl font-bold text-texto">¿Qué ocurre al confirmar?</h2>
          <ul className="text-base leading-relaxed text-texto-suave">
            <li>• Se cierran todas tus sesiones activas inmediatamente.</li>
            <li>• Las salas donde eres anfitrión dejan de estar disponibles.</li>
            <li>• Tus mensajes enviados en otros grupos permanecen anonimizados.</li>
          </ul>
        </aside>
      </div>
    </section>
  )
}

export default EliminarCuenta