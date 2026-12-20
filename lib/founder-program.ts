/**
 * Programa "100 cocinas fundadoras", automático (docs/158) — pedido del dueño: las
 * primeras 100 cuentas (contando las que ya existían) reciben Chef Ejecutivo gratis por
 * un mes, sin escribir FUNDADOR por mensaje. Un minuto después de crear la cuenta, el
 * sistema le cambia el plan como lo haría el panel de /admin (mismo correo y mismo aviso
 * en el Dashboard), y avisa al dueño. Se puede cambiar o quitar después desde /admin.
 *
 * Aquí está la decisión pura (cubierta por pruebas); la parte con base de datos vive en
 * lib/services/founder-grant.ts.
 */

export const FOUNDER_PROGRAM = {
  /** La cuenta número 100 es la última que lo recibe. */
  maxAccounts: 100,
  /** Solo cuentas creadas desde que existe el programa automático; las anteriores cuentan para el total, pero no lo reciben. */
  startsAt: "2026-10-11T00:00:00-06:00",
  planSlug: "chef-ejecutivo",
  durationDays: 30,
  /** Espera desde la creación de la cuenta antes de cambiar el plan. */
  delayMs: 60_000,
  /**
   * Pedido del dueño (docs/289): una fundadora que terminó sus 30 días sin haber creado al
   * menos estas recetas (subrecetas incluidas, también las que después mandó a la papelera)
   * deja de contar entre las 100, y su lugar pasa a la siguiente cuenta.
   */
  minRecipesToKeepSeat: 5,
  /**
   * Precio de fundadora para siempre (decisión del dueño, docs/454): quien conserva su lugar paga
   * 33.4 % menos en cualquier plan (Home Cook 9.99 USD). Nunca la liberada ni la revocada.
   */
  lifetimeDiscount: 0.334,
} as const

/**
 * Monto nuevo para una suscripción de fundadora que ya cobra, o null si no hay que tocarla: solo
 * baja al precio de fundadora, nunca sube (sin monto conocido, no se toca).
 */
export function founderReprice(listCents: number, currentCents: number | null): number | null {
  if (currentCents === null) return null
  const target = founderPriceCents(listCents)
  return currentCents > target ? target : null
}

/** Precio mensual con el descuento de fundadora, en centavos. */
export function founderPriceCents(listCents: number): number {
  return Math.round(listCents * (1 - FOUNDER_PROGRAM.lifetimeDiscount))
}

/** Fin del período fundador de una cuenta (fecha en que se le dio + 30 días). */
export function founderPeriodEnd(grantedAt: string): number {
  return new Date(grantedAt).getTime() + FOUNDER_PROGRAM.durationDays * 86_400_000
}

/**
 * ¿Liberó su lugar? Solo cuando ya terminó el período y creó menos de
 * `minRecipesToKeepSeat` recetas dentro de él. Mientras el período corre, siempre cuenta.
 */
export function founderSeatReleased(input: { grantedAt: string; recipesInPeriod: number; now: number }): boolean {
  if (input.now < founderPeriodEnd(input.grantedAt)) return false
  return input.recipesInPeriod < FOUNDER_PROGRAM.minRecipesToKeepSeat
}

export type FounderDecision =
  | { action: "grant"; expiresAt: string }
  | { action: "wait"; waitMs: number }
  | { action: "skip"; reason: "already_granted" | "before_program" | "over_limit" | "has_paid_plan" }

export function founderDecision(input: {
  accountCreatedAt: string
  /** Posición de la cuenta por fecha de creación (1 = la primera cuenta de la app). */
  ordinal: number
  now: number
  alreadyGranted: boolean
  currentPlanSlug: string | null
  hasStripeSubscription: boolean
}): FounderDecision {
  if (input.alreadyGranted) return { action: "skip", reason: "already_granted" }
  const created = new Date(input.accountCreatedAt).getTime()
  if (created < new Date(FOUNDER_PROGRAM.startsAt).getTime()) return { action: "skip", reason: "before_program" }
  if (input.ordinal > FOUNDER_PROGRAM.maxAccounts) return { action: "skip", reason: "over_limit" }
  // Quien ya paga (o eligió y pagó un plan al registrarse) no se toca.
  if (input.hasStripeSubscription || (input.currentPlanSlug && input.currentPlanSlug !== "foodie")) {
    return { action: "skip", reason: "has_paid_plan" }
  }
  const elapsed = input.now - created
  if (elapsed < FOUNDER_PROGRAM.delayMs) return { action: "wait", waitMs: FOUNDER_PROGRAM.delayMs - elapsed }
  return { action: "grant", expiresAt: new Date(input.now + FOUNDER_PROGRAM.durationDays * 86_400_000).toISOString() }
}

