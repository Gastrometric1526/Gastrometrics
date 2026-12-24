import { observeHydration } from "./hydration-diagnostics"
/**
 * Ayudantes de las pruebas locales de toda la app (docs/357). Solo corren contra el
 * Supabase local de Docker (.env.e2e.local, creado por e2e/local/setup-local.mjs).
 */

import fs from "node:fs"
import path from "node:path"
import { test as base, expect, type Page, type BrowserContext } from "@playwright/test"
import { CHANGELOG } from "../../lib/changelog"

const ROOT = path.resolve(__dirname, "..", "..")
export const AUTH_FILE = path.join(ROOT, "e2e", ".auth", "local-owner.json")

export function localEnv(): Record<string, string> {
  const file = path.join(ROOT, ".env.e2e.local")
  if (!fs.existsSync(file)) return {}
  return Object.fromEntries(
    fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  )
}

export const isLocal = () => localEnv().E2E_LOCAL === "1" && /^http:\/\/(127\.0\.0\.1|localhost)/.test(localEnv().NEXT_PUBLIC_SUPABASE_URL || "")
/** Screenshot project only: even a stale/incorrectly built bundle cannot contact
 * production Supabase, public APIs, or any third-party origin during sign-in. */
export async function restrictCaptureNetwork(context:BrowserContext){
  if(process.env.GM_CAPTURE_SCANNER_MANUALS!=="1"||!isLocal())throw Error("Capture network fence requires disposable local environment")
  const localBackend=new URL(localEnv().NEXT_PUBLIC_SUPABASE_URL)
  if(localBackend.protocol!=="http:"||!["localhost","127.0.0.1"].includes(localBackend.hostname)||localBackend.username||localBackend.password)throw Error("Invalid local capture backend")
  const allowed=new Set(["http://localhost:3100","http://127.0.0.1:3100",localBackend.origin])
  await context.route("**/*",route=>{
    let url:URL
    try{url=new URL(route.request().url())}catch{return route.abort("blockedbyclient")}
    return allowed.has(url.origin)?route.continue():route.abort("blockedbyclient")
  })
}


const PAGE_TOURS = [
  "ficha-tecnica", "ingredientes", "inventario", "mis-recetas", "menus", "mep", "estadisticas", "ventas", "salon",
  "ordenes-compra", "settings-dialog", "equipo", "mi-plan", "procesar-ordenes", "business-intro", "business-detail", "negocios",
]

/**
 * Tutoriales, pistas, Novedades y preguntas cortas, ya vistos: así no tapan lo que se prueba.
 * Los tutoriales tienen sus propias pruebas (lib/journey.test.ts, lib/tour-flows.test.ts).
 */
export async function quietOverlays(context: BrowserContext, ownerId: string) {
  await context.addInitScript(
    ({ tours, owner, version }) => {
      try {
        localStorage.setItem("gm_journey_v1", JSON.stringify({ started: true, existing: true, skipped: true, done: [] }))
        for (const t of tours) localStorage.setItem(`tour_completed_${t}`, "true")
        localStorage.setItem("onboarding_completed", "true")
        localStorage.setItem("gm_hints_off", "1")
        localStorage.setItem(`changelog_seen_${owner}`, version)
        localStorage.setItem(`gm_feedback_ask:${owner}`, JSON.stringify({ moments: {}, questions: {}, lastAskAt: Date.now() }))
        // Sin ventanas de invitación (docs/367).
        localStorage.setItem(`gm_invites:${owner}`, JSON.stringify({ allOff: true, offAt: 9e15 }))
        // Todos los módulos a la vista y sin la ventana «¡Desbloqueaste nuevos módulos!» (docs/145).
        const modules = ["/estadisticas", "/ventas", "/salon", "/inventario", "/menus", "/mep", "/menu-y-compras", "/equipo"]
        localStorage.setItem(`gm_module_reveal:${owner}`, JSON.stringify({ showAll: true, hiddenBefore: [], fresh: [], announced: modules }))
      } catch {}
      // Sin desplazamiento suave ni animaciones: si la página se mueve mientras Playwright
      // apunta, el clic cae en otro control (pasó con «Paso de menú» en la Ficha).
      // La hoja construida aplica el mismo estilo sin añadir un nodo a <html> antes
      // de que React hidrate. Esa mutación del fixture podía producir React #418.
      const sheet = new CSSStyleSheet()
      sheet.replaceSync("*,*::before,*::after{scroll-behavior:auto!important;transition:none!important;animation:none!important}")
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
    },
    { tours: PAGE_TOURS, owner: ownerId, version: CHANGELOG[0].version },
  )
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login")
  await page.locator("#email").fill(email)
  await page.locator("#password").fill(password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 })
}

/** Elige una opción de un selector de Radix y espera a que se cierre la lista. */
export async function chooseOption(page: Page, trigger: ReturnType<Page["locator"]>, option: string | RegExp) {
  // Con el mouse, Radix elige al bajar el botón y el «soltar» puede caer sobre el selector de
  // abajo y abrirlo: se elige con el teclado y después se cierra lo que haya quedado abierto.
  await trigger.click()
  const item = page.getByRole("option", { name: option }).first()
  await item.hover()
  await page.keyboard.press("Enter")
  await closeOpenSelects(page)
  await expect(trigger).toContainText(typeof option === "string" ? option : option)
}

/** Cierra con Escape cualquier lista de Radix abierta (no cambia su valor). */
export async function closeOpenSelects(page: Page) {
  const open = page.locator('[role="listbox"][data-state="open"]')
  for (let quiet = 0, i = 0; quiet < 2 && i < 20; i++) {
    await page.waitForTimeout(150)
    if ((await open.count()) > 0) {
      quiet = 0
      await page.keyboard.press("Escape")
    } else quiet++
  }
  await expect(open).toHaveCount(0)
}

/** Errores de la página o de la consola (sin el script de Vercel, que en local no existe). */
export function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror [${new URL(page.url()).pathname}]: ${e.message}\n${e.stack ?? ""}`))
  page.on("console", (m) => {
    if (m.type() !== "error") return
    const t = m.text()
    if (/_vercel\/insights|Failed to load resource|insights\/script/.test(t)) return
    errors.push(`console: ${t.startsWith("gm-hydration-audit ") || process.env.GM_HYDRATION_DEV === "1" ? t.slice(0, 30000) : t.slice(0, 300)}`)
  })
  return errors
}

export const test = base.extend<{ errors: string[] }>({
  context: async ({ context }, use) => {
    await quietOverlays(context, localEnv().E2E_OWNER_ID || "")
    if (process.env.GM_INTERACTION_AUDIT === "1" || process.env.GM_HYDRATION_DEV === "1") await observeHydration(context)
    await use(context)
  },
  errors: async ({ page }, use) => {
    await use(collectErrors(page))
  },
})

export { expect }
