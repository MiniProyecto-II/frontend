import { useEffect, useRef, useState } from 'react'

export interface MensajeChat {
  id: string
  autorUid: string
  autor: string
  texto: string
}

interface Props {
  userId: string
  mensajes: MensajeChat[]
  enviarMensaje: (texto: string) => Promise<void>
}

export default function Chat({
  userId,
  mensajes,
  enviarMensaje,
}: Props) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listaRef = useRef<HTMLDivElement>(null)
  const bloqueo = useRef(false)

  useEffect(() => {
    const lista = listaRef.current
    if (lista) lista.scrollTop = lista.scrollHeight
  }, [mensajes])

  async function enviar() {
    const contenido = texto.trim()
    if (!contenido || bloqueo.current) return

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
    <section aria-label="Chat" className="flex flex-col gap-4">
      <div
        ref={listaRef}
        role="log"
        aria-label="Mensajes de la sala"
        aria-live="polite"
        aria-relevant="additions"
        tabIndex={0}
        className="flex h-80 flex-col gap-3 overflow-y-auto p-3"
      >
        {mensajes.map((mensaje) => {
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
              <p className="whitespace-pre-wrap break-words">
                {mensaje.texto}
              </p>
            </article>
          )
        })}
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
          Enter envía. Shift + Enter añade una línea.
        </p>

        <p role="status">{enviando ? 'Enviando…' : ''}</p>
        {error && <p role="alert">{error}</p>}

        <button
          type="submit"
          disabled={enviando || !texto.trim()}
          className="min-h-12 rounded-lg bg-primario px-4 text-texto disabled:opacity-50"
        >
          Enviar
        </button>
      </form>
    </section>
  )
}