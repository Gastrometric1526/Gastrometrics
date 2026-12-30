import { isExampleRecipeName } from "@/lib/example-seed"
import type { OnboardingState } from "@/lib/onboarding"

/** Cohorte existente al solicitar la segunda oportunidad (30-12-2026, 15:52 UTC).
 * Una fecha incierta o posterior nunca invalida una negativa de la persona.
 */
export const WELCOME_REOFFER_CUTOFF = "2026-12-30T15:52:00.000Z"
export const WELCOME_TERMINAL_EVENTS = ["welcome:done", "welcome:skipped:hello", "welcome:skipped:1", "welcome:skipped:2", "welcome:v2:done", "welcome:v2:skipped", "welcome:v2:skipped:hello", "welcome:v2:skipped:1", "welcome:v2:skipped:2"] as const
export type WelcomeTerminalEvent = { event_name: string; created_at: string }
const beforeCutoff = (date: string | null | undefined) => typeof date === "string" && Number.isFinite(Date.parse(date)) && Date.parse(date) < Date.parse(WELCOME_REOFFER_CUTOFF)

/** Solo una decisión histórica, sin versión nueva, puede abrirse de nuevo. Una marca
 * desconocida de otra versión se respeta, igual que una fecha no verificable. */
export function terminalWelcomeClosed(state: OnboardingState | undefined, createdAt: string | undefined, history: WelcomeTerminalEvent[], enabled = true): boolean {
  if (state?.status === "done" || history.some(e => e.event_name === "welcome:done" || e.event_name === "welcome:v2:done" || e.event_name === "welcome:v2:skipped" || e.event_name.startsWith("welcome:v2:skipped:"))) return true
  const skips = history.filter(e => /^welcome:skipped:(hello|1|2)$/.test(e.event_name))
  if (state?.status !== "skipped" && skips.length === 0) return false
  if (!enabled || !beforeCutoff(createdAt)) return true
  if (state?.status === "skipped" && (state.version !== undefined || !beforeCutoff(state.at))) return true
  return skips.some(e => !beforeCutoff(e.created_at))
}

/** No se confunde una carga parcial de ingredientes (ni las muestras) con una receta real.
 * Las pruebas/operaciones existentes y cualquier receta propia, incluso una subreceta,
 * evitan abrir un onboarding que ya no corresponde a una cocina que trabaja. */
export function eligibleWelcome(input: { state?: OnboardingState; createdAt?: string; history: WelcomeTerminalEvent[]; member: boolean; recipes: { name?: string | null }[]; operational: boolean; enabled: boolean; ownBusinessCount: number; hasIngredients: boolean }): boolean {
  if (terminalWelcomeClosed(input.state, input.createdAt, input.history, input.enabled) || input.member || input.recipes.some(r => !isExampleRecipeName(r.name)) || input.operational) return false
  return input.enabled || (!input.hasIngredients && input.ownBusinessCount === 0)
}

export type WelcomeBusiness = { id: string; name: string; created_at: string }
export type WelcomeTarget = { businessId: string | null; businessName: string | null; hasIngredients: boolean }
/** No traslada ni crea ningún dato: se retoma el espacio personal si contiene ingredientes,
 * si no el negocio activo más antiguo con ingredientes; sin ellos, el más antiguo activo.
 * Nunca se propone un negocio bloqueado ni de otro usuario. */
export function chooseWelcomeTarget(businesses: WelcomeBusiness[], ingredientScopes: ReadonlySet<string | null>, locked: ReadonlySet<string>): WelcomeTarget {
  if (ingredientScopes.has(null)) return { businessId: null, businessName: null, hasIngredients: true }
  const active = businesses.filter(b => !locked.has(b.id)).sort((a,b) => Date.parse(a.created_at)-Date.parse(b.created_at) || a.id.localeCompare(b.id))
  const selected = active.find(b => ingredientScopes.has(b.id)) ?? active[0]
  return selected ? { businessId: selected.id, businessName: selected.name, hasIngredients: ingredientScopes.has(selected.id) } : { businessId: null, businessName: null, hasIngredients: false }
}
