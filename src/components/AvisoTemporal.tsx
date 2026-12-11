import { isValidElement, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

/** Tiempo máximo que se ve un aviso de error o advertencia. */
export const DURACION_AVISO_MS = 6000

/** Texto plano de un nodo, para saber si el mensaje cambió y volver a mostrarlo. */
function textoDe(nodo: ReactNode): string {
  if (nodo === null || nodo === undefined || typeof nodo === 'boolean') return ''
  if (typeof nodo === 'string' || typeof nodo === 'number') return String(nodo)
  if (Array.isArray(nodo)) return nodo.map(textoDe).join('')
  if (isValidElement<{ children?: ReactNode }>(nodo)) return textoDe(nodo.props.children)
  return ''
}

interface Props {
  children: ReactNode
  duracionMs?: number
}

/** Solo visual: muestra el contenido y lo quita pasados unos segundos. Si el mensaje cambia, vuelve a aparecer. */
function AvisoTemporal({ children, duracionMs = DURACION_AVISO_MS }: Props) {
  const clave = textoDe(children)
  const [ocultoPara, setOcultoPara] = useState<string | null>(null)

  useEffect(() => {
    const temporizador = window.setTimeout(() => setOcultoPara(clave), duracionMs)
    return () => window.clearTimeout(temporizador)
  }, [clave, duracionMs])

  if (ocultoPara === clave) return null
  return <>{children}</>
}

export default AvisoTemporal
