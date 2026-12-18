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
  /** Notifica al padre si llegaron mensajes nuevos mientras el scroll no está abajo */
  onMensajesNuevos?: (hayNuevos: boolean) => void
}

// La API entrega el historial completo: paginamos su visualización sin inventar cursores.
const TAMANO_PAGINA = 30

export default function Chat({
  userId,
  mensajes,
  enviarMensaje,
  estadoConexion,
  reintentarConexion,
  cargarAnteriores,
  avisosPresencia = [],
  sinPermisosMedios = false,
  onMensajesNuevos,
}: Props) {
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

  function actualizarNuevos(valor: boolean) {
    setHayNuevos(valor)
    onMensajesNuevos?.(valor)
  }

  function bajarAlFinal() {
    const lista = listaRef.current
    if (lista) lista.scrollTop = lista.scrollHeight
    alFinal.current = true
    actualizarNuevos(false)
  }

  useLayoutEffect(() => {
    if (!conectado) {
      vistos.current = new Set()
      alFinal.current = true
      restaurar.current = null
      setInicioId(null)
      actualizarNuevos(false)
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
      if (!hayAnteriores && document.activeElement === document.body) lista.focus({ preventScroll: true })
      return
    }
    const primeraCarga = vistos.current.size === 0
    const nuevos = mensajes.some((mensaje) => !vistos.current.has(mensaje.id))
    vistos.current = new Set(mensajes.map((mensaje) => mensaje.id))
    if (!inicioId && mensajes.length) setInicioId(mensajes[inicio].id)
    if (!mensajes.length || primeraCarga || (alFinal.current && !cargandoAnteriores)) bajarAlFinal()
    else if (nuevos && !cargandoAnteriores) actualizarNuevos(true)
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
      requestAnimationFrame(() => bajarAlFinal())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos enviar el mensaje. Inténtalo de nuevo.')
    } finally {
      bloqueo.current = false
      setEnviando(false)
    }
  }

  return (
    <section
      aria-label="Chat"
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-acento"
      onKeyDown={(evento) => {
        if (evento.key === 'Escape') {
          evento.preventDefault()
          setError(null)
          actualizarNuevos(false)
          mensajeRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      {/* Cabecera compacta de estado */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-borde/70 pb-2.5">
        <h2 className="text-sm font-semibold tracking-wide text-texto">Chat de estudio</h2>
        <span className="inline-flex items-center gap-1.5 text-xs text-texto-suave">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${
              estadoConexion === 'Conectado'
                ? 'bg-exito'
                : estadoConexion === 'Reconectando…'
                  ? 'animate-pulse bg-aviso'
                  : 'bg-error'
            }`}
          />
          <span role="status" aria-live="polite">{estadoConexion}</span>
        </span>
      </header>

      <div role="log" aria-label="Entradas y salidas de participantes" aria-live="polite" aria-relevant="additions" className="sr-only">
        {avisosPresencia.map((aviso) => <p key={aviso.id}>{aviso.texto}</p>)}
      </div>

      {estadoConexion === 'Sin conexión' && (
        <Boton
          variante="secundario"
          onClick={() => {
            reintentarConexion()
            mensajeRef.current?.focus({ preventScroll: true })
          }}
        >
          Reconectar
        </Boton>
      )}

      {conectado && hayAnteriores && (
        <button
          ref={anterioresRef}
          type="button"
          aria-disabled={cargandoAnteriores}
          onClick={() => { void cargarMas() }}
          className="shrink-0 cursor-pointer rounded-xl border border-borde bg-superficie px-3 py-2 text-xs font-semibold text-texto-suave transition-colors hover:text-texto aria-disabled:opacity-60"
        >
          {cargandoAnteriores ? 'Cargando mensajes anteriores…' : 'Cargar mensajes anteriores'}
        </button>
      )}

      {errorHistorial && (
        <div role="alert" className="flex shrink-0 flex-col gap-2 text-xs text-error">
          <p>{errorHistorial}</p>
          <Boton variante="secundario" onClick={() => { void cargarMas() }}>Reintentar carga</Boton>
        </div>
      )}

      {/* Área de mensajes con scroll interno */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={listaRef}
          role="log"
          aria-label="Mensajes de la sala"
          aria-live="polite"
          aria-relevant="additions"
          aria-busy={!conectado || cargandoAnteriores}
          tabIndex={0}
          onScroll={() => {
            const lista = listaRef.current
            if (!lista) return
            alFinal.current = lista.scrollHeight - lista.scrollTop - lista.clientHeight <= 48
            if (alFinal.current) actualizarNuevos(false)
          }}
          className="flex min-h-[240px] flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pr-1 [overflow-anchor:none]"
        >
          {!conectado && (
            <p role="status" className="m-auto px-3 text-center text-sm text-texto-suave">
              {estadoConexion === 'Sin conexión'
                ? 'Sin conexión. El historial volverá a cargarse al recuperar la conexión.'
                : 'Cargando el historial del chat…'}
            </p>
          )}

          {conectado && !mensajes.length && (
            <div className="m-auto flex flex-col gap-1.5 p-4 text-center">
              <p className="text-sm font-semibold text-texto">¡Bienvenido a tu sala de estudio!</p>
              <p className="text-xs leading-relaxed text-texto-suave">
                Aún no hay mensajes. Saluda a tu grupo y empieza la conversación.
              </p>
            </div>
          )}

          {conectado && visibles.map((mensaje, indice) => {
            const propio = mensaje.autorUid === userId
            const dia = mensaje.fecha
              ? new Date(mensaje.fecha).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })
              : 'Sesión de estudio'
            const anterior = visibles[indice - 1]?.fecha
            const cambiaDia = indice === 0 || (anterior && new Date(anterior).toDateString() !== new Date(mensaje.fecha ?? '').toDateString())
            const esHoy = mensaje.fecha && new Date(mensaje.fecha).toDateString() === new Date().toDateString()
            const horaFormateada = mensaje.fecha
              ? new Date(mensaje.fecha).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
              : 'Hora no disponible'

            return (
              <div key={mensaje.id} data-mensaje-id={mensaje.id} className="flex flex-col gap-2">
                {cambiaDia && (
                  <div className="my-1 flex items-center justify-center">
                    <span className="rounded-full bg-superficie px-3 py-0.5 text-[11px] font-medium text-texto-suave">
                      {esHoy ? 'Hoy · Sesión de estudio' : dia}
                    </span>
                  </div>
                )}

                {propio ? (
                  /* Mensajes propios: alineados a la DERECHA */
                  <article className="flex justify-end pl-8">
                    <div className="flex max-w-full flex-col items-end gap-1 rounded-2xl rounded-br-sm bg-primario px-3.5 py-2.5 text-white shadow-sm">
                      <p className="sr-only">Tú · {horaFormateada}</p>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                        {mensaje.texto}
                      </p>
                      <time
                        dateTime={mensaje.fecha}
                        aria-hidden="true"
                        className="text-[10px] font-medium text-white/75"
                      >
                        {horaFormateada}
                      </time>
                    </div>
                  </article>
                ) : (
                  /* Mensajes de compañeros: alineados a la IZQUIERDA */
                  <article className="flex items-end gap-2.5 pr-6">
                    <div className="shrink-0">
                      <AvatarIniciales iniciales={mensaje.autor.slice(0, 2).toUpperCase()} />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1 rounded-2xl rounded-bl-sm border border-borde/70 bg-superficie px-3.5 py-2.5 text-texto shadow-sm">
                      <p className="flex flex-wrap items-baseline gap-1.5 text-xs font-semibold text-acento">
                        <span className="truncate">{mensaje.autor}</span>
                        <span aria-hidden="true" className="text-texto-suave">·</span>
                        {mensaje.fecha ? (
                          <time dateTime={mensaje.fecha} className="text-[10px] font-normal text-texto-suave">
                            {horaFormateada}
                          </time>
                        ) : (
                          <span className="text-[10px] font-normal text-texto-suave">Hora no disponible</span>
                        )}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-texto">
                        {mensaje.texto}
                      </p>
                    </div>
                  </article>
                )}
              </div>
            )
          })}
        </div>

        {hayNuevos && conectado && (
          <button
            type="button"
            onClick={() => {
              bajarAlFinal()
              listaRef.current?.focus({ preventScroll: true })
            }}
            className="absolute bottom-2 left-1/2 min-h-9 -translate-x-1/2 cursor-pointer rounded-full border border-acento/40 bg-primario px-4 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-lg transition-transform hover:scale-105"
          >
            Mensajes nuevos ↓
          </button>
        )}
        <p className="sr-only" role="status">
          {hayNuevos ? 'Hay mensajes nuevos. Usa el botón para ir al final.' : ''}
        </p>
      </div>

      {/* Formulario compacto inferior */}
      <form
        onSubmit={(evento) => {
          evento.preventDefault()
          void enviar()
        }}
        className="flex shrink-0 flex-col gap-1.5 border-t border-borde/70 pt-2.5"
      >
        {sinPermisosMedios && (
          <p className="text-[11px] text-exito">El chat sigue disponible sin permisos de audio/video.</p>
        )}
        <label htmlFor="mensaje-chat" className="sr-only">Mensaje</label>

        <div className="flex items-end gap-2">
          <textarea
            id="mensaje-chat"
            ref={mensajeRef}
            value={texto}
            readOnly={enviando}
            maxLength={4000}
            onChange={(evento) => {
              setTexto(evento.target.value)
              setError(null)
            }}
            onKeyDown={(evento) => {
              if (evento.key === 'Enter' && !evento.shiftKey && !evento.nativeEvent.isComposing) {
                evento.preventDefault()
                void enviar()
              }
            }}
            aria-describedby="ayuda-chat"
            rows={1}
            placeholder="Escribe a tu grupo…"
            className="min-h-11 max-h-28 flex-1 resize-none rounded-xl border border-borde-control bg-superficie px-3.5 py-2.5 text-sm text-texto placeholder:text-texto-suave focus:border-acento"
          />

          <button
            type="submit"
            disabled={enviando || !texto.trim() || !conectado}
            aria-label={enviando ? 'Enviando mensaje' : 'Enviar mensaje'}
            title="Enviar mensaje (Enter)"
            className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primario px-4 text-sm font-semibold text-white transition-colors hover:bg-primario-hover disabled:cursor-not-allowed disabled:bg-superficie disabled:text-texto-suave/50"
          >
            <span className="hidden sm:inline">{enviando ? 'Enviando…' : 'Enviar'}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <path d="m22 2-7 20-4-9-9-4Z" />
              <path d="M22 2 11 13" />
            </svg>
          </button>
        </div>

        {error && <p role="alert" className="text-xs text-error">{error}</p>}
        <p role="status" className="sr-only">{enviando ? 'Enviando…' : ''}</p>
        <p id="ayuda-chat" className="text-[11px] text-texto-suave">
          Enter envía · Shift + Enter nueva línea · Esc enfoca editor
        </p>
      </form>
    </section>
  )
}