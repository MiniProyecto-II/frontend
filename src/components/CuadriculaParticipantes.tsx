import { useEffect, useRef, useState } from 'react'
import TarjetaParticipante from './TarjetaParticipante'
import MedioWebRTC from './MedioWebRTC'
import type { ParticipanteVista } from '../utils/participantesSala'

interface Props {
  participantes: ParticipanteVista[]
  /** ID de la sala, para la tarjeta «Esperando a tu grupo» cuando estás solo. */
  idSala: string
  /** Callback para detener la presentación propia desde la barra superior (S5-C02). */
  onDetenerPantalla?: () => void
}

function CuadriculaParticipantes({ participantes, idSala, onDetenerPantalla }: Props) {
  const solo = participantes.length <= 1
  const contenedorPantallaRef = useRef<HTMLDivElement | null>(null)
  const [enPantallaCompleta, setEnPantallaCompleta] = useState(false)

  // Detecta quién está compartiendo pantalla actualmente
  const presentador = participantes.find((p) => p.media.screen) ?? participantes.find((p) => Boolean(p.pantalla))
  const esEspectador = Boolean(presentador && !presentador.propio)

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
    <div className="flex min-w-0 flex-col gap-4">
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
            enPantallaCompleta ? 'h-screen w-screen rounded-none border-0' : 'w-full'
          }`}
        >
          {/* Barra superior de la presentación */}
          <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-zinc-900/95 px-4 py-2.5 text-white">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-block size-2.5 shrink-0 animate-pulse rounded-full bg-acento" aria-hidden="true" />
              <span className="truncate text-sm font-semibold">{textoPresentador}</span>
            </div>

            {presentador.propio ? (
              onDetenerPantalla && (
                <button
                  type="button"
                  onClick={onDetenerPantalla}
                  aria-label="Detener presentación de pantalla"
                  title="Dejar de compartir pantalla"
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-error/50 bg-error/20 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-error/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span>Detener presentación</span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => void alternarPantallaCompleta()}
                aria-pressed={enPantallaCompleta}
                aria-label={enPantallaCompleta ? 'Salir de pantalla completa' : 'Ver pantalla compartida en pantalla completa'}
                title={enPantallaCompleta ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa (o doble clic)'}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {enPantallaCompleta ? (
                  <>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                      <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                    </svg>
                    <span>Salir de pantalla completa</span>
                  </>
                ) : (
                  <>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                    </svg>
                    <span>Pantalla completa</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Contenedor del video compartido */}
          <div
            className={`relative flex w-full items-center justify-center overflow-hidden bg-black ${
              enPantallaCompleta ? 'min-h-0 flex-1' : 'aspect-video max-h-[65vh]'
            }`}
          >
            {presentador.pantalla ? (
              <MedioWebRTC
                key={`presentacion-${presentador.uid}`}
                tipo="video"
                flujo={presentador.pantalla}
                etiqueta={presentador.propio ? 'Tu pantalla compartida' : `Pantalla compartida de ${presentador.nombre}`}
                silenciado={presentador.propio}
                ajuste="contain"
                pantallaCompleta={enPantallaCompleta}
              />
            ) : (
              <p className="px-4 text-center text-sm text-zinc-300">
                Conectando transmisión de pantalla de {presentador.nombre}…
              </p>
            )}
          </div>
        </section>
      )}

      {/* Cuadrícula de cámaras / avatares de los participantes */}
      <ul
        aria-label={participantes.length === 1 ? '1 participante' : `${participantes.length} participantes`}
        className={`grid min-w-0 gap-3 max-[22rem]:grid-cols-1 sm:gap-4 ${
          presentador || participantes.length >= 5
            ? 'grid-cols-2 sm:grid-cols-3'
            : 'grid-cols-2'
        }`}
      >
        {participantes.map((participante) => (
          <li key={participante.uid} className="min-w-0">
            <TarjetaParticipante
              participante={presentador?.uid === participante.uid ? { ...participante, pantalla: null } : participante}
            />
          </li>
        ))}
        {solo && (
          <li className="min-w-0">
            <div className="flex h-full min-h-44 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-borde bg-superficie p-3 text-center sm:min-h-52 sm:p-5">
              <p className="font-semibold text-texto">Esperando a tu grupo</p>
              <p className="max-w-xs text-xs leading-relaxed text-texto-suave">
                Comparte el ID <span className="font-mono font-semibold break-all text-texto">{idSala}</span> para que tus
                compañeros se unan.
              </p>
            </div>
          </li>
        )}
      </ul>
    </div>
  )
}

export default CuadriculaParticipantes