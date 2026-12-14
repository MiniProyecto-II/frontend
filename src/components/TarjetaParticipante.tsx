import { useId } from 'react'
import AvatarIniciales from './AvatarIniciales'
import MedioWebRTC from './MedioWebRTC'
import type { ParticipanteVista } from '../utils/participantesSala'

type TipoIcono = 'microfono' | 'camara' | 'pantalla'

/** Icono decorativo de un medio; tachado si está apagado. El estado siempre va también en texto. */
function IconoMedio({ tipo, tachado = false, clase = 'size-4' }: { tipo: TipoIcono; tachado?: boolean; clase?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${clase} shrink-0`}
    >
      {tipo === 'microfono' && (
        <>
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <path d="M12 19v3" />
        </>
      )}
      {tipo === 'camara' && (
        <>
          <rect x="2" y="6" width="13" height="12" rx="2" />
          <path d="m15 10 6-3v10l-6-3" />
        </>
      )}
      {tipo === 'pantalla' && (
        <>
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <path d="M8 21h8M12 17v4" />
        </>
      )}
      {tachado && <path d="M3 3l18 18" />}
    </svg>
  )
}

function EstadoMedio({ tipo, activo, texto, destacado = false }: {
  tipo: TipoIcono
  activo: boolean
  texto: string
  destacado?: boolean
}) {
  return (
    <li className={`flex min-w-0 items-center justify-center gap-1.5 ${destacado ? 'text-exito' : 'text-texto-suave'}`}>
      <IconoMedio tipo={tipo} tachado={!activo} />
      <span className="min-w-0 truncate">{texto}</span>
    </li>
  )
}

interface Props {
  participante: ParticipanteVista
  compacto?: boolean
}

function TarjetaParticipante({ participante: p, compacto = false }: Props) {
  const idNombre = useId()
  const { audio, video, screen } = p.media
  const nombreVisible = p.propio ? `Tú · ${p.nombre}` : p.nombre
  const etiquetaCamara = p.propio ? 'Tu cámara' : `Cámara de ${p.nombre}`
  const etiquetaPantalla = p.propio ? 'Tu pantalla compartida' : `Pantalla de ${p.nombre}`

  const fondo = p.propio ? 'bg-nav-activo' : 'bg-superficie'
  const borde = p.propio && audio ? 'border-exito' : p.propio ? 'border-acento/40' : 'border-borde'

  // Modo compacto: usado como tira inferior cuando alguien comparte pantalla en escritorio
  if (compacto) {
    return (
      <article
        aria-labelledby={idNombre}
        className={`relative flex h-24 min-w-0 items-center gap-3 overflow-hidden rounded-xl border px-3 py-2 transition-colors ${fondo} ${borde}`}
      >
        {p.camara ? (
          <div className="h-full aspect-video shrink-0 overflow-hidden rounded-lg bg-black">
            <MedioWebRTC
              key="camara-compacta"
              tipo="video"
              flujo={p.camara}
              etiqueta={etiquetaCamara}
              silenciado={p.propio}
              espejo={p.propio}
              ajuste="cover"
            />
          </div>
        ) : (
          <AvatarIniciales iniciales={p.iniciales} avatar={p.avatar} tamano="md" />
        )}

        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 text-left">
          <p id={idNombre} title={nombreVisible} className="truncate text-xs font-semibold text-texto">
            {nombreVisible}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-texto-suave">
            <span className={`inline-flex items-center gap-1 ${audio ? 'text-exito' : ''}`}>
              <IconoMedio tipo="microfono" tachado={!audio} clase="size-3.5" />
              <span className="sr-only">{audio ? 'Micrófono activo' : 'Micrófono silenciado'}</span>
            </span>
            <span className={`inline-flex items-center gap-1 ${video ? 'text-exito' : ''}`}>
              <IconoMedio tipo="camara" tachado={!video} clase="size-3.5" />
              <span className="sr-only">{video ? 'Cámara encendida' : 'Cámara apagada'}</span>
            </span>
            {screen && (
              <span className="inline-flex items-center gap-1 text-acento" title="Compartiendo pantalla">
                <IconoMedio tipo="pantalla" clase="size-3.5" />
              </span>
            )}
          </div>
          {p.conexion === 'conectando' && (
            <p className="truncate text-[11px] text-aviso">Conectando…</p>
          )}
        </div>

        {p.audios.map(({ clave, flujo }) => (
          <MedioWebRTC key={clave} tipo="audio" flujo={flujo} etiqueta={`Audio de ${p.nombre}`} />
        ))}
      </article>
    )
  }

  // Modo normal: cuadrícula principal de la sala
  return (
    <article
      aria-labelledby={idNombre}
      className={`flex h-full min-h-28 min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-center transition-colors sm:min-h-40 sm:gap-2 sm:p-4 ${fondo} ${borde}`}
    >
      {p.pantalla ? (
        <div className="w-full min-w-0">
          <MedioWebRTC
            key="pantalla"
            tipo="video"
            flujo={p.pantalla}
            etiqueta={etiquetaPantalla}
            silenciado={p.propio}
            ajuste="contain"
          />
        </div>
      ) : p.camara ? (
        <div className="aspect-video w-full max-h-48 min-w-0 overflow-hidden rounded-xl bg-black">
          <MedioWebRTC
            key="camara"
            tipo="video"
            flujo={p.camara}
            etiqueta={etiquetaCamara}
            silenciado={p.propio}
            espejo={p.propio}
            ajuste="cover"
          />
        </div>
      ) : (
        <AvatarIniciales iniciales={p.iniciales} avatar={p.avatar} tamano="xl" />
      )}

      <p id={idNombre} title={nombreVisible} className="mt-1 max-w-full truncate text-sm font-semibold text-texto sm:text-base">
        {nombreVisible}
      </p>

      <ul className="flex w-full min-w-0 flex-col gap-1 text-xs">
        <EstadoMedio
          tipo="microfono"
          activo={audio}
          texto={audio ? 'Micrófono activo' : 'Micrófono silenciado'}
          destacado={p.propio && audio}
        />
        <EstadoMedio
          tipo="camara"
          activo={video}
          texto={video ? 'Cámara encendida' : 'Cámara apagada'}
          destacado={p.propio && video}
        />
        {screen && <EstadoMedio tipo="pantalla" activo texto="Compartiendo pantalla" />}
      </ul>

      {p.conexion === 'conectando' && <p className="text-xs text-aviso">Conectando a la videollamada…</p>}

      {p.audios.map(({ clave, flujo }) => (
        <MedioWebRTC key={clave} tipo="audio" flujo={flujo} etiqueta={`Audio de ${p.nombre}`} />
      ))}
    </article>
  )
}

export default TarjetaParticipante