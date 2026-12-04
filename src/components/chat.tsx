import { useLayoutEffect, useRef, useState } from 'react'
import AvatarIniciales from './AvatarIniciales'
import Boton from './Boton'

export interface MensajeChat {
  id: string
  autorUid: string
  autor: string
  texto: string
  fecha?: string
}

interface Props {
  userId: string
  mensajes: MensajeChat[]
  enviarMensaje: (texto: string) => Promise<void>
  estadoConexion: 'Conectado' | 'Reconectando…' | 'Sin conexión'
  reintentarConexion: () => void
  cargarAnteriores: () => Promise<void>
  avisosPresencia?: Array<{ id: string; texto: string }>
  /** US-12: micrófono o cámara bloqueados. Muestra «El chat sigue disponible…» junto al campo. */
  sinPermisosMedios?: boolean
}

// La API entrega el historial completo: paginamos su visualización sin inventar cursores.
const TAMANO_PAGINA = 30

export default function Chat({ userId, mensajes, enviarMensaje, estadoConexion,
  reintentarConexion, cargarAnteriores, avisosPresencia = [], sinPermisosMedios = false }: Props) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorHistorial, setErrorHistorial] = useState<string | null>(null)
  const [cargandoAnteriores, setCargandoAnteriores] = useState(false)
  const [inicioId, setInicioId] = useState<string | null>(null)
  const [hayNuevos, setHayNuevos] = useState(false)
  const listaRef = useRef<HTMLDivElement>(null)
  const mensajeRef = useRef<HTMLTextAreaElement>(null)
  const anterioresRef = useRef<HTMLButtonElement>(null)
  const mensajesRef = useRef(mensajes)
  mensajesRef.current = mensajes
  const bloqueo = useRef(false)
  const bloqueoHistorial = useRef(false)
  const alFinal = useRef(true)
  const vistos = useRef(new Set<string>())
  const restaurar = useRef<{ altura: number; posicion: number; id?: string; desplazamiento?: number } | null>(null)
  const conectado = estadoConexion === 'Conectado'
  const indiceGuardado = inicioId ? mensajes.findIndex((mensaje) => mensaje.id === inicioId) : -1
  const inicio = indiceGuardado >= 0 ? indiceGuardado : Math.max(0, mensajes.length - TAMANO_PAGINA)
  const visibles = mensajes.slice(inicio)
  const hayAnteriores = inicio > 0

  function bajarAlFinal() {
    const lista = listaRef.current
    if (lista) lista.scrollTop = lista.scrollHeight
    alFinal.current = true
    setHayNuevos(false)
  }

  useLayoutEffect(() => {
    if (!conectado) {
      vistos.current = new Set()
      alFinal.current = true
      restaurar.current = null
      setInicioId(null)
      setHayNuevos(false)
      return
    }
    const lista = listaRef.current
    const guardado = restaurar.current
    if (guardado && lista && !cargandoAnteriores) {
      const ancla = Array.from(lista.querySelectorAll<HTMLElement>('[data-mensaje-id]'))
        .find((elemento) => elemento.dataset.mensajeId === guardado.id)
      lista.scrollTop = ancla && guardado.desplazamiento !== undefined
        ? lista.scrollTop + ancla.getBoundingClientRect().top - lista.getBoundingClientRect().top - guardado.desplazamiento
        : guardado.posicion + lista.scrollHeight - guardado.altura
      alFinal.current = lista.scrollHeight - lista.scrollTop - lista.clientHeight <= 48
      restaurar.current = null
      vistos.current = new Set(mensajes.map((mensaje) => mensaje.id))
      // Si el botón desaparece al agotar el historial, conserva un destino de foco útil.
      if (!hayAnteriores && document.activeElement === document.body) lista.focus({ preventScroll: true })
      return
    }
    const primeraCarga = vistos.current.size === 0
    const nuevos = mensajes.some((mensaje) => !vistos.current.has(mensaje.id))
    vistos.current = new Set(mensajes.map((mensaje) => mensaje.id))
    if (!inicioId && mensajes.length) setInicioId(mensajes[inicio].id)
    if (!mensajes.length || primeraCarga || (alFinal.current && !cargandoAnteriores)) bajarAlFinal()
    else if (nuevos && !cargandoAnteriores) setHayNuevos(true)
  }, [mensajes, conectado, inicioId, cargandoAnteriores, hayAnteriores, inicio])

  async function cargarMas() {
    if (!conectado || bloqueoHistorial.current || !hayAnteriores) return
    const lista = listaRef.current
    const ancla = lista && Array.from(lista.querySelectorAll<HTMLElement>('[data-mensaje-id]'))
      .find((elemento) => elemento.getBoundingClientRect().bottom > lista.getBoundingClientRect().top)
    const guardado = lista ? {
      altura: lista.scrollHeight, posicion: lista.scrollTop, id: ancla?.dataset.mensajeId,
      desplazamiento: ancla ? ancla.getBoundingClientRect().top - lista.getBoundingClientRect().top : undefined,
    } : null
    bloqueoHistorial.current = true
    setCargandoAnteriores(true)
    setErrorHistorial(null)
    try {
      await cargarAnteriores()
      const actuales = mensajesRef.current
      const indice = inicioId ? actuales.findIndex((mensaje) => mensaje.id === inicioId) : inicio
      restaurar.current = guardado
      setInicioId(actuales[Math.max(0, indice - TAMANO_PAGINA)]?.id ?? null)
    } catch (err) {
      setErrorHistorial(err instanceof Error ? err.message : 'No pudimos cargar los mensajes anteriores.')
    } finally {
      bloqueoHistorial.current = false
      setCargandoAnteriores(false)
    }
  }

  async function enviar() {
    const contenido = texto.trim()
    if (!contenido || bloqueo.current || !conectado) return
    bloqueo.current = true
    setEnviando(true)
    setError(null)
    try {
      await enviarMensaje(contenido)
      setTexto('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos enviar el mensaje. Inténtalo de nuevo.')
    } finally {
      bloqueo.current = false
      setEnviando(false)
    }
  }

  return (
    <section aria-label="Chat" className="flex min-w-0 flex-col gap-5 font-[Arial,sans-serif] [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-4 [&_:focus-visible]:outline-acento"
      onKeyDown={(evento) => {
        if (evento.key === 'Escape') {
          evento.preventDefault()
          setError(null)
          setHayNuevos(false)
          mensajeRef.current?.focus({ preventScroll: true })
        }
      }}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-borde pb-5">
        <h2 className="text-xl font-bold text-texto">chat de estudio</h2>
        <p role="status" aria-live="polite" className="text-xs text-texto-suave">{estadoConexion}</p>
      </header>
      <div role="log" aria-label="Entradas y salidas de participantes" aria-live="polite" aria-relevant="additions" className="sr-only">
        {avisosPresencia.map((aviso) => <p key={aviso.id}>{aviso.texto}</p>)}
      </div>
      {estadoConexion === 'Sin conexión' && (
        <Boton variante="secundario" onClick={() => { reintentarConexion(); mensajeRef.current?.focus({ preventScroll: true }) }}>Reconectar</Boton>
      )}
      {conectado && hayAnteriores && (
        <button ref={anterioresRef} type="button" aria-disabled={cargandoAnteriores} onClick={() => { void cargarMas() }}
          className="min-h-15 w-full rounded-xl bg-superficie px-4 py-3 font-semibold text-texto-suave aria-disabled:opacity-60">
          {cargandoAnteriores ? 'Cargando mensajes anteriores…' : 'Cargar mensajes anteriores'}
        </button>
      )}
      {errorHistorial && <div role="alert" className="flex flex-col gap-2 text-sm text-error">
        <p>{errorHistorial}</p>
        <Boton variante="secundario" onClick={() => { void cargarMas() }}>Reintentar carga</Boton>
      </div>}
      <div className="relative">
        <div ref={listaRef} role="log" aria-label="Mensajes de la sala" aria-live="polite" aria-relevant="additions" aria-busy={!conectado || cargandoAnteriores} tabIndex={0}
          onScroll={() => {
            const lista = listaRef.current
            if (!lista) return
            alFinal.current = lista.scrollHeight - lista.scrollTop - lista.clientHeight <= 48
            if (alFinal.current) setHayNuevos(false)
          }}
          className="flex h-[min(42vh,360px)] min-h-56 flex-col gap-0 overflow-y-auto overscroll-contain [overflow-anchor:none]">
          {!conectado && <p role="status" className="m-auto px-3 text-center text-sm text-texto-suave">
            {estadoConexion === 'Sin conexión' ? 'Sin conexión. El historial volverá a cargarse al recuperar la conexión.' : 'Cargando el historial del chat…'}
          </p>}
          {conectado && !mensajes.length && <div className="m-auto flex flex-col gap-2 p-4 text-center">
            <p className="font-semibold text-texto">¡Bienvenido a tu sala de estudio!</p>
            <p className="text-sm leading-relaxed text-texto-suave">Aún no hay mensajes. Saluda a tu grupo y empieza la conversación.</p>
          </div>}
          {conectado && visibles.map((mensaje, indice) => {
            const propio = mensaje.autorUid === userId
            const dia = mensaje.fecha ? new Date(mensaje.fecha).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Sesión de estudio'
            const anterior = visibles[indice - 1]?.fecha
            const cambiaDia = indice === 0 || (anterior && new Date(anterior).toDateString() !== new Date(mensaje.fecha ?? '').toDateString())
            const esHoy = mensaje.fecha && new Date(mensaje.fecha).toDateString() === new Date().toDateString()
            return <div key={mensaje.id} data-mensaje-id={mensaje.id} className="last:[&_article]:border-0">
              {cambiaDia && <p className="py-2 text-xs uppercase text-texto-suave">{esHoy ? 'Hoy · Sesión de estudio' : dia}</p>}
              <article className={`flex gap-3 border-b border-borde py-5 ${propio ? 'text-exito' : 'text-acento'}`}>
                {!propio && <AvatarIniciales iniciales={mensaje.autor.slice(0, 2).toUpperCase()} />}
                <div className="min-w-0 flex-1">
                  <p className="mb-3 flex flex-wrap items-baseline gap-1 text-sm">
                    <span>{propio ? 'Tú' : mensaje.autor}</span><span aria-hidden="true">·</span>
                    {mensaje.fecha ? <time dateTime={mensaje.fecha}>{new Date(mensaje.fecha).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}</time> : <span>Hora no disponible</span>}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-base leading-relaxed text-texto">{mensaje.texto}</p>
                </div>
              </article>
            </div>
          })}
        </div>
        {hayNuevos && conectado && <button type="button" onClick={() => { bajarAlFinal(); listaRef.current?.focus({ preventScroll: true }) }}
          className="absolute bottom-3 left-1/2 min-h-11 -translate-x-1/2 rounded-full border border-borde bg-primario px-5 py-2 font-semibold whitespace-nowrap text-texto shadow-lg">Mensajes nuevos ↓</button>}
        <p className="sr-only" role="status">{hayNuevos ? 'Hay mensajes nuevos. Usa el botón para ir al final.' : ''}</p>
      </div>
      <form onSubmit={(evento) => { evento.preventDefault(); void enviar() }} className="mt-3 flex flex-col gap-4">
        {sinPermisosMedios && (
          <p className="text-xs text-exito">El chat sigue disponible sin permisos de audio/video.</p>
        )}
        <label htmlFor="mensaje-chat" className="text-sm uppercase text-texto-suave">Mensaje</label>
        <textarea id="mensaje-chat" ref={mensajeRef} value={texto} readOnly={enviando} maxLength={4000}
          onChange={(evento) => { setTexto(evento.target.value); setError(null) }}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter' && !evento.shiftKey && !evento.nativeEvent.isComposing) { evento.preventDefault(); void enviar() }
          }}
          aria-describedby="ayuda-chat" rows={2} placeholder="Escribe a tu grupo…"
          className="min-h-15 w-full resize-y rounded-xl border border-borde bg-barra p-4 text-texto placeholder:text-texto-suave" />
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <p role="status" className="sr-only">{enviando ? 'Enviando…' : ''}</p>
        <button type="submit" disabled={enviando || !texto.trim() || !conectado}
          className="min-h-15 rounded-xl bg-primario px-4 font-semibold text-texto disabled:bg-superficie disabled:text-texto-suave/60">
          {enviando ? 'Enviando…' : 'Enviar mensaje'}
        </button>
        <p id="ayuda-chat" className="text-xs leading-relaxed text-texto-suave">{!texto.trim() ? 'Escribe un mensaje para habilitar Enviar. ' : ''}Enter envía. Shift + Enter añade una línea. Esc vuelve al editor sin borrar el borrador.</p>
      </form>
    </section>
  )
}
