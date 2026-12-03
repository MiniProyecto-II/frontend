import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RANURAS, type PistasLocales, type Ranura } from '../services/mallaWebRTC'
import type { EstadoMedios } from '../services/webrtcSenal'

/**
 * Micrófono, cámara y pantalla del usuario (TS-03).
 *
 * - Cada medio se pide por separado y solo cuando el usuario lo activa: si niega uno, los demás,
 *   la sala y el chat siguen funcionando (y la videollamada sigue recibiendo a los demás).
 * - Micrófono: la primera vez se pide permiso; después silenciar solo pone track.enabled = false.
 * - Cámara y pantalla: apagar detiene la pista (se apaga la luz de la cámara) y la quita del envío.
 * - Si el usuario deja de compartir desde el botón del navegador, o se desconecta un dispositivo,
 *   la pista termina ("ended") y el estado se actualiza solo.
 * - Al desmontar, o con detenerTodo(), se detienen todas las pistas.
 * - Salir con un permiso pendiente (US-12 · FE-07): detenerTodo() abre una nueva «generación».
 *   Si getUserMedia se resuelve después, la pista se detiene en el acto y nunca se usa
 *   (la luz de la cámara se apaga), aunque el componente siga montado (sala eliminada,
 *   reconexión fallida). Tras detenerTodo() se puede volver a pedir sin esperar a esa respuesta.
 */

export type EstadoPermiso =
  | 'sin-pedir'
  | 'pidiendo'
  | 'concedido'
  | 'denegado'
  | 'cancelado'
  | 'no-disponible'
  | 'en-uso'
  | 'no-soportado'
  | 'error'

export interface ResultadoMediosLocales {
  pistas: PistasLocales
  medios: EstadoMedios
  permisos: Record<Ranura, EstadoPermiso>
  /** Mensaje para el usuario del último problema con cada medio. */
  errores: Record<Ranura, string | null>
  /** Flujos para la vista previa local (el video local se muestra silenciado). */
  flujoCamara: MediaStream | null
  flujoPantalla: MediaStream | null
  /** true si el navegador permite compartir pantalla (no lo permiten la mayoría de los celulares). */
  puedeCompartirPantalla: boolean
  /**
   * Las tres devuelven el resultado de pedir el medio (p. ej. 'concedido', 'denegado', 'en-uso')
   * o null si no se pidió nada: apagar, silenciar, petición ya en curso o anulada al salir.
   * Sirve para mostrar el diálogo de error solo cuando el usuario activó el medio (US-12).
   */
  alternarMicrofono: () => Promise<EstadoPermiso | null>
  alternarCamara: () => Promise<EstadoPermiso | null>
  alternarPantalla: () => Promise<EstadoPermiso | null>
  detenerTodo: () => void
}

const NOMBRE: Record<Ranura, string> = { audio: 'el micrófono', camara: 'la cámara', pantalla: 'la pantalla' }

const RESTRICCIONES_AUDIO: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
}

// Resolución moderada: en una malla de 4 cada uno envía su video 3 veces.
const RESTRICCIONES_CAMARA: MediaTrackConstraints = {
  width: { ideal: 640 },
  height: { ideal: 360 },
  frameRate: { ideal: 24, max: 30 },
}

function hayMediaDevices(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

function soportaPantalla(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
}

/** Traduce el error de getUserMedia / getDisplayMedia a un estado y un mensaje. */
function interpretarError(ranura: Ranura, error: unknown): { permiso: EstadoPermiso; mensaje: string } {
  const nombre = error instanceof DOMException || error instanceof Error ? error.name : ''
  const medio = NOMBRE[ranura]
  switch (nombre) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      if (ranura === 'pantalla') {
        // Cerrar el selector de pantalla también llega como NotAllowedError.
        return { permiso: 'cancelado', mensaje: 'No se compartió la pantalla.' }
      }
      return {
        permiso: 'denegado',
        mensaje: `No diste permiso para usar ${medio}. Puedes activarlo desde el candado de la barra de direcciones y volver a intentarlo.`,
      }
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return { permiso: 'no-disponible', mensaje: `No encontramos ${medio} en este dispositivo.` }
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return { permiso: 'en-uso', mensaje: `No pudimos usar ${medio}: puede estar en uso por otra aplicación.` }
    case 'SecurityError':
      return { permiso: 'no-soportado', mensaje: `El navegador bloqueó ${medio}. La página debe abrirse con https.` }
    default:
      return { permiso: 'error', mensaje: `No pudimos activar ${medio}. Inténtalo de nuevo.` }
  }
}

