import TarjetaParticipante from './TarjetaParticipante'
import type { ParticipanteVista } from '../utils/participantesSala'

interface Props {
  participantes: ParticipanteVista[]
  /** ID de la sala, para la tarjeta «Esperando a tu grupo» cuando estás solo. */
  idSala: string
}

/**
 * Cuadrícula dinámica de la sala (US-09 · FE-03), según el prototipo T3:
 * 2 columnas en escritorio y en móvil (390 px). Con 1 persona se acompaña de la tarjeta de
 * invitación; con 3, la cuadrícula deja libre el último hueco. Solo en pantallas muy estrechas
 * (< 22rem) pasa a 1 columna para no provocar scroll horizontal.
 * Los videos mantienen su proporción (aspect-video) y nunca se estiran: ver TarjetaParticipante.
 */
function CuadriculaParticipantes({ participantes, idSala }: Props) {
  const solo = participantes.length <= 1

  return (
    <ul aria-label={participantes.length === 1 ? '1 participante' : `${participantes.length} participantes`}
      className="grid min-w-0 grid-cols-2 gap-3 max-[22rem]:grid-cols-1 sm:gap-4">
      {participantes.map((participante) => (
        <li key={participante.uid} className="min-w-0">
          <TarjetaParticipante participante={participante} />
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
  )
}

export default CuadriculaParticipantes
