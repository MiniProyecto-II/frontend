import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import Alerta from '../components/Alerta'
import Boton from '../components/Boton'
import CampoTexto from '../components/CampoTexto'
import SelectorAvatar from '../components/SelectorAvatar'
import TarjetaAuth from '../components/TarjetaAuth'
import { ErrorAuth } from '../context/AuthContext'
import { useAuth } from '../hooks/useAuth'
import { useTituloPagina } from '../hooks/useTituloPagina'
import { ApiError } from '../services/api'
import { CODIGO_CORREO_OCUPADO, CODIGO_USERNAME_OCUPADO } from '../services/contrato'
import {
  REGLA_CONTRASENA,
  iniciales,
  validarContrasena,
  validarCorreo,
  validarTextoObligatorio,
  validarUsername,
} from '../utils/validaciones'

type Campo = 'nombres' | 'apellidos' | 'username' | 'correo' | 'contrasena'
type Errores = Partial<Record<Campo, string>>

interface Valores {
  nombres: string
  apellidos: string
  username: string
  avatar: string
  correo: string
  contrasena: string
}

const VALORES_INICIALES: Valores = {
  nombres: '',
  apellidos: '',
  username: '',
  avatar: 'violeta',
  correo: '',
  contrasena: '',
}

function validar(campo: Campo, valores: Valores): string | null {
  switch (campo) {
    case 'nombres':
      return validarTextoObligatorio(valores.nombres, 'nombres')
    case 'apellidos':
      return validarTextoObligatorio(valores.apellidos, 'apellidos')
    case 'username':
      return validarUsername(valores.username)
    case 'correo':
      return validarCorreo(valores.correo)
    case 'contrasena':
      return validarContrasena(valores.contrasena)
  }
}

const CAMPOS: Campo[] = ['nombres', 'apellidos', 'username', 'correo', 'contrasena']

