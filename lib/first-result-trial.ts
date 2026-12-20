/**
 * Prueba después del primer resultado (docs/457, decisión del dueño): cuenta gratis →
 * ingredientes → primera receta con costo → 14 días del plan más adecuado, sin tarjeta y sin
 * cobro automático; al terminar vuelve a Foodie sola (vencimiento de `plan_expires_at`).
 * Una sola vez por cuenta y nunca a quien ya tuvo un mes gratis (fundadoras o referidos).
 */
export const TRIAL_DAYS = 14

/** Con mesas, el POS profesional (Sous Chef); si no, Chef de Partie (inventario, compras, POS Express). */
export function trialPlanFor(tables: boolean): "sous-chef" | "chef-de-partie" {
  return tables ? "sous-chef" : "chef-de-partie"
}

export interface TrialInput {
  now: number
  planSlug: string | null
  hasSubscription: boolean
  /** Recetas propias con costo (sin las de ejemplo). */
  costedRecipes: number
  /** `app_metadata` de la cuenta. */
  meta: Record<string, unknown>
  /** Su forma de vender incluye mesas. */
  tables: boolean
}

export type TrialDecision = { eligible: true; planSlug: string; expiresAt: string } | { eligible: false }

export function trialDecision(input: TrialInput): TrialDecision {
  const m = input.meta || {}
  if (m.trial_grant || m.founder_grant || m.referral) return { eligible: false }
  if (input.hasSubscription || (input.planSlug && input.planSlug !== "foodie")) return { eligible: false }
  if (input.costedRecipes < 1) return { eligible: false }
  return { eligible: true, planSlug: trialPlanFor(input.tables), expiresAt: new Date(input.now + TRIAL_DAYS * 86_400_000).toISOString() }
}
