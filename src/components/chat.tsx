import { useLayoutEffect, useRef, useState } from 'react'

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
  avisosPresencia?: Array<{ id: string; texto: string }>
}

export default function Chat({
  userId,
  mensajes,
  enviarMensaje,
  estadoConexion,
  reintentarConexion,
  avisosPresencia = [],
}: Props) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listaRef = useRef<HTMLDivElement>(null)
  const mensajeRef = useRef<HTMLTextAreaElement>(null)
  const bloqueo = useRef(false)
  const alFinal = useRef(true)
  const vistos = useRef(new Set<string>())
  const [hayNuevos, setHayNuevos] = useState(false)
  const conectado = estadoConexion === 'Conectado'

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
      setHayNuevos(false)
      return
    }
    const nuevos = mensajes.some((mensaje) => !vistos.current.has(mensaje.id))
    const primeraCarga = vistos.current.size === 0
    vistos.current = new Set(mensajes.map((mensaje) => mensaje.id))
    if (!mensajes.length || primeraCarga || alFinal.current) bajarAlFinal()
    else if (nuevos) setHayNuevos(true)
  }, [mensajes, conectado])

  async function enviar() {
    const contenido = texto.trim()
    if (!contenido || bloqueo.current || !conectado) return

    bloqueo.current = true
    setEnviando(true)
    setError(null)

    try {
      await enviarMensaje(contenido)
      setTexto('')
    } catch {
      setError('No pudimos enviar el mensaje. Inténtalo de nuevo.')
    } finally {
      bloqueo.current = false
      setEnviando(false)
    }
  }

  return (
    <section
      aria-label="Chat"
      className="flex flex-col gap-4 [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-4 [&_:focus-visible]:outline-acento"
      onKeyDown={(evento) => {
        if (evento.key === 'Escape') {
          evento.preventDefault()
          setError(null)
          setHayNuevos(false)
          mensajeRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      <div role="log" aria-label="Entradas y salidas de participantes" aria-live="polite" aria-relevant="additions" className="sr-only">
        {avisosPresencia.map((aviso) => <p key={aviso.id}>{aviso.texto}</p>)}
      </div>
      <div className="flex items-center justify-between gap-2">
        <p role="status" aria-live="polite" className="text-sm text-texto-suave">{estadoConexion}</p>
        {estadoConexion === 'Sin conexión' && (
          <button type="button" onClick={() => {
            reintentarConexion()
            mensajeRef.current?.focus({ preventScroll: true })
          }} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-texto">Reconectar</button>
        )}
      </div>
      <div className="relative">
      <div
        ref={listaRef}
        role="log"
        aria-label="Mensajes de la sala"
        aria-live="polite"
        aria-relevant="additions"
        tabIndex={0}
        onScroll={() => {
          const lista = listaRef.current
          if (!lista) return
          alFinal.current = lista.scrollHeight - lista.scrollTop - lista.clientHeight <= 48
          if (alFinal.current) setHayNuevos(false)
        }}
        className="flex h-80 flex-col gap-3 overflow-y-auto p-3"
      >
        {!conectado && (
          <p role="status" className="m-auto text-center text-sm text-texto-suave">
            {estadoConexion === 'Sin conexión'
              ? 'Sin conexión. El historial volverá a cargarse al recuperar la conexión.'
              : 'Recuperando el historial del chat…'}
          </p>
        )}
        {(conectado ? mensajes : []).map((mensaje) => {
          const propio = mensaje.autorUid === userId

          return (
            <article
              key={mensaje.id}
              className={`max-w-[85%] rounded-xl p-3 ${
                propio
                  ? 'self-end bg-primario text-texto'
                  : 'self-start bg-superficie text-texto'
              }`}
            >
              <p className="text-sm font-bold">
                {propio ? 'Tú' : mensaje.autor}
              </p>
              {mensaje.fecha ? (
                <time dateTime={mensaje.fecha} className="text-xs">
                  {new Date(mensaje.fecha).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                </time>
              ) : <span className="text-xs">Hora no disponible</span>}
              <p className="whitespace-pre-wrap break-words">
                {mensaje.texto}
              </p>
            </article>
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
          className="absolute bottom-3 left-1/2 min-h-11 -translate-x-1/2 rounded-full border border-borde bg-primario px-5 py-2 font-semibold whitespace-nowrap text-texto shadow-lg"
        >
          Mensajes nuevos ↓
        </button>
      )}
      <p className="sr-only" role="status">{hayNuevos ? 'Hay mensajes nuevos. Usa el botón para ir al final.' : ''}</p>
      </div>

      <form
        onSubmit={(evento) => {
          evento.preventDefault()
          void enviar()
        }}
        className="flex flex-col gap-3"
      >
        <label htmlFor="mensaje-chat">Mensaje</label>

        <textarea
          id="mensaje-chat"
          ref={mensajeRef}
          value={texto}
          readOnly={enviando}
          onChange={(evento) => {
            setTexto(evento.target.value)
            setError(null)
          }}
          onKeyDown={(evento) => {
            if (
              evento.key === 'Enter' &&
              !evento.shiftKey &&
              !evento.nativeEvent.isComposing
            ) {
              evento.preventDefault()
              void enviar()
            }
          }}
          aria-describedby="ayuda-chat"
          rows={3}
          className="rounded-lg border border-borde bg-barra p-3 text-texto"
        />

        <p id="ayuda-chat" className="text-sm text-texto-suave">
          Enter envía. Shift + Enter añade una línea. Esc vuelve al campo de mensaje sin borrar el borrador.
        </p>

        <p role="status">{enviando ? 'Enviando…' : ''}</p>
        {error && <p role="alert">{error}</p>}

        <button
          type="submit"
          disabled={enviando || !texto.trim() || !conectado}
          className="min-h-12 rounded-lg bg-primario px-4 text-texto disabled:opacity-50"
        >
          Enviar
        </button>
      </form>
    </section>
  )
}
