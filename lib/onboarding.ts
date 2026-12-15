/**
 * Bienvenida paso a paso antes del Dashboard (pedido del dueño, docs/404): entre crear la cuenta
 * y el Dashboard, /bienvenida invita a traer los ingredientes (paso 1 de 2) y las recetas (paso 2
 * de 2), para que el Dashboard ya llegue con datos. Se puede saltar en cualquier momento.
 *
 * Reglas (del dueño):
 * - Sale a las cuentas nuevas y a las que ya existen sin ingredientes ni recetas propias (los de
 *   ejemplo no cuentan), la próxima vez que entren.
 * - Si tocaron «Saltar», o la terminaron, no vuelve nunca (`user_metadata.gm_onboarding`, vale en
 *   cualquier aparato). Reiniciar el tutorial no la trae: es otra marca.
 * - Nunca a un invitado del equipo (tiene su recorrido por permisos, docs/263).
 */
import { isExampleIngredientName, isExampleRecipeName } from "@/lib/example-seed"

export const ONBOARDING_KEY = "gm_onboarding"

export type OnboardingState = { status: "skipped" | "done"; at: string }

export function onboardingState(userMetadata: Record<string, unknown> | null | undefined): OnboardingState | undefined {
  const raw = userMetadata?.[ONBOARDING_KEY]
  if (!raw || typeof raw !== "object") return undefined
  const { status, at } = raw as { status?: unknown; at?: unknown }
  if (status !== "skipped" && status !== "done") return undefined
  return { status, at: typeof at === "string" ? at : "" }
}

export function welcomeDue(input: {
  state: OnboardingState | undefined
  member: boolean
  ingredients: { name?: string | null }[]
  recipes: { name?: string | null }[]
  businesses: number
}): boolean {
  if (input.state || input.member || input.businesses > 0) return false
  if (input.ingredients.some((i) => !isExampleIngredientName(i.name))) return false
  if (input.recipes.some((r) => !isExampleRecipeName(r.name))) return false
  return true
}

/** En qué paso va quien está en la bienvenida, para la barra de las páginas que abre. */
export const ONBOARDING_ACTIVE_KEY = "gm_onboarding_active"

export type OnboardingStep = 1 | 2

export function readOnboardingActive(): OnboardingStep | null {
  if (typeof window === "undefined") return null
  try {
    const v = window.sessionStorage.getItem(ONBOARDING_ACTIVE_KEY)
    return v === "1" ? 1 : v === "2" ? 2 : null
  } catch {
    return null
  }
}

export function setOnboardingActive(step: OnboardingStep | null): void {
  if (typeof window === "undefined") return
  try {
    if (step) window.sessionStorage.setItem(ONBOARDING_ACTIVE_KEY, String(step))
    else window.sessionStorage.removeItem(ONBOARDING_ACTIVE_KEY)
  } catch {
    // Sin sessionStorage la barra no sale; la bienvenida sigue funcionando.
  }
}

/**
 * Guardar la primera receta desde la bienvenida la da por terminada (docs/421): se quita la barra,
 * se anota en la cuenta y el Dashboard ya no vuelve a mandar a /bienvenida en esta sesión.
 */
export function finishOnboardingFromRecipe(userId: string): void {
  setOnboardingActive(null)
  try {
    window.sessionStorage.setItem(onboardingCheckedKey(userId), "1")
  } catch {}
  trackWelcome("done")
  void saveOnboardingState("done")
}

/** Guarda en la cuenta que la saltó o la terminó: no vuelve en ningún aparato. */
export async function saveOnboardingState(status: OnboardingState["status"]): Promise<void> {
  const { getSupabaseBrowserClient } = await import("@/lib/supabase/client")
  try {
    await getSupabaseBrowserClient().auth.updateUser({ data: { [ONBOARDING_KEY]: { status, at: new Date().toISOString() } } })
  } catch {
    /* sin conexión: la próxima vez la ruta lo vuelve a revisar */
  }
}

/** Ya se revisó en esta sesión del navegador (para no tapar el Dashboard cada vez). */
/**
 * En qué pantallas sale la barra de la bienvenida (`components/onboarding-bar.tsx`). La Ficha Técnica no
 * (docs/413): la barra tapaba «Guardar receta» y su «Siguiente» salía sin guardar la receta importada.
 * Al guardar, la Ficha lleva a Mis Recetas, donde la barra vuelve con «Siguiente».
 */
const ONBOARDING_BAR_ROUTES: Record<OnboardingStep, string[]> = { 1: ["/ingredientes"], 2: ["/mis-recetas"] }

export function onboardingBarStep(active: OnboardingStep | null, pathname: string): OnboardingStep | null {
  if (!active) return null
  return ONBOARDING_BAR_ROUTES[active].some((r) => pathname === r || pathname.startsWith(r + "/")) ? active : null
}

export const onboardingCheckedKey = (userId: string) => `gm_onboarding_checked:${userId}`

/** Anota un paso de la bienvenida para /admin (docs/408); en segundo plano, nunca bloquea. */
export function trackWelcome(event: import("@/lib/welcome-metrics").WelcomeEvent): void {
  if (typeof window === "undefined") return
  try {
    fetch("/api/account/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ event }),
    }).catch(() => {})
  } catch {
    // La medición nunca rompe la bienvenida.
  }
}