/** Campos de la API → campos del formulario (para errores de validación del servidor). */
const CAMPO_DE_API: Record<string, Campo> = {
  firstName: 'nombres',
  lastName: 'apellidos',
  username: 'username',
  email: 'correo',
  password: 'contrasena',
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

function Registro() {
  const { registrar, iniciarConGoogle } = useAuth()

  const [valores, setValores] = useState<Valores>(VALORES_INICIALES)
  const [errores, setErrores] = useState<Errores>({})
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [avisoGoogle, setAvisoGoogle] = useState<string | null>(null)
  const [correoRegistrado, setCorreoRegistrado] = useState(false)
  const [intentado, setIntentado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [enviandoGoogle, setEnviandoGoogle] = useState(false)

  const ocupado = enviando || enviandoGoogle
  const conErrores = Object.keys(errores).length > 0 || errorGeneral !== null

  useTituloPagina(conErrores ? 'Revisa tus datos' : 'Crear cuenta')

  const enfocarPrimerError = (formulario: HTMLFormElement) => {
    setTimeout(() => formulario.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0)
  }

  const cambiar = <K extends keyof Valores>(campo: K, valor: Valores[K]) => {
    const nuevos = { ...valores, [campo]: valor }
    setValores(nuevos)
    if (campo === 'correo') setCorreoRegistrado(false)
    if (campo !== 'avatar') {
      const c: Campo = campo
      // Tras un primer intento se revalida al escribir; antes solo se limpia el error del campo.
      setErrores((previos) => {
        const siguientes = { ...previos }
        const mensaje = intentado ? validar(c, nuevos) : null
        if (mensaje) siguientes[c] = mensaje
        else delete siguientes[c]
        return siguientes
      })
    }
  }

  const enviar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (ocupado) return
    const formulario = evento.currentTarget

    setIntentado(true)
    setErrorGeneral(null)
    setAvisoGoogle(null)
    setCorreoRegistrado(false)

    const nuevos: Errores = {}
    for (const campo of CAMPOS) {
      const mensaje = validar(campo, valores)
      if (mensaje) nuevos[campo] = mensaje
    }
    setErrores(nuevos)
    if (Object.keys(nuevos).length > 0) {
      enfocarPrimerError(formulario)
      return
    }

    setEnviando(true)
    try {
      await registrar(valores)
      // Con la cuenta creada y la sesión iniciada, la ruta de invitados lleva al panel.
    } catch (err) {
      setEnviando(false)
      const delServidor: Errores = {}

      if (err instanceof ApiError && err.codigo === CODIGO_USERNAME_OCUPADO) {
        delServidor.username = 'Ese nombre de usuario ya está en uso. Prueba con otro.'
      } else if (err instanceof ApiError && err.codigo === CODIGO_CORREO_OCUPADO) {
        delServidor.correo = 'Este correo ya está registrado.'
        setCorreoRegistrado(true)
      } else if (err instanceof ApiError && err.campos) {
        for (const [claveApi, mensaje] of Object.entries(err.campos)) {
          const campo = CAMPO_DE_API[claveApi]
          if (campo) delServidor[campo] = mensaje
        }
      }

      if (Object.keys(delServidor).length > 0) {
        setErrores(delServidor)
        enfocarPrimerError(formulario)
      } else {
        setErrorGeneral(err instanceof Error ? err.message : 'No pudimos crear tu cuenta. Inténtalo de nuevo.')
      }
    }
  }

  const entrarConGoogle = async () => {
    if (ocupado) return
    setEnviandoGoogle(true)
    setErrorGeneral(null)
    setAvisoGoogle(null)
    try {
      await iniciarConGoogle()
    } catch (err) {
      if (err instanceof ErrorAuth && err.tipo === 'cancelado') {
        setAvisoGoogle('Cerraste el acceso de Google. Puedes intentarlo de nuevo o completar el formulario.')
      } else {
        setErrorGeneral(err instanceof Error ? err.message : 'No pudimos iniciar sesión con Google.')
      }
    } finally {
      setEnviandoGoogle(false)
    }
  }

  const volverAlRegistro = () => {
    setErrores({})
    setErrorGeneral(null)
    setAvisoGoogle(null)
    setCorreoRegistrado(false)
    setIntentado(false)
  }

  return (
    <TarjetaAuth
      titulo={conErrores ? 'Revisa tus datos' : 'Crea tu cuenta'}
      subtitulo={conErrores ? 'Conservamos los datos que ingresaste.' : 'Tu próxima sesión de estudio empieza aquí.'}
    >
      {avisoGoogle && <Alerta tipo="aviso">{avisoGoogle}</Alerta>}
      {errorGeneral && <Alerta tipo="error">{errorGeneral}</Alerta>}

      <form onSubmit={enviar} noValidate className="flex flex-col gap-3.5">
        {/* Nombres y Apellidos en una sola fila en escritorio */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <CampoTexto
            id="nombres"
            etiqueta="Nombres"
            autoComplete="given-name"
            valor={valores.nombres}
            onChange={(v) => cambiar('nombres', v)}
            error={errores.nombres}
            maxLength={60}
          />
          <CampoTexto
            id="apellidos"
            etiqueta="Apellidos"
            autoComplete="family-name"
            valor={valores.apellidos}
            onChange={(v) => cambiar('apellidos', v)}
            error={errores.apellidos}
            maxLength={60}
          />
        </div>

        <CampoTexto
          id="username"
          etiqueta="Nombre de usuario"
          autoComplete="username"
          valor={valores.username}
          onChange={(v) => cambiar('username', v)}
          error={errores.username}
          maxLength={20}
        />

        <SelectorAvatar
          valor={valores.avatar}
          onChange={(id) => cambiar('avatar', id)}
          iniciales={iniciales(valores.nombres, valores.apellidos)}
        />

        <CampoTexto
          id="correo"
          etiqueta="Correo institucional"
          tipo="email"
          inputMode="email"
          autoComplete="email"
          valor={valores.correo}
          onChange={(v) => cambiar('correo', v)}
          error={errores.correo}
          extra={
            correoRegistrado ? (
              <Link to="/ingreso" className="w-fit rounded text-sm font-semibold text-acento underline underline-offset-4">
                Ir a iniciar sesión
              </Link>
            ) : null
          }
        />

        <CampoTexto
          id="contrasena"
          etiqueta="Contraseña"
          tipo="password"
          autoComplete="new-password"
          valor={valores.contrasena}
          onChange={(v) => cambiar('contrasena', v)}
          error={errores.contrasena}
          ayuda={errores.contrasena ? undefined : REGLA_CONTRASENA}
        />

        <div className="flex flex-col gap-2.5 pt-1">
          <Boton type="submit" cargando={enviando} disabled={enviandoGoogle}>
            {enviando ? 'Creando tu cuenta…' : conErrores ? 'Corregir datos' : 'Crear cuenta'}
          </Boton>

          {!conErrores && (
            <>
              <div className="flex items-center gap-3 text-xs text-texto-suave">
                <span className="h-px flex-1 bg-borde" />
                <span>o regístrate con Google</span>
                <span className="h-px flex-1 bg-borde" />
              </div>

              <Boton
                variante="google"
                cargando={enviandoGoogle}
                disabled={enviando}
                onClick={() => void entrarConGoogle()}
              >
                {!enviandoGoogle && <IconoGoogle />}
                {enviandoGoogle ? 'Abriendo Google…' : 'Registrarme con Google'}
              </Boton>
            </>
          )}
        </div>
        <p role="status" className="sr-only">
          {enviando ? 'Creando tu cuenta…' : enviandoGoogle ? 'Abriendo Google…' : ''}
        </p>
      </form>

      <div className="flex flex-col gap-1 border-t border-borde pt-5">
        {conErrores ? (
          <Boton variante="texto" onClick={volverAlRegistro}>
            Volver al registro
          </Boton>
        ) : (
          <>
            <p className="text-sm text-texto-suave">¿Ya tienes una cuenta?</p>
            <Boton variante="texto" to="/ingreso">
              Iniciar sesión
            </Boton>
          </>
        )}
      </div>
    </TarjetaAuth>
  )
}

export default Registro