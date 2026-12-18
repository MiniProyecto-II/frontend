import { useEffect, useRef, useState } from 'react'
import TarjetaParticipante from './TarjetaParticipante'
import MedioWebRTC from './MedioWebRTC'
import AvatarIniciales from './AvatarIniciales'
import type { ParticipanteVista } from '../utils/participantesSala'

interface Props {
  participantes: ParticipanteVista[]
  /** ID de la sala, para la tarjeta «Esperando a tu grupo» cuando estás solo. */
  idSala: string
  /** Indica si el ID acaba de ser copiado al portapapeles. */
  idCopiado?: boolean
  /** Función para copiar el ID de la sala. */
  onCopiarId?: () => void
  /** Abre la pestaña de Participantes al pulsar la tarjeta «+N más». */
  onVerTodosParticipantes?: () => void
}

function CuadriculaParticipantes({ participantes, idSala, idCopiado = false,
  onCopiarId, onVerTodosParticipantes }: Props) {
  const solo = participantes.length <= 1
  const contenedorPantallaRef = useRef<HTMLDivElement | null>(null)
  const [enPantallaCompleta, setEnPantallaCompleta] = useState(false)

  // Detecta quién está compartiendo pantalla actualmente
  const presentador = participantes.find((p) => p.media.screen) ?? participantes.find((p) => Boolean(p.pantalla))
  const esEspectador = Boolean(presentador && !presentador.propio)

  // Prioriza mostrarte a ti y al presentador antes de agrupar el resto en "+N más"
  const ordenados = [...participantes].sort((a, b) => {
    if (a.propio) return -1
    if (b.propio) return 1
    if (presentador?.uid === a.uid) return -1
    if (presentador?.uid === b.uid) return 1
    return 0
  })

  // Máximo de espacios en el mosaico: 4 con presentación (1 fila), 6 sin presentación (2 filas)
  const limiteEspacios = presentador ? 4 : 6
  const hayExcedente = ordenados.length > limiteEspacios
  const visibles = hayExcedente ? ordenados.slice(0, limiteEspacios - 1) : ordenados
  const ocultos = hayExcedente ? ordenados.slice(limiteEspacios - 1) : []
  
  useEffect(() => {
    const alCambiarPantallaCompleta = () => {
      setEnPantallaCompleta(document.fullscreenElement === contenedorPantallaRef.current)
    }
    document.addEventListener('fullscreenchange', alCambiarPantallaCompleta)
    return () => document.removeEventListener('fullscreenchange', alCambiarPantallaCompleta)
  }, [])

  useEffect(() => {
    if (!presentador && document.fullscreenElement === contenedorPantallaRef.current) {
      void document.exitFullscreen().catch(() => {})
    }
  }, [presentador])

  async function alternarPantallaCompleta() {
    if (!esEspectador) return
    const contenedor = contenedorPantallaRef.current
    if (!contenedor) return
    try {
      if (document.fullscreenElement === contenedor) {
        await document.exitFullscreen()
      } else {
        await contenedor.requestFullscreen()
      }
    } catch {
      // Algunos navegadores móviles bloquean requestFullscreen en elementos div
    }
  }

  const textoPresentador = presentador
    ? presentador.propio
      ? 'Estás presentando'
      : `${presentador.nombre} está presentando`
    : ''

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Anuncio accesible para lectores de pantalla (WCAG 2.2 · S5-C10) */}
      <p role="status" aria-live="polite" className="sr-only">
        {textoPresentador ? `${textoPresentador} su pantalla.` : ''}
      </p>

      {/* Escenario Principal: Modo Presentación (US-14) */}
      {presentador && (
        <section
          ref={contenedorPantallaRef}
          aria-label={textoPresentador}
          onDoubleClick={() => {
            if (esEspectador) void alternarPantallaCompleta()
          }}
          className={`group relative flex flex-col overflow-hidden rounded-2xl border border-acento/50 bg-black shadow-lg ${
            enPantallaCompleta ? 'h-screen w-screen rounded-none border-0' : 'min-h-0 w-full flex-1 basis-0'
          }`}
        >
          {/* Contenedor del video compartido a pantalla completa del bloque */}
          <div className="relative min-h-0 w-full flex-1 basis-0 overflow-hidden bg-black">
            {presentador.pantalla ? (
              <div className="absolute inset-0 flex items-center justify-center">
                <MedioWebRTC
                  key={`presentacion-${presentador.uid}`}
                  tipo="video"
                  flujo={presentador.pantalla}
                  etiqueta={presentador.propio ? 'Tu pantalla compartida' : `Pantalla compartida de ${presentador.nombre}`}
                  silenciado={presentador.propio}
                  ajuste="contain"
                />
              </div>
            ) : (
              <div className="flex h-full items-center justify-center px-4">
                <p className="text-center text-sm text-zinc-300">
                  Conectando transmisión de pantalla de {presentador.nombre}…
                </p>
              </div>
            )}

            {/* Etiqueta flotante superior izquierda (solo para espectadores; no ocupa altura) */}
            {esEspectador && (
              <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full border border-white/15 bg-zinc-950/75 px-3 py-1.5 text-white shadow-md backdrop-blur-md">
                <span className="inline-block size-2 shrink-0 animate-pulse rounded-full bg-acento" aria-hidden="true" />
                <span className="truncate text-xs font-medium sm:text-sm">{textoPresentador}</span>
              </div>
            )}

            {/* Botón flotante de pantalla completa inferior derecha (solo para espectadores) */}
            {esEspectador && (
              <button
                type="button"
                onClick={() => void alternarPantallaCompleta()}
                aria-pressed={enPantallaCompleta}
                aria-label={enPantallaCompleta ? 'Salir de pantalla completa' : 'Ver pantalla compartida en pantalla completa'}
                title={enPantallaCompleta ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa (o doble clic)'}
                className="absolute right-3 bottom-3 z-10 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-zinc-950/75 px-3 py-1.5 text-xs font-semibold text-white opacity-90 shadow-md backdrop-blur-md transition-all hover:bg-zinc-900 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:opacity-75 sm:group-hover:opacity-100"
              >
                {enPantallaCompleta ? (
                  <>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                      <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                    </svg>
                    <span>Salir</span>
                  </>
                ) : (
                  <>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                    </svg>
                    <span className="hidden sm:inline">Pantalla completa</span>
                  </>
                )}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Cuadrícula de cámaras / avatares con tope estilo Meet */}
      <ul
        aria-label={participantes.length === 1 ? '1 participante' : `${participantes.length} participantes`}
        className={`grid min-h-0 min-w-0 gap-2.5 sm:gap-3 ${
          presentador
            ? 'shrink-0 grid-cols-2 sm:grid-cols-4'
            : participantes.length >= 5
              ? 'my-auto max-h-full grid-cols-2 overflow-y-auto sm:grid-cols-3'
              : 'my-auto max-h-full grid-cols-1 overflow-y-auto sm:grid-cols-2'
        }`}
      >
        {visibles.map((participante) => (
          <li key={participante.uid} className="min-h-0 min-w-0">
            <TarjetaParticipante
              compacto={Boolean(presentador)}
              participante={presentador?.uid === participante.uid ? { ...participante, pantalla: null } : participante}
            />
          </li>
        ))}

        {hayExcedente && (
          <li className="min-h-0 min-w-0">
            <button
              type="button"
              onClick={onVerTodosParticipantes}
              aria-label={`Ver los ${ocultos.length} participantes restantes en el panel lateral`}
              className={`flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-borde bg-superficie/90 text-center transition-colors hover:border-acento/50 hover:bg-secundario focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${
                presentador ? 'min-h-24 p-2.5' : 'min-h-28 p-3 sm:min-h-40 sm:p-4'
              }`}
            >
              <div className="flex -space-x-2">
                {ocultos.slice(0, 3).map((p) => (
                  <div key={p.uid} className="rounded-full ring-2 ring-superficie">
                    <AvatarIniciales iniciales={p.iniciales} avatar={p.avatar} />
                  </div>
                ))}
              </div>
              <span className="text-xs font-bold text-texto sm:text-sm">
                +{ocultos.length} más
              </span>
              {!presentador && (
                <span className="text-xs text-texto-suave">Ver todos los participantes</span>
              )}
            </button>
          </li>
        )}

        {solo && !presentador && (
          <li className="min-h-0 min-w-0">
            <div className="flex h-full min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-borde bg-superficie p-4 text-center">
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-texto">Esperando a tu grupo</p>
                <p className="max-w-xs text-xs leading-relaxed text-texto-suave">
                  Comparte este ID para que tus compañeros se unan:
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-borde bg-barra px-3 py-2">
                <span className="font-mono text-xs font-semibold break-all text-texto select-all sm:text-sm">
                  {idSala}
                </span>
                {onCopiarId && (
                  <button
                    type="button"
                    onClick={onCopiarId}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${
                      idCopiado
                        ? 'bg-exito/20 text-exito'
                        : 'bg-primario text-white hover:bg-primario-hover'
                    }`}
                  >
                    {idCopiado ? (
                      <>
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                        <span>¡ID copiado!</span>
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
                )}
              </div>
            </div>
          </li>
        )}
      </ul>
    </div>
  )
}

export default CuadriculaParticipantes