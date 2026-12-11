import { useId } from 'react'
import AvatarIniciales from './AvatarIniciales'
import MedioWebRTC from './MedioWebRTC'
import type { ParticipanteVista } from '../utils/participantesSala'

type TipoIcono = 'microfono' | 'camara' | 'pantalla'

/** Icono decorativo de un medio; tachado si está apagado. El estado siempre va también en texto. */
function IconoMedio({ tipo, tachado = false }: { tipo: TipoIcono; tachado?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4 shrink-0"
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
      <span className="min-w-0 break-words">{texto}</span>
    </li>
  )
}

interface Props {
  participante: ParticipanteVista
}

/**
 * Recuadro de un participante (US-09 · FE-04), según el prototipo T3:
 * - Con cámara encendida: miniatura de video 16:9 recortada sin deformar (object-cover).
 *   Pantalla compartida: imagen completa (object-contain). Sin video: avatar o iniciales.
 * - Nombre e indicadores de micrófono y cámara en texto, con icono tachado decorativo.
 * - El recuadro propio dice «Tú», tiene fondo violeta y borde verde si el micrófono está activo.
 *   Su video va silenciado (y en espejo la cámara). Nunca se reproduce audio propio.
 */
function TarjetaParticipante({ participante: p }: Props) {
  const idNombre = useId()
  const { audio, video, screen } = p.media
  const nombreVisible = p.propio ? `Tú · ${p.nombre}` : p.nombre
  const etiquetaCamara = p.propio ? 'Tu cámara' : `Cámara de ${p.nombre}`
  const etiquetaPantalla = p.propio ? 'Tu pantalla compartida' : `Pantalla de ${p.nombre}`

  const fondo = p.propio ? 'bg-nav-activo' : 'bg-superficie'
  const borde = p.propio && audio ? 'border-exito' : p.propio ? 'border-acento/40' : 'border-borde'

  return (
    <article
      aria-labelledby={idNombre}
      className={`flex h-full min-h-44 min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center sm:min-h-52 sm:p-5 ${fondo} ${borde}`}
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
        <div className="w-full min-w-0 overflow-hidden rounded-xl">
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

      <p id={idNombre} title={nombreVisible} className="mt-1 max-w-full truncate font-semibold text-texto">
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
        destacado={p.propio && video} />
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
