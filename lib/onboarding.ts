/**
 * Bienvenida paso a paso antes del Dashboard (pedido del dueño, docs/404): entre crear la cuenta
 * y el Dashboard, /bienvenida invita a traer los ingredientes (paso 1 de 2) y las recetas (paso 2
 * de 2), para que el Dashboard ya llegue con datos. Se puede saltar en cualquier momento.
 *
 * Reglas (del dueño):
 * - La bienvenida puede retomarse sin receta real; la política de segunda oportunidad está en
 *   lib/welcome-eligibility.ts. Una decisión nueva o una finalización histórica la cierra.
 * - `user_metadata.gm_onboarding` persiste la decisión en todos los dispositivos. Reiniciar el
 *   tutorial no modifica esa marca.
 * - Nunca a un invitado del equipo (tiene su recorrido por permisos, docs/263).
 */
export const ONBOARDING_KEY = "gm_onboarding"

export const WELCOME_DECISION_VERSION = "2026-12-30-v2"
export type OnboardingState = { status: "skipped" | "done"; at: string; version?: string }

export function onboardingState(userMetadata: Record<string, unknown> | null | undefined): OnboardingState | undefined {
  const raw = userMetadata?.[ONBOARDING_KEY]
  if (!raw || typeof raw !== "object") return undefined
  const { status, at, version } = raw as { status?: unknown; at?: unknown; version?: unknown }
  if (status !== "skipped" && status !== "done") return undefined
  return { status, at: typeof at === "string" ? at : "", ...(version !== undefined ? { version: typeof version === "string" ? version : "invalid" } : {}) }
}

/** En qué paso va quien está en la bienvenida, para la barra de las páginas que abre. */
export const ONBOARDING_ACTIVE_KEY = "gm_onboarding_active"
const ONBOARDING_SCOPE_KEY = "gm_onboarding_scope"
const ONBOARDING_ACCOUNT_KEY = "gm_onboarding_account"

export type OnboardingStep = 1 | 2

export function readOnboardingActive(userId?: string): OnboardingStep | null {
  if (typeof window === "undefined") return null
  try {
    if (!userId || window.sessionStorage.getItem(ONBOARDING_ACCOUNT_KEY) !== userId) return null
    const v = window.sessionStorage.getItem(ONBOARDING_ACTIVE_KEY)
    return v === "1" ? 1 : v === "2" ? 2 : null
  } catch {
    return null
  }
}

export function readOnboardingScope(): string | null {
  try { return typeof window === "undefined" ? null : window.sessionStorage.getItem(ONBOARDING_SCOPE_KEY) } catch { return null }
}

export function matchesWelcomeScope(businessId?: string | null): boolean {
  return (businessId && businessId !== "main" ? businessId : null) === readOnboardingScope()
}

export function withWelcomeBusiness(href: string, businessId?: string | null): string {
  if (!businessId || businessId === "main") return href
  return `${href}${href.includes("?") ? "&" : "?"}business=${encodeURIComponent(businessId)}`
}

export function setOnboardingActive(step: OnboardingStep | null, businessId?: string | null, userId?: string): void {
  if (typeof window === "undefined") return
  try {
    if (step && userId) {
      window.sessionStorage.setItem(ONBOARDING_ACCOUNT_KEY, userId)
      window.sessionStorage.setItem(ONBOARDING_ACTIVE_KEY, String(step))
      if (businessId && businessId !== "main") window.sessionStorage.setItem(ONBOARDING_SCOPE_KEY, businessId)
      else window.sessionStorage.removeItem(ONBOARDING_SCOPE_KEY)
    } else {
      window.sessionStorage.removeItem(ONBOARDING_ACTIVE_KEY)
      window.sessionStorage.removeItem(ONBOARDING_SCOPE_KEY)
      window.sessionStorage.removeItem(ONBOARDING_ACCOUNT_KEY)
    }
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
  void saveOnboardingState("done", userId)
}

/** Guarda una decisión versionada y su respaldo de eventos; si falta red, nunca bloquea al usuario. */
export async function saveOnboardingState(status: OnboardingState["status"], userId: string, skippedAt?: "hello" | OnboardingStep): Promise<void> {
  // El servidor valida la sesión y guarda metadata + evento de respaldo. Evitamos escribir
  // desde un cliente que pudiera haber cambiado de cuenta mientras se abre/cierra el tutorial.
  const record = async () => {
    try { await fetch("/api/account/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true, body: JSON.stringify({ userId, event: status === "done" ? "v2:done" : skippedAt ? `v2:skipped:${skippedAt}` : "v2:skipped" }) }) } catch { /* sin red */ }
  }
  // No retener la salida si el proveedor no responde; la petición sigue en segundo plano.
  let timeout: ReturnType<typeof setTimeout> | undefined
  try { await Promise.race([record(), new Promise<void>(resolve => { timeout = setTimeout(resolve, 3000) })]) }
  finally { if (timeout) clearTimeout(timeout) }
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

export const onboardingCheckedKey = (userId: string) => `gm_onboarding_checked:${WELCOME_DECISION_VERSION}:${userId}`

/** Anota un paso de la bienvenida para /admin (docs/408); en segundo plano, nunca bloquea. */
export function trackWelcome(event: import("@/lib/welcome-metrics").WelcomeEvent, userId?: string): void {
  if (typeof window === "undefined" || !userId) return
  try {
    fetch("/api/account/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ event, userId }),
    }).catch(() => {})
  } catch {
    // La medición nunca rompe la bienvenida.
  }
}
