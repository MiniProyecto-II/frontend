import { useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import Alerta from '../components/Alerta'
import Boton from '../components/Boton'
import CampoTexto from '../components/CampoTexto'
import TarjetaAuth from '../components/TarjetaAuth'
import { ErrorAuth } from '../context/AuthContext'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'

interface EstadoNavegacion {
  sesionCerrada?: boolean
  googleCancelado?: boolean
  cuentaEliminada?: boolean
}

function IconoGoogle() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

function Ingreso() {
  const { iniciarSesion, iniciarConGoogle } = useAuth()
  const estadoNav = (useLocation().state ?? {}) as EstadoNavegacion

  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [errorCorreo, setErrorCorreo] = useState<string | null>(null)
  const [errorContrasena, setErrorContrasena] = useState<string | null>(null)
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [avisoGoogle, setAvisoGoogle] = useState<string | null>(
    estadoNav.googleCancelado ? 'Cerraste el acceso de Google. Puedes intentarlo de nuevo o ingresar con tu correo.' : null,
  )
  const [enviando, setEnviando] = useState(false)
  const [enviandoGoogle, setEnviandoGoogle] = useState(false)
  const [eliminada, setEliminada] = useState(estadoNav.cuentaEliminada === true)

  const ocupado = enviando || enviandoGoogle
  const conError = errorGeneral !== null

  useTituloPagina(conError ? 'No pudimos iniciar sesión' : 'Iniciar sesión')

  const entrarConGoogle = async () => {
    if (ocupado) return
    setErrorGeneral(null)
    setAvisoGoogle(null)
    setEnviandoGoogle(true)
    try {
      await iniciarConGoogle()
    } catch (err) {
      if (err instanceof ErrorAuth && err.tipo === 'cancelado') {
        // En vez de cambiar de pantalla, solo avisamos dentro del mismo formulario
        setAvisoGoogle('Cerraste el acceso de Google. Puedes intentarlo de nuevo o usar tu correo.')
      } else {
        setErrorGeneral(err instanceof Error ? err.message : 'No pudimos iniciar sesión con Google.')
      }
    } finally {
      setEnviandoGoogle(false)
    }
  }

  const enviar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (ocupado) return

    const eCorreo = correo.trim() === '' ? 'Escribe tu correo.' : validarCorreoBasico(correo)
    const eContrasena = contrasena === '' ? 'Escribe tu contraseña.' : null
    setErrorCorreo(eCorreo)
    setErrorContrasena(eContrasena)
    setErrorGeneral(null)
    setAvisoGoogle(null)
    if (eCorreo || eContrasena) {
      const primero = evento.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')
      setTimeout(() => primero?.focus(), 0)
      return
    }

    setEnviando(true)
    try {
      await iniciarSesion(correo, contrasena)
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : 'Correo o contraseña incorrectos.')
    } finally {
      setEnviando(false)
    }
  }

  if (eliminada) {
    return (
      <TarjetaAuth titulo="Tu cuenta fue eliminada" subtitulo="Has vuelto al acceso de Salón de Estudio.">
        <Alerta tipo="exito">Tu perfil se eliminó y la sesión se cerró.</Alerta>
        <Boton onClick={() => setEliminada(false)}>Ir a Iniciar sesión</Boton>
      </TarjetaAuth>
    )
  }

  return (
    <TarjetaAuth
      titulo={conError ? 'No pudimos iniciar sesión' : '¡Qué bueno verte de nuevo!'}
      subtitulo={conError ? 'Revisa tus datos e inténtalo de nuevo.' : 'Inicia sesión para encontrarte con tu grupo.'}
    >
      {estadoNav.sesionCerrada && !conError && !avisoGoogle && <Alerta tipo="exito">Cerraste sesión. Hasta pronto.</Alerta>}
      {avisoGoogle && <Alerta tipo="aviso">{avisoGoogle}</Alerta>}
      {errorGeneral && <Alerta tipo="error">{errorGeneral}</Alerta>}

      <form onSubmit={enviar} noValidate className="flex flex-col gap-5">
        <CampoTexto
          id="correo"
          etiqueta="Correo"
          tipo="email"
          inputMode="email"
          autoComplete="username"
          valor={correo}
          onChange={(v) => {
            setCorreo(v)
            setErrorCorreo(null)
          }}
          error={errorCorreo}
        />
        <CampoTexto
          id="contrasena"
          etiqueta="Contraseña"
          tipo="password"
          autoComplete="current-password"
          valor={contrasena}
          onChange={(v) => {
            setContrasena(v)
            setErrorContrasena(null)
          }}
          error={errorContrasena}
        />

        <div className="flex flex-col gap-3">
          <Boton type="submit" cargando={enviando} disabled={enviandoGoogle}>
            {enviando ? 'Iniciando sesión…' : conError ? 'Corregir e iniciar sesión' : 'Iniciar sesión'}
          </Boton>

          <div className="my-1 flex items-center gap-3 text-xs text-texto-suave">
            <span className="h-px flex-1 bg-borde" />
            <span>o puedes usar tu cuenta de Google</span>
            <span className="h-px flex-1 bg-borde" />
          </div>

          <Boton variante="google" cargando={enviandoGoogle} disabled={enviando} onClick={() => void entrarConGoogle()}>
            {!enviandoGoogle && <IconoGoogle />}
            {enviandoGoogle ? 'Abriendo Google…' : 'Iniciar sesión con Google'}
          </Boton>
        </div>

        <p role="status" className="sr-only">
          {enviando ? 'Iniciando sesión…' : enviandoGoogle ? 'Abriendo Google…' : ''}
        </p>
      </form>

      <div className="flex flex-col gap-1 border-t border-borde pt-5">
        <p className="text-sm text-texto-suave">¿Es tu primera vez por aquí?</p>
        <Boton variante="texto" to="/registro">
          Crear cuenta
        </Boton>
      </div>
    </TarjetaAuth>
  )
}

function validarCorreoBasico(valor: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor.trim()) ? null : 'Escribe un correo válido.'
}

export default Ingreso