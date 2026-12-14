import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Alerta from '../components/Alerta'
import AvatarIniciales from '../components/AvatarIniciales'
import Boton from '../components/Boton'
import EstadoCargando from '../components/EstadoCargando'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import type { SalaEstudio } from '../services/contrato'
import { listarMisSalas } from '../services/salasService'
import { observarPresenciaSalas, type UsuarioPresente } from '../services/chatServices'

function ContenidoMisSalas() {
  const { perfil } = useAuth()

  const [salas, setSalas] = useState<SalaEstudio[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [idCopiado, setIdCopiado] = useState<string | null>(null)
  const [anuncioLector, setAnuncioLector] = useState('')

  const [conectadosPorSala, setConectadosPorSala] = useState<Record<string, UsuarioPresente[]>>({})

  useEffect(() => {
    const ids = salas.map((s) => s.id)
    if (ids.length === 0) {
      setConectadosPorSala({})
      return
    }
    return observarPresenciaSalas(ids, (mapa) => {
      setConectadosPorSala(mapa)
    })
  }, [salas])
  
  const sinSalas = !cargando && !error && salas.length === 0
  const tituloActual = error
    ? 'No pudimos cargar las salas'
    : sinSalas
      ? 'Aquí empieza tu próximo grupo'
      : 'Mis salas'

  useTituloPagina(tituloActual)

  const cargarSalas = useCallback(
    async (signal?: AbortSignal) => {
      if (!perfil) return
      setCargando(true)
      setError(null)
      try {
        const lista = await listarMisSalas(perfil.uid, signal)
        if (!signal?.aborted) setSalas(lista)
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'No pudimos cargar tus salas.')
        }
      } finally {
        if (!signal?.aborted) setCargando(false)
      }
    },
    [perfil],
  )

  useEffect(() => {
    const controller = new AbortController()
    void cargarSalas(controller.signal)
    return () => controller.abort()
  }, [cargarSalas])

  async function copiarIdSala(sala: SalaEstudio) {
    try {
      await navigator.clipboard.writeText(sala.id)
      setIdCopiado(sala.id)
      setAnuncioLector(`ID ${sala.id} de la sala ${sala.nombre} copiado al portapapeles.`)
      setTimeout(() => {
        setIdCopiado((actual) => (actual === sala.id ? null : actual))
      }, 2500)
    } catch {
      setAnuncioLector('No se pudo copiar el ID automáticamente.')
    }
  }

  if (cargando) {
    return (
      <section aria-labelledby="titulo-mis-salas" className="flex w-full flex-col gap-6">
        <header className="flex flex-col gap-1.5 border-b border-borde pb-5">
          <h1 id="titulo-mis-salas" tabIndex={-1} className="text-3xl font-bold tracking-tight text-texto outline-none">
            Mis salas
          </h1>
          <p className="text-base text-texto-suave">Cargando tus espacios de estudio…</p>
        </header>
        <EstadoCargando />
      </section>
    )
  }

  // Estado de error
  if (error) {
    return (
      <section aria-labelledby="titulo-error-salas" className="flex w-full flex-col gap-6">
        <header className="flex flex-col gap-1.5 border-b border-borde pb-5">
          <h1 id="titulo-error-salas" tabIndex={-1} className="text-3xl font-bold tracking-tight text-texto outline-none">
            No pudimos cargar las salas
          </h1>
          <p className="text-base text-texto-suave">Ocurrió un problema al consultar tus grupos de estudio.</p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div
            role="alert"
            className="flex flex-col justify-between gap-5 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7"
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-6 shrink-0 text-texto-suave"
                >
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                  <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                </svg>
                <h2 className="text-xl font-bold text-texto">No pudimos cargar las salas</h2>
              </div>

              <p className="text-base text-texto-suave">Comprueba tu conexión a internet y vuelve a intentarlo.</p>
            </div>

            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <Boton
                variante="primario"
                ancho="auto"
                onClick={() => {
                  void cargarSalas()
                }}
              >
                Reintentar
              </Boton>
              <Boton
                variante="secundario"
                ancho="auto"
                onClick={() => {
                  setError(null)
                }}
              >
                Volver a Mis salas
              </Boton>
            </div>
          </div>

          <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
            <h2 className="text-xl font-bold text-texto">¿Tienes un código de invitación?</h2>
            <p className="text-base leading-relaxed text-texto-suave">
              También puedes unirte directamente a una sala activa usando el ID que te comparta el anfitrión.
            </p>
            <div className="pt-1">
              <Boton to="/salas/unirse" variante="secundario" ancho="auto">
                Unirse con ID
              </Boton>
            </div>
          </aside>
        </div>
      </section>
    )
  }

  // Estado vacío: botones SOLO dentro de la tarjeta principal (sin duplicarlos arriba)
  if (salas.length === 0) {
    return (
      <section aria-labelledby="titulo-sin-salas" className="flex w-full flex-col gap-6">
        <header className="flex flex-col gap-1.5 border-b border-borde pb-5">
          <h1 id="titulo-sin-salas" tabIndex={-1} className="text-3xl font-bold tracking-tight text-texto outline-none">
            Aquí empieza tu próximo grupo
          </h1>
          <p className="text-base text-texto-suave">Crea una sala propia o únete usando el código de tus compañeros.</p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div
            aria-live="polite"
            className="flex flex-col justify-between gap-6 rounded-2xl border border-borde bg-superficie p-6 sm:p-8 lg:col-span-7"
          >
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-acento/15 text-acento">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="size-6"
                  >
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
                <h2 className="text-2xl font-bold text-texto">Todavía no tienes salas activas</h2>
              </div>

              <p className="text-base leading-relaxed text-texto-suave">
                Aún no perteneces a ningún grupo de estudio. Crea tu primera sala ahora para compartir pantalla, hablar por voz y chatear en tiempo real con tu equipo.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Boton to="/salas/crear" variante="primario" ancho="auto">
                Crear mi primera sala
              </Boton>
              <Boton to="/salas/unirse" variante="secundario" ancho="auto">
                Unirse con un ID
              </Boton>
            </div>
          </div>

          <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-borde bg-superficie/70 p-6 sm:p-8 lg:col-span-5">
            <h2 className="text-xl font-bold text-texto">Pasos rápidos</h2>
            <ul className="flex flex-col gap-3.5 text-base leading-relaxed text-texto-suave">
              <li className="flex items-start gap-3">
                <span className="mt-2 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
                <span><strong className="text-texto">1. Crea una sala:</strong> ponle el nombre de tu materia o proyecto.</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-2 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
                <span><strong className="text-texto">2. Comparte el ID:</strong> envíalo a tus compañeros para conectarse al instante.</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-2 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
                <span><strong className="text-texto">3. Estudien juntos:</strong> usa voz, cámara, pantalla compartida y chat.</span>
              </li>
            </ul>
          </aside>
        </div>
      </section>
    )
  }

  // Estado con salas: acciones principales arriba; tarjeta auxiliar solo informativa (sin botones repetidos)
  return (
    <section aria-labelledby="titulo-mis-salas" className="flex w-full flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-borde pb-5 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <h1 id="titulo-mis-salas" tabIndex={-1} className="text-3xl font-bold tracking-tight text-texto outline-none">
            Mis salas
          </h1>
          <p className="text-base text-texto-suave">Un lugar para cada grupo. Retoma una sala o crea algo nuevo.</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Boton to="/salas/crear" variante="primario" ancho="auto">
            + Crear sala
          </Boton>
          <Boton to="/salas/unirse" variante="secundario" ancho="auto">
            Unirse con un ID
          </Boton>
        </div>
      </header>

      <p role="status" aria-live="polite" className="sr-only">
        {anuncioLector}
      </p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {salas.map((sala) => {
          const copiado = idCopiado === sala.id
          const conectados = (conectadosPorSala[sala.id] ?? []).filter((u) => u.uid !== perfil?.uid)
          const totalConectados = conectados.length
          const hayConectados = totalConectados > 0

          return (
            <article
              key={sala.id}
              aria-label={`Sala ${sala.nombre}`}
              className="flex flex-col justify-between gap-5 rounded-2xl border border-borde bg-superficie p-6 sm:p-7 transition-colors hover:border-acento/40"
            >
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <h2 className="truncate text-2xl font-bold text-texto">
                      <span className="text-texto-suave"># </span>
                      {sala.nombre}
                    </h2>
                    <p className="text-sm text-texto-suave">
                      ID: <span className="font-mono font-semibold text-texto">{sala.id}</span>
                    </p>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                      sala.esAnfitrion
                        ? 'bg-acento/20 text-acento'
                        : 'bg-secundario text-texto-suave'
                    }`}
                  >
                    {sala.esAnfitrion ? 'Anfitrión' : 'Participante'}
                  </span>
                </div>

                {hayConectados && (
                  <div className="flex flex-wrap items-center gap-2">
                    {conectados.map((p, idx) => (
                      <AvatarIniciales
                        key={p.uid || `${p.username}-${idx}`}
                        iniciales={p.iniciales || (p.username || 'US').slice(0, 2).toUpperCase()}
                        avatar={p.avatar}
                      />
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`size-2.5 shrink-0 rounded-full ${
                      hayConectados ? 'bg-exito animate-pulse' : 'bg-texto-suave/40'
                    }`}
                  />
                  <p className={`text-sm font-medium ${hayConectados ? 'text-exito' : 'text-texto-suave'}`}>
                    {!hayConectados
                      ? 'Nadie conectado en este momento'
                      : totalConectados === 1
                        ? '1 compañero conectado ahora'
                        : `${totalConectados} compañeros conectados ahora`}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 border-t border-borde/70 pt-4">
                <Boton to={`/salas/${encodeURIComponent(sala.id)}`} variante="primario">
                  Entrar a la sala
                </Boton>

                <div className={`grid gap-2 ${sala.esAnfitrion ? 'grid-cols-3' : 'grid-cols-1'}`}>
                  <button
                    type="button"
                    onClick={() => {
                      void copiarIdSala(sala)
                    }}
                    aria-label={`Copiar ID de la sala ${sala.nombre}`}
                    className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-borde bg-secundario/70 px-3 py-2 text-sm font-semibold text-texto transition-colors hover:bg-secundario"
                  >
                    {copiado ? 'ID copiado ✓' : 'Copiar ID'}
                  </button>

                  {sala.esAnfitrion && (
                    <>
                      <Boton to={`/salas/${encodeURIComponent(sala.id)}/editar`} variante="secundario">
                        Editar
                      </Boton>
                      <Boton to={`/salas/${encodeURIComponent(sala.id)}/eliminar`} variante="peligro">
                        Eliminar
                      </Boton>
                    </>
                  )}
                </div>
              </div>
            </article>
          )
        })}
        
        {/* Cuando solo hay 1 sala: tarjeta informativa limpia sin repetir botones */}
        {salas.length === 1 && (
          <aside className="flex flex-col justify-center gap-4 rounded-2xl border border-dashed border-borde bg-superficie/60 p-6 sm:p-7">
            <h2 className="text-xl font-bold text-texto">Consejos para tus sesiones</h2>
            <ul className="flex flex-col gap-3 text-base leading-relaxed text-texto-suave">
              <li className="flex items-start gap-3">
                <span className="mt-2 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
                <span>Usa el botón <strong className="text-texto">Copiar ID</strong> de tu sala para invitar rápidamente a tus compañeros.</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-2 size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
                <span>Puedes crear salas separadas por materia usando los botones superiores cuando lo necesites.</span>
              </li>
            </ul>
          </aside>
        )}
      </div>

      <p className="text-sm text-texto-suave">Solo tú puedes editar o eliminar las salas que creas.</p>
    </section>
  )
}

export default function MisSalas() {
  const { state } = useLocation()
  const aviso = typeof state?.aviso === 'string' ? state.aviso : null
  return (
    <>
      {aviso && <div className="mb-6"><Alerta tipo="aviso">{aviso}</Alerta></div>}
      <ContenidoMisSalas />
    </>
  )
}