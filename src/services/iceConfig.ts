/**
 * Configuración ICE (STUN/TURN) para las RTCPeerConnection de la sala (TS-03).
 *
 * Origen, en este orden (ver elegirConfiguracionIce):
 * 1. iceServers del ack de join-room: el servidor los lee de sus variables ICE_*.
 * 2. Respaldo: variables de entorno del build, si el servidor no entrega ninguno.
 * 3. Nada: lista vacía y una advertencia en consola. No hay servidores por defecto.
 *
 * No hay servidores ni credenciales en el código. Variables de respaldo:
 * - VITE_STUN_URLS: lista separada por comas (stun: o stuns:).
 * - VITE_TURN_URL: una o varias URL separadas por comas (turn: o turns:).
 * - VITE_TURN_USERNAME y VITE_TURN_CREDENTIAL: credenciales del TURN.
 *
 * Las variables VITE_* quedan dentro del bundle público. Las credenciales TURN se cargan
 * en Vercel o en .env.local (ignorado por git), nunca en .env.example ni en .env.production.
 */

export interface VariablesIce {
  VITE_STUN_URLS?: string
  VITE_TURN_URL?: string
  VITE_TURN_USERNAME?: string
  VITE_TURN_CREDENTIAL?: string
}

export interface DiagnosticoIce {
  /** Hay al menos un servidor STUN válido. */
  hayStun: boolean
  /** Hay al menos un servidor TURN válido con usuario y credencial. */
  hayTurn: boolean
  /** Problemas de configuración, para la consola de desarrollo. Nunca incluyen credenciales. */
  advertencias: string[]
}

export interface ConfiguracionIce {
  configuracion: RTCConfiguration
  diagnostico: DiagnosticoIce
}

const ESQUEMAS_STUN = ['stun:', 'stuns:']
const ESQUEMAS_TURN = ['turn:', 'turns:']
const OPCIONES_BASE: RTCConfiguration = { bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' }

/** Separa una lista por comas, quita espacios y descarta vacíos y duplicados. */
function separarUrls(valor: string | undefined): string[] {
  if (!valor) return []
  return [...new Set(valor.split(',').map((url) => url.trim()).filter(Boolean))]
}

function tieneEsquema(url: string, esquemas: string[]): boolean {
  const minuscula = url.toLowerCase()
  return esquemas.some((esquema) => minuscula.startsWith(esquema) && minuscula.length > esquema.length)
}

/** Construye la configuración a partir de un objeto de variables. Función pura (sin efectos). */
export function construirConfiguracionIce(variables: VariablesIce): ConfiguracionIce {
  const advertencias: string[] = []
  const iceServers: RTCIceServer[] = []

  const stun = separarUrls(variables.VITE_STUN_URLS)
  const stunValidas = stun.filter((url) => tieneEsquema(url, ESQUEMAS_STUN))
  for (const url of stun) {
    if (!stunValidas.includes(url)) {
      advertencias.push(`VITE_STUN_URLS: se ignora "${url}" porque no empieza por stun: o stuns:.`)
    }
  }
  if (stunValidas.length > 0) iceServers.push({ urls: stunValidas })

  const turn = separarUrls(variables.VITE_TURN_URL)
  const turnValidas = turn.filter((url) => tieneEsquema(url, ESQUEMAS_TURN))
  for (const url of turn) {
    if (!turnValidas.includes(url)) {
      advertencias.push(`VITE_TURN_URL: se ignora "${url}" porque no empieza por turn: o turns:.`)
    }
  }
  const usuario = variables.VITE_TURN_USERNAME?.trim() ?? ''
  const credencial = variables.VITE_TURN_CREDENTIAL?.trim() ?? ''
  let hayTurn = false
  if (turnValidas.length > 0) {
    if (usuario && credencial) {
      iceServers.push({ urls: turnValidas, username: usuario, credential: credencial })
      hayTurn = true
    } else {
      advertencias.push('VITE_TURN_URL está definida, pero faltan VITE_TURN_USERNAME o VITE_TURN_CREDENTIAL; se ignora el TURN.')
    }
  } else if (usuario || credencial) {
    advertencias.push('Hay usuario o credencial TURN, pero VITE_TURN_URL no tiene una URL válida; se ignoran.')
  }

  if (iceServers.length === 0) {
    advertencias.push('No hay servidores STUN ni TURN: solo conectarán equipos de la misma red local.')
  } else if (!hayTurn) {
    advertencias.push('Sin TURN: dispositivos en redes distintas (p. ej. datos móviles) pueden no conectar.')
  }

  return {
    configuracion: { ...OPCIONES_BASE, iceServers },
    diagnostico: { hayStun: stunValidas.length > 0, hayTurn, advertencias },
  }
}

export type OrigenIce = 'servidor' | 'variables' | 'ninguno'

export interface ConfiguracionElegida {
  configuracion: RTCConfiguration
  origen: OrigenIce
}

/**
 * Elige los servidores ICE de la malla: los del servidor si trae alguno; si no, las VITE_*;
 * si tampoco hay, una lista vacía con advertencia (solo conectarán equipos de la misma red).
 * Las advertencias nunca incluyen URLs ni credenciales.
 */
export function elegirConfiguracionIce(
  delServidor: RTCIceServer[] | null,
  respaldo: ConfiguracionIce = obtenerConfiguracionIce(),
): ConfiguracionElegida {
  if (delServidor && delServidor.length > 0) {
    return { configuracion: { ...OPCIONES_BASE, iceServers: delServidor }, origen: 'servidor' }
  }
  const variables = respaldo.configuracion.iceServers ?? []
  if (variables.length > 0) {
    return { configuracion: { ...OPCIONES_BASE, iceServers: variables }, origen: 'variables' }
  }
  console.warn('[ICE] Ni el servidor ni las variables VITE_* tienen servidores STUN/TURN: solo conectarán equipos de la misma red.')
  return { configuracion: { ...OPCIONES_BASE, iceServers: [] }, origen: 'ninguno' }
}

let enCache: ConfiguracionIce | null = null

/** Configuración ICE de respaldo (VITE_*), leída una sola vez de import.meta.env. */
export function obtenerConfiguracionIce(): ConfiguracionIce {
  if (!enCache) {
    enCache = construirConfiguracionIce({
      VITE_STUN_URLS: import.meta.env.VITE_STUN_URLS,
      VITE_TURN_URL: import.meta.env.VITE_TURN_URL,
      VITE_TURN_USERNAME: import.meta.env.VITE_TURN_USERNAME,
      VITE_TURN_CREDENTIAL: import.meta.env.VITE_TURN_CREDENTIAL,
    })
    if (import.meta.env.DEV) {
      for (const aviso of enCache.diagnostico.advertencias) console.warn(`[ICE] ${aviso}`)
    }
  }
  return enCache
}
