import { useEffect, useRef } from 'react'

interface Props {
  flujo: MediaStream | null
  tipo: 'audio' | 'video'
  /** Nombre accesible del video (p. ej. «Cámara de Ana»). */
  etiqueta: string
  /** El video local siempre va silenciado para no oírse a uno mismo. */
  silenciado?: boolean
  /** Voltea la vista previa de la propia cámara, como un espejo. */
  espejo?: boolean
  /**
   * cover recorta sin deformar (cámara en el recuadro); contain muestra la imagen completa
   * con bandas (pantalla compartida). Por defecto contain, como en TS-03.
   */
  ajuste?: 'contain' | 'cover'
  pantallaCompleta?: boolean
}

/**
 * Muestra un MediaStream en un <video> o <audio>. Asigna srcObject al cambiar el flujo y lo vacía
 * al desmontarse (TS-03 · FE-02), para no retener pistas ya cerradas.
 */
function MedioWebRTC({ flujo, tipo, etiqueta, silenciado = false, espejo = false, ajuste = 'contain', pantallaCompleta = false }: Props) {
  const ref = useRef<HTMLMediaElement | null>(null)

  useEffect(() => {
    const elemento = ref.current
    if (!elemento) return
    elemento.srcObject = flujo
    if (flujo) {
      // Algunos navegadores bloquean la reproducción automática; se reintenta con el próximo flujo.
      elemento.play().catch(() => {})
    }
    return () => {
      elemento.srcObject = null
    }
  }, [flujo])

  if (tipo === 'audio') {
    return <audio ref={(el) => { ref.current = el }} autoPlay data-medio="audio-remoto" />
  }

  return (
    <video
      ref={(el) => { ref.current = el }}
      autoPlay
      playsInline
      muted={silenciado}
      aria-label={etiqueta}
      data-medio={silenciado ? 'video-local' : 'video-remoto'}
      className={`w-full bg-black ${
        pantallaCompleta ? 'h-full rounded-none' : 'aspect-video rounded-xl'
      } ${ajuste === 'cover' ? 'object-cover' : 'object-contain'} ${
        espejo ? '-scale-x-100' : ''
      }`}
    />
  )
}

export default MedioWebRTC
