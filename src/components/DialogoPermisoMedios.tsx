import { useEffect, useId, useRef } from 'react'
import Boton from './Boton'
import type { EstadoPermiso } from '../hooks/useMediosLocales'

export type MedioPermiso = 'audio' | 'camara'

export type DialogoMedios =
  | { tipo: 'previo'; medio: MedioPermiso }
  | { tipo: 'error'; medio: MedioPermiso; permiso: EstadoPermiso }

interface Props {
  /** Diálogo a mostrar; null lo cierra. */
  dialogo: DialogoMedios | null
  /** «Permitir» del diálogo previo: pide el medio al navegador. */
  onPermitir: () => void
  /** «No permitir», «Cancelar», «Volver a la sala» o Esc. */
  onCerrar: () => void
  /** «Reintentar» del diálogo de error. */
  onReintentar: () => void
}

const TEXTOS: Record<MedioPermiso, {
  el: string
  /** Pronombre: «habilitarlo» / «habilitarla». */
  lo: string
  titulo: string
  explicacion: string
  ninguno: string
}> = {
  audio: {
    el: 'el micrófono',
    lo: 'lo',
    titulo: 'Permitir micrófono',
    explicacion: 'Autoriza el micrófono para hablar con tu grupo. Puedes rechazar el permiso y continuar en la sala.',
    ninguno: 'ningún micrófono',
  },
  camara: {
    el: 'la cámara',
    lo: 'la',
    titulo: 'Permitir cámara',
    explicacion: 'Autoriza la cámara para mostrar tu video con tu grupo. Puedes rechazar el permiso y continuar en la sala.',
    ninguno: 'ninguna cámara',
  },
}

/** Mensaje y pasos de cada error (textos del prototipo T3 más el detalle del caso). */
function textoError(medio: MedioPermiso, permiso: EstadoPermiso): { mensaje: string; pasos?: string } {
  const { el, lo, ninguno } = TEXTOS[medio]
  switch (permiso) {
    case 'denegado':
      return {
        mensaje: `No se concedió el permiso para usar ${el}. Puedes volver a la sala y continuar con el chat.`,
        pasos: `Para habilitar${lo}, abre los permisos del sitio (el candado o el icono junto a la dirección de la página), permite ${el} y pulsa «Reintentar».`,
      }
    case 'no-disponible':
      return {
        mensaje: `Ocurrió un error al conectar ${el}: no encontramos ${ninguno} en este dispositivo.`,
        pasos: `Comprueba que esté ${medio === 'audio' ? 'conectado' : 'conectada'} y vuelve a intentarlo desde la sala.`,
      }
    case 'en-uso':
      return {
        mensaje: `Ocurrió un error al conectar ${el}: puede estar en uso por otra aplicación.`,
        pasos: `Cierra la otra aplicación o pestaña que ${lo} esté usando y vuelve a intentarlo.`,
      }
    case 'no-soportado':
      return {
        mensaje: `Este navegador no permite usar ${el}. Puedes seguir usando el chat.`,
        pasos: 'Abre la sala con https en un navegador actualizado (Chrome, Edge, Firefox o Safari).',
      }
    default:
      return {
        mensaje: `Ocurrió un error al conectar ${el}. Comprueba el dispositivo y vuelve a intentarlo desde la sala.`,
      }
  }
}

/**
 * Diálogos de permisos de micrófono y cámara (US-12 · FE-06), según el prototipo T3:
 * - Previo: «Permitir micrófono/cámara» antes de que el navegador pregunte.
 * - Error: «No se ha podido conectar…» con el motivo, cómo resolverlo, «Volver a la sala» y,
 *   salvo si el navegador no es compatible, «Reintentar».
 *
 * Usa <dialog> nativo con showModal(): el foco queda dentro, Esc cierra y el resto de la página
 * queda inerte (sin librerías). El foco inicial va a la acción principal y, al cerrarse, vuelve
 * al elemento que lo tenía al abrir (el botón de micrófono o cámara). El de error es un
 * alertdialog, para que el lector de pantalla lo anuncie. Nunca bloquea el chat ni saca de la sala.
 */
function DialogoPermisoMedios({ dialogo, onPermitir, onCerrar, onReintentar }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const origenRef = useRef<HTMLElement | null>(null)
  const idTitulo = useId()
  const idDescripcion = useId()

  useEffect(() => {
    const elemento = ref.current
    if (!elemento) return
    if (dialogo && !elemento.open) {
      origenRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      elemento.showModal()
      // React no escribe el atributo autofocus en el DOM: se enfoca a mano la acción principal.
      elemento.querySelector<HTMLElement>('[data-foco-inicial]')?.focus()
    } else if (!dialogo && elemento.open) {
      elemento.close()
    }
  }, [dialogo])

  // Si el componente se desmonta abierto (p. ej. al salir de la sala), se cierra sin devolver foco.
  useEffect(() => {
    const elemento = ref.current
    return () => {
      origenRef.current = null
      if (elemento?.open) elemento.close()
    }
  }, [])

  const alCerrarse = () => {
    const origen = origenRef.current
    origenRef.current = null
    if (origen?.isConnected) origen.focus()
  }

  const texto = dialogo ? TEXTOS[dialogo.medio] : null
  const error = dialogo?.tipo === 'error' ? textoError(dialogo.medio, dialogo.permiso) : null

  return (
    <dialog
      ref={ref}
      role={dialogo?.tipo === 'error' ? 'alertdialog' : undefined}
      aria-labelledby={idTitulo}
      aria-describedby={idDescripcion}
      onCancel={(evento) => {
        // Esc: el estado de React decide cuándo se cierra.
        evento.preventDefault()
        onCerrar()
      }}
      onClose={alCerrarse}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-borde bg-superficie p-6 text-texto shadow-2xl backdrop:bg-black/70 sm:p-7"
    >
      {dialogo && texto && (
        <div className="flex flex-col gap-4">
          <h2 id={idTitulo} className="text-xl font-bold text-texto">
            {dialogo.tipo === 'previo' ? texto.titulo : `No se ha podido conectar ${texto.el}`}
          </h2>

          {dialogo.tipo === 'previo' ? (
            <p id={idDescripcion} className="text-sm leading-relaxed text-texto-suave">{texto.explicacion}</p>
          ) : (
            <div id={idDescripcion} className="flex flex-col gap-2 text-sm leading-relaxed text-texto-suave">
              <p>{error?.mensaje}</p>
              {error?.pasos && <p>{error.pasos}</p>}
            </div>
          )}

          <div className="mt-1 flex flex-col gap-3">
            {dialogo.tipo === 'previo' ? (
              <>
                <Boton data-foco-inicial onClick={onPermitir}>Permitir</Boton>
                <Boton variante="secundario" onClick={onCerrar}>No permitir</Boton>
                <Boton variante="texto" onClick={onCerrar}>Cancelar</Boton>
              </>
            ) : (
              <>
                <Boton data-foco-inicial onClick={onCerrar}>Volver a la sala</Boton>
                {dialogo.permiso !== 'no-soportado' && (
                  <Boton variante="secundario" onClick={onReintentar}>Reintentar</Boton>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </dialog>
  )
}

export default DialogoPermisoMedios