/**
 * Lo que guarda `app_metadata.founder_grant` (sin migración). `seat` lo pone la revisión
 * diaria («kept»/«released», docs/296) o el dueño al revocar desde /admin («revoked», docs/396).
 */
export type FounderGrantMeta = {
  at?: string
  ordinal?: number
  seat?: "kept" | "released" | "revoked"
  recipes?: number
  reviewed_at?: string
  revoked_at?: string
  revoked_by?: string
  /**
   * docs/457 (decisión del dueño): el precio de fundadora se conserva mientras la suscripción siga
   * activa sin interrupción. Cuando termina (cancelada o tras los reintentos de un cobro fallido),
   * se anota la fecha y vuelve el precio de lista.
   */
  price_lost_at?: string
}

export type FounderStatus = "active" | "to_review" | "kept" | "released" | "revoked" | "deleted"

/**
 * La cuenta pidió eliminarse (sus 30 días de gracia, docs/165). Pedido del dueño (docs/404): deja
 * de contar como fundadora y su lugar pasa a la siguiente cuenta, igual que en `accountOrdinal`.
 * La borrada del todo (por ella o desde /admin) ya no existe, así que tampoco cuenta. Se calcula
 * al leer, sin marca guardada: vale también para las que ya estaban así, y si reactiva su
 * cuenta vuelve a contar.
 */
export type FounderAccountState = { deleted?: boolean }

/** En qué está una fundadora: en sus 30 días, esperando la revisión diaria o ya resuelta. */
export function founderStatus(grant: FounderGrantMeta, now: number, account: FounderAccountState = {}): FounderStatus {
  if (grant.seat === "revoked") return grant.seat
  if (account.deleted) return "deleted"
  if (grant.seat) return grant.seat
  if (!grant.at) return "active"
  return now < founderPeriodEnd(grant.at) ? "active" : "to_review"
}

/**
 * ¿Ocupa uno de los 100 lugares? La misma regla que la posición de las cuentas nuevas
 * (`accountOrdinal`): revocada o liberada no; terminada sin revisar, según sus recetas.
 */
export function founderHoldsSeat(grant: FounderGrantMeta, recipesInPeriod: number, now: number, account: FounderAccountState = {}): boolean {
  if (account.deleted) return false
  if (grant.seat === "revoked" || grant.seat === "released") return false
  if (grant.seat === "kept" || !grant.at) return true
  return !founderSeatReleased({ grantedAt: grant.at, recipesInPeriod, now })
}

/**
 * ¿Paga precio de fundadora? Conservó su lugar, o ya creó las recetas que lo aseguran (al programar
 * el pago antes de que termine su mes). Nunca liberada, revocada ni con la eliminación pedida.
 */
export function founderDiscountEligible(grant: FounderGrantMeta, recipesInPeriod: number, account: FounderAccountState = {}): boolean {
  if (!grant.at || account.deleted) return false
  if (grant.seat === "revoked" || grant.seat === "released") return false
  if (grant.price_lost_at) return false
  return grant.seat === "kept" || recipesInPeriod >= FOUNDER_PROGRAM.minRecipesToKeepSeat
}

/**
 * Revocar desde /admin (pedido del dueño, docs/396): deja de contar entre las 100 al momento y
 * su lugar pasa a la siguiente cuenta. Su plan NO cambia: conserva Chef Ejecutivo hasta el fin de
 * sus 30 días. Queda revisada, para que la tarea diaria no la vuelva a evaluar. Devuelve null si
 * no hay lugar que liberar (nunca fue fundadora, ya revocada o ya lo liberó).
 */
export function revokedFounderGrant(grant: FounderGrantMeta, now: number, by: string): FounderGrantMeta | null {
  if (!grant.at || grant.seat === "revoked" || grant.seat === "released") return null
  const iso = new Date(now).toISOString()
  return { ...grant, seat: "revoked", revoked_at: iso, revoked_by: by, reviewed_at: grant.reviewed_at ?? iso }
}