export function useMediosLocales(): ResultadoMediosLocales {
  const [pistas, setPistas] = useState<PistasLocales>({ audio: null, camara: null, pantalla: null })
  const [micActivo, setMicActivo] = useState(false)
  const [permisos, setPermisos] = useState<Record<Ranura, EstadoPermiso>>({
    audio: 'sin-pedir',
    camara: 'sin-pedir',
    pantalla: 'sin-pedir',
  })
  const [errores, setErrores] = useState<Record<Ranura, string | null>>({
    audio: null,
    camara: null,
    pantalla: null,
  })

  // Copias del último estado, para los avisos de la Permissions API (que llegan fuera de React).
  const permisosRef = useRef(permisos)
  const erroresRef = useRef(errores)
  useEffect(() => {
    permisosRef.current = permisos
    erroresRef.current = errores
  })

  // Copia síncrona para limpiar al desmontar y evitar dobles peticiones.
  const pistasRef = useRef<PistasLocales>({ audio: null, camara: null, pantalla: null })
  // Generación de la petición pendiente de cada medio (null = ninguna).
  const pidiendoRef = useRef<Record<Ranura, number | null>>({ audio: null, camara: null, pantalla: null })
  // Se incrementa en detenerTodo(): las peticiones de generaciones anteriores quedan anuladas.
  const generacionRef = useRef(0)
  const montadoRef = useRef(false)

  const fijarPermiso = useCallback((ranura: Ranura, permiso: EstadoPermiso, mensaje: string | null = null) => {
    setPermisos((anteriores) => (anteriores[ranura] === permiso ? anteriores : { ...anteriores, [ranura]: permiso }))
    setErrores((anteriores) => (anteriores[ranura] === mensaje ? anteriores : { ...anteriores, [ranura]: mensaje }))
  }, [])

  /** Quita una pista: deja de escuchar "ended", la detiene y la saca del estado. */
  const quitarPista = useCallback((ranura: Ranura) => {
    const pista = pistasRef.current[ranura]
    if (!pista) return
    pista.onended = null
    pista.stop()
    pistasRef.current = { ...pistasRef.current, [ranura]: null }
    if (montadoRef.current) {
      setPistas(pistasRef.current)
      if (ranura === 'audio') setMicActivo(false)
    }
  }, [])

  const ponerPista = useCallback((ranura: Ranura, pista: MediaStreamTrack) => {
    // Termina sola si el usuario deja de compartir desde el navegador o se desconecta el dispositivo.
    pista.onended = () => {
      if (pistasRef.current[ranura] !== pista) return
      quitarPista(ranura)
      if (ranura === 'pantalla') fijarPermiso('pantalla', 'concedido', null)
      else fijarPermiso(ranura, 'no-disponible', `Se desconectó ${NOMBRE[ranura]}.`)
    }
    pistasRef.current = { ...pistasRef.current, [ranura]: pista }
    setPistas(pistasRef.current)
  }, [fijarPermiso, quitarPista])

  /**
   * Pide una pista nueva. pista es null si falló (el error ya queda en el estado);
   * permiso es el resultado, o null si no se pidió (ya en curso) o quedó anulada.
   */
  const pedir = useCallback(async (ranura: Ranura): Promise<{ pista: MediaStreamTrack | null; permiso: EstadoPermiso | null }> => {
    if (pidiendoRef.current[ranura] === generacionRef.current) return { pista: null, permiso: null }
    const esPantalla = ranura === 'pantalla'
    if (esPantalla ? !soportaPantalla() : !hayMediaDevices()) {
      fijarPermiso(ranura, 'no-soportado', esPantalla
        ? 'Este navegador no permite compartir pantalla.'
        : `Este navegador no permite usar ${NOMBRE[ranura]}. Abre la página con https en un navegador actualizado.`)
      return { pista: null, permiso: 'no-soportado' }
    }
    const generacion = generacionRef.current
    pidiendoRef.current[ranura] = generacion
    // Anulada (se salió mientras el navegador preguntaba) o el componente ya no existe.
    const anulada = () => !montadoRef.current || generacion !== generacionRef.current
    // Una petición anulada solo actualiza el estado si no empezó otra más nueva del mismo medio.
    const sinPeticionNueva = () => montadoRef.current && pidiendoRef.current[ranura] === generacion
    fijarPermiso(ranura, 'pidiendo')
    try {
      const flujo = esPantalla
        ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false })
        : await navigator.mediaDevices.getUserMedia(
          ranura === 'audio' ? { audio: RESTRICCIONES_AUDIO } : { video: RESTRICCIONES_CAMARA },
        )
      const [pista] = ranura === 'audio' ? flujo.getAudioTracks() : flujo.getVideoTracks()
      // Si llegaron pistas de más, o la petición quedó anulada, se detienen todas.
      const descartar = anulada()
      for (const sobrante of flujo.getTracks()) if (sobrante !== pista || descartar) sobrante.stop()
      if (descartar) {
        // El permiso sí se concedió, pero la pista no se usa.
        if (sinPeticionNueva()) fijarPermiso(ranura, 'concedido')
        return { pista: null, permiso: null }
      }
      if (!pista) {
        fijarPermiso(ranura, 'error', `No pudimos activar ${NOMBRE[ranura]}. Inténtalo de nuevo.`)
        return { pista: null, permiso: 'error' }
      }
      if ('contentHint' in pista) pista.contentHint = ranura === 'audio' ? 'speech' : esPantalla ? 'detail' : 'motion'
      fijarPermiso(ranura, 'concedido')
      return { pista, permiso: 'concedido' }
    } catch (error) {
      if (anulada()) {
        // Ya se salió: no se muestra un error de algo que el usuario dejó atrás.
        if (sinPeticionNueva()) fijarPermiso(ranura, 'sin-pedir')
        return { pista: null, permiso: null }
      }
      const { permiso, mensaje } = interpretarError(ranura, error)
      fijarPermiso(ranura, permiso, mensaje)
      return { pista: null, permiso }
    } finally {
      if (pidiendoRef.current[ranura] === generacion) pidiendoRef.current[ranura] = null
    }
  }, [fijarPermiso])

  const alternarMicrofono = useCallback(async () => {
    const actual = pistasRef.current.audio
    if (actual && actual.readyState === 'live') {
      // Ya hay micrófono: silenciar / activar sin volver a pedir permiso.
      actual.enabled = !actual.enabled
      setMicActivo(actual.enabled)
      return null
    }
    const { pista, permiso } = await pedir('audio')
    if (pista) {
      pista.enabled = true
      ponerPista('audio', pista)
      setMicActivo(true)
    }
    return permiso
  }, [pedir, ponerPista])

  const alternarCamara = useCallback(async () => {
    if (pistasRef.current.camara) {
      quitarPista('camara')
      return null
    }
    const { pista, permiso } = await pedir('camara')
    if (pista) ponerPista('camara', pista)
    return permiso
  }, [pedir, ponerPista, quitarPista])

  const alternarPantalla = useCallback(async () => {
    if (pistasRef.current.pantalla) {
      quitarPista('pantalla')
      return null
    }
    const { pista, permiso } = await pedir('pantalla')
    if (pista) ponerPista('pantalla', pista)
    return permiso
  }, [pedir, ponerPista, quitarPista])

  const detenerTodo = useCallback(() => {
    // Anula las peticiones pendientes: si el navegador responde después, se detienen solas.
    generacionRef.current += 1
    quitarPista('audio')
    quitarPista('camara')
    quitarPista('pantalla')
    if (montadoRef.current) {
      setPermisos((anteriores) => {
        const pendientes = RANURAS.filter((ranura) => anteriores[ranura] === 'pidiendo')
        if (pendientes.length === 0) return anteriores
        const nuevos = { ...anteriores }
        for (const ranura of pendientes) nuevos[ranura] = 'sin-pedir'
        return nuevos
      })
    }
  }, [quitarPista])

  // Al desmontar (incluido el doble montaje de StrictMode) se detiene todo.
  useEffect(() => {
    montadoRef.current = true
    return () => {
      montadoRef.current = false
      generacionRef.current += 1
      for (const pista of Object.values(pistasRef.current)) {
        if (!pista) continue
        pista.onended = null
        pista.stop()
      }
      pistasRef.current = { audio: null, camara: null, pantalla: null }
    }
  }, [])

  // Estado previo del permiso (si el navegador lo informa): evita pedir en vano lo ya bloqueado y
  // permite saltar el diálogo previo si ya está concedido. Sin Permissions API, o si el navegador
  // no admite consultar ese permiso (p. ej. la cámara en Firefox), no pasa nada: el estado se
  // conoce al pedirlo y un rechazo de getUserMedia también queda como 'denegado'.
  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.permissions?.query !== 'function') return
    let activo = true
    const consultas: Array<{ estado: PermissionStatus; alCambiar: () => void }> = []
    const pares: Array<[Ranura, string]> = [['audio', 'microphone'], ['camara', 'camera']]
    for (const [ranura, nombre] of pares) {
      let consulta: Promise<PermissionStatus>
      try {
        consulta = navigator.permissions.query({ name: nombre as PermissionName })
      } catch {
        continue // Algunos navegadores lanzan en lugar de rechazar la promesa.
      }
      consulta
        .then((estado) => {
          if (!activo) return
          const aplicar = () => {
            if (estado.state === 'denied') {
              fijarPermiso(ranura, 'denegado', `El permiso para usar ${NOMBRE[ranura]} está bloqueado. Puedes activarlo desde el candado de la barra de direcciones.`)
              return
            }
            const anterior = permisosRef.current[ranura]
            if (anterior === 'pidiendo') return
            // granted: ya concedido (se salta el diálogo previo). prompt: se volverá a preguntar.
            const nuevo: EstadoPermiso = estado.state === 'granted'
              ? (anterior === 'sin-pedir' || anterior === 'denegado' ? 'concedido' : anterior)
              : (anterior === 'denegado' ? 'sin-pedir' : anterior)
            // Si lo vuelven a permitir desde el navegador, se limpia el aviso de bloqueo.
            if (nuevo !== anterior) fijarPermiso(ranura, nuevo, anterior === 'denegado' ? null : erroresRef.current[ranura])
          }
          aplicar()
          estado.addEventListener('change', aplicar)
          consultas.push({ estado, alCambiar: aplicar })
        })
        .catch(() => { /* Sin soporte para consultar este permiso: se sabrá al pedirlo. */ })
    }
    return () => {
      activo = false
      for (const { estado, alCambiar } of consultas) estado.removeEventListener('change', alCambiar)
    }
  }, [fijarPermiso])

  const flujoCamara = useMemo(() => (pistas.camara ? new MediaStream([pistas.camara]) : null), [pistas.camara])
  const flujoPantalla = useMemo(() => (pistas.pantalla ? new MediaStream([pistas.pantalla]) : null), [pistas.pantalla])

  const medios = useMemo<EstadoMedios>(() => ({
    audio: !!pistas.audio && micActivo,
    video: !!pistas.camara,
    screen: !!pistas.pantalla,
  }), [pistas.audio, pistas.camara, pistas.pantalla, micActivo])

  return {
    pistas,
    medios,
    permisos,
    errores,
    flujoCamara,
    flujoPantalla,
    puedeCompartirPantalla: soportaPantalla(),
    alternarMicrofono,
    alternarCamara,
    alternarPantalla,
    detenerTodo,
  }
}
