import { useEffect, useRef, useState } from 'react'

export interface AvisoPresencia {
  id: string
  texto: string
}

interface Props {
  avisos: AvisoPresencia[]
  /** Tiempo que cada aviso queda visible. */
  duracionMs?: number
}

/**
 * Banner «Diego se unió a la sala.» del prototipo (US-09). Es el ÚNICO lugar donde se anuncian
 * entradas y salidas: ni el chat ni el estado de la videollamada las repiten.
 * La región role="status" está siempre en el DOM y visible para el árbol de accesibilidad (vacía
 * no usa display:none; empty:-mt-5 anula el gap del padre) para que el lector
 * de pantalla anuncie lo que se añade; cada aviso desaparece a los pocos segundos.
 * Debe ir fuera de las pestañas Sala/Chat del móvil: un panel oculto con display:none no anuncia.
 */
function AvisosPresencia({ avisos, duracionMs = 6000 }: Props) {
  const [vencidos, setVencidos] = useState<ReadonlySet<string>>(() => new Set(avisos.map((aviso) => aviso.id)))
  const temporizadores = useRef(new Map<string, number>())

  useEffect(() => {
    const activos = temporizadores.current
    for (const { id } of avisos) {
      if (activos.has(id)) continue
      activos.set(id, window.setTimeout(() => {
        setVencidos((anteriores) => new Set(anteriores).add(id))
      }, duracionMs))
    }
  }, [avisos, duracionMs])

  useEffect(() => {
    const activos = temporizadores.current
    return () => {
      for (const temporizador of activos.values()) window.clearTimeout(temporizador)
      activos.clear()
    }
  }, [])

  const visibles = avisos.filter((aviso) => !vencidos.has(aviso.id))

  return (
    <div role="status" aria-live="polite" aria-atomic="false" aria-relevant="additions" className="flex flex-col gap-2 empty:-mt-5">
      {visibles.map((aviso) => (
        <p key={aviso.id} className="animate-aparecer rounded-xl bg-exito-tenue px-4 py-3 text-sm text-exito">
          {aviso.texto}
        </p>
      ))}
    </div>
  )
}

export default AvisosPresencia
