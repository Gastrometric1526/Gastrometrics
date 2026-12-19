/**
 * Un solo turno para todo lo que sale solo en pantalla (pedido del dueño, docs/436): «no quiero
 * que estén apareciendo uno tras otro de golpe». Antes cada ventana esperaba a que se cerrara la
 * anterior y salía enseguida: cerrar una era la señal para la siguiente.
 *
 * Tres clases:
 * - «important»: cobro, plan que cambió o que vence. Espera su turno y deja 1 minuto desde lo último.
 * - «offer»: novedades, anuncios, módulos nuevos, invitaciones, preguntas y reseñas. Una cada 2
 *   días entre TODAS (novedades, además, una por semana; todas quedan en Notificaciones).
 * - «tip»: tutoriales de página y pistas que se abren solos. 10 minutos desde lo último y, si la
 *   persona cerró algo sin querer verlo (X, «Ahora no», «Saltar»), nada hasta 12 horas después.
 *
 * Lo que abre la persona (un botón, «Ver el tutorial», «Reiniciar tutorial», un enlace) no pasa
 * por aquí. Una ventana nueva que salga sola DEBE pedir turno con claimAttention y avisar al
 * cerrarse con attentionClosed (lib/attention.test.ts lo revisa).
 */

export type AttentionKind = "important" | "offer" | "tip"

export const IMPORTANT_GAP_MS = 60_000
export const TIP_GAP_MS = 10 * 60_000
export const DISMISS_QUIET_MS = 12 * 3_600_000
export const OFFER_EVERY_MS = 48 * 3_600_000
export const NEWS_EVERY_MS = 7 * 24 * 3_600_000

export interface AttentionState {
  /** Última vez que salió o se cerró algo solo. */
  lastAt?: number
  lastOfferAt?: number
  lastNewsAt?: number
  /** Última vez que la persona cerró algo sin querer verlo. */
  dismissedAt?: number
}

/** ¿Ya pasó el descanso? (pura). Una hora futura (reloj cambiado) no bloquea para siempre. */
export function attentionRested(state: AttentionState, kind: AttentionKind, now: number, opts: { news?: boolean } = {}): boolean {
  const since = (at: number | undefined) => (at === undefined || at > now ? Infinity : now - at)
  if (kind === "important") return since(state.lastAt) >= IMPORTANT_GAP_MS
  if (since(state.lastAt) < TIP_GAP_MS || since(state.dismissedAt) < DISMISS_QUIET_MS) return false
  if (kind === "tip") return true
  if (since(state.lastOfferAt) < OFFER_EVERY_MS) return false
  return !opts.news || since(state.lastNewsAt) >= NEWS_EVERY_MS
}

export function attentionShown(state: AttentionState, kind: AttentionKind, now: number, opts: { news?: boolean } = {}): AttentionState {
  return {
    ...state,
    lastAt: now,
    ...(kind === "offer" ? { lastOfferAt: now } : {}),
    ...(opts.news ? { lastNewsAt: now } : {}),
  }
}

const KEY = "gm_attention_v1"

export function readAttention(): AttentionState {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "{}")
    return v && typeof v === "object" ? v : {}
  } catch {
    return {}
  }
}

function write(state: AttentionState) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* sin almacenamiento: queda la marca en memoria de esta página */
  }
}

const BUSY = '[role="dialog"]:not([data-gm-page-tour]), [role="alertdialog"], [data-tour-overlay]'
/** Tarjeta del tutorial guiado a la vista (la píldora de «en pausa» no cuenta). */
const COACH = "[data-gm-page-tour]:not([data-journey-pill])"

/** ¿Hay algo abierto? Las importantes no esperan a la tarjeta del tutorial guiado, que se aparta sola. */
export function screenBusy(kind: AttentionKind): boolean {
  if (document.querySelector(BUSY)) return true
  return kind !== "important" && !!document.querySelector(COACH)
}

// Turno dado que todavía no se ha pintado: dos ventanas no pueden salir en el mismo instante.
let claimedAt = 0

/**
 * Pide turno justo antes de abrir. «granted»: se abre ya (queda anotado). «busy»: hay otra cosa
 * en pantalla, se puede volver a preguntar. «resting»: hoy no; se intenta en otra visita.
 */
export function claimAttention(kind: AttentionKind, opts: { news?: boolean; ignoreScreen?: boolean } = {}): "granted" | "busy" | "resting" {
  const now = Date.now()
  const state = readAttention()
  if (!attentionRested(state, kind, now, opts)) return "resting"
  if ((claimedAt && now - claimedAt < 2000 && now >= claimedAt) || (!opts.ignoreScreen && screenBusy(kind))) return "busy"
  claimedAt = now
  write(attentionShown(state, kind, now, opts))
  return "granted"
}

/** Al cerrarse algo que salió solo. `dismissed`: lo cerró sin querer verlo. */
export function attentionClosed(dismissed: boolean): void {
  const now = Date.now()
  const state = readAttention()
  write({ ...state, lastAt: now, ...(dismissed ? { dismissedAt: now } : {}) })
}

/** Solo pruebas. */
export function resetAttentionForTests(): void {
  claimedAt = 0
}
