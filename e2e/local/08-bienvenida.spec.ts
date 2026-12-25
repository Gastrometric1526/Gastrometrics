/**
 * Bienvenida paso a paso antes del Dashboard (pedido del dueño, docs/404), con una cuenta vacía:
 * - Al entrar, el Dashboard no se ve: va directo a /bienvenida.
 * - Paso 1 → Ingredientes con la ventana de importar y la barra «Paso 1 de 2»; al importar,
 *   «Siguiente» lleva al paso 2; el paso 2 dice cuántos ingredientes ya tiene.
 * - «Ir al Dashboard» la termina; al volver al Dashboard (otra sesión) no vuelve a salir.
 * - Otra cuenta vacía que toca «Saltar» tampoco la vuelve a ver.
 * Corre contra el Supabase local (docs/357) con sus propias cuentas.
 */

import { createClient } from "@supabase/supabase-js"
import type { Browser, BrowserContext, Page } from "@playwright/test"
import { test, expect, localEnv, isLocal, signIn, collectErrors } from "./fixtures"
import { CHANGELOG } from "../../lib/changelog"
import es from "../../lib/i18n/locales/es"

test.describe.configure({ mode: "serial", retries: 0 })
test.skip(!isLocal(), "Solo contra el Supabase local de Docker.")

const env = localEnv()
const admin = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

async function freshAccount(email: string, password: string): Promise<string> {
  const db = admin()
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 })
  const old = list?.users.find((u) => u.email === email)
  if (old) await db.auth.admin.deleteUser(old.id)
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Bienvenida Prueba" } })
  if (error || !data.user) throw error ?? new Error("sin cuenta")
  return data.user.id
}

/** Lo demás ya visto (Novedades, pistas, invitaciones, fundadoras), para ver solo la bienvenida. */
async function quietContext(browser: Browser, owner: string): Promise<BrowserContext> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" })
  await context.addInitScript(
    ({ owner, version }) => {
      try {
        localStorage.setItem("gm_hints_off", "1")
        localStorage.setItem(`changelog_seen_${owner}`, version)
        localStorage.setItem(`gm_feedback_ask:${owner}`, JSON.stringify({ moments: {}, questions: {}, lastAskAt: Date.now() }))
        localStorage.setItem(`gm_invites:${owner}`, JSON.stringify({ allOff: true, offAt: 9e15 }))
        localStorage.setItem(`gm_founder_checked:${owner}`, "1")
      } catch {}
    },
    { owner, version: CHANGELOG[0].version },
  )
  return context
}

const ids: string[] = []
test.afterAll(async () => {
  for (const id of ids) await admin().auth.admin.deleteUser(id)
})

test("cuenta vacía: bienvenida antes del Dashboard, importar en el paso 1 y no vuelve al terminar", async ({ browser }) => {
  const email = "e2e-bienvenida@gastrometrics.test"
  const password = `e2e-bienvenida-${Date.now()}`
  const owner = await freshAccount(email, password)
  ids.push(owner)
  const context = await quietContext(browser, owner)
  const page: Page = await context.newPage()
  const errors = collectErrors(page)
  await signIn(page, email, password)

  await page.goto("/dashboard")
  await page.waitForURL(/\/bienvenida/, { timeout: 30_000 })
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Bienvenida")
  await page.getByRole("button", { name: es.welcome_start }).click()

  await expect(page.getByRole("heading", { name: es.welcome_step1_title })).toBeVisible()
  // docs/412: la importación se abre aquí mismo, sin cambiar de pantalla.
  await page.getByRole("button", { name: es.welcome_step1_import }).click()
  const dialog = page.locator('[data-journey="ing-import-dialog"]')
  await expect(dialog).toBeVisible({ timeout: 20_000 })
  expect(new URL(page.url()).pathname).toBe("/bienvenida")
  await dialog.locator("#ingredient-paste").fill("Tomate, 1 kg, 1.50\nCebolla, 1 kg, 1.20")
  await dialog.getByRole("button", { name: es.ingredientes_paste_button }).click()
  await dialog.getByRole("button", { name: es.ingredientes_import_submit_button }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
  // docs/413: pasa solo al paso de recetas y confirma lo importado (no vuelve al paso 1).
  await page.waitForURL(/paso=2/, { timeout: 20_000 })
  await expect(page.getByRole("heading", { name: es.welcome_step2_title })).toBeVisible()
  await expect(page.getByTestId("welcome-imported")).toHaveText(es.welcome_imported_ingredients.replace("{n}", "2"))
  // Sin el recorrido guiado encima mientras se está en la bienvenida.
  await expect(page.locator("[data-gm-page-tour]")).toHaveCount(0)
  // Recetas: también aquí mismo, primero el menú de formas de importar (docs/412).
  await page.getByRole("button", { name: es.welcome_step2_import }).click()
  const recipeDialog = page.getByRole("dialog", { name: es.recipe_import_title })
  await expect(recipeDialog.getByTestId("recipe-import-menu")).toBeVisible({ timeout: 20_000 })
  expect(new URL(page.url()).pathname).toBe("/bienvenida")
  await recipeDialog.getByRole("button", { name: new RegExp(es.recipe_import_menu_text) }).click()
  await expect(recipeDialog.locator("textarea")).toBeVisible()
  await recipeDialog.getByRole("button", { name: es.recipe_import_menu_back }).click()
  await expect(recipeDialog.getByTestId("recipe-import-menu")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(recipeDialog).toBeHidden()
  await page.getByRole("button", { name: es.welcome_step2_none }).click()
  await expect(page.getByRole("heading", { name: es.welcome_done_title })).toBeVisible()
  await expect(page.getByText(es.welcome_done_desc.replace("{ingredients}", "2").replace("{recipes}", "0"))).toBeVisible()
  await page.getByRole("button", { name: es.welcome_go_dashboard }).click()
  await page.waitForURL(/\/dashboard/)

  // docs/427: el recorrido empieza solo y, como ya importó, no le pide cargar ingredientes.
  const card = page.locator("[data-gm-page-tour]")
  await expect(card.getByRole("heading", { name: es.journey_welcome_imported_title })).toBeVisible({ timeout: 20_000 })
  // docs/436: lo que sigue no sale enseguida; espera en la píldora hasta que la persona la toca.
  await card.getByTestId("journey-skip-part").click()
  await page.locator("[data-journey-pill]").click()
  await expect(card).toBeVisible()
  await expect(card).not.toContainText(es.journey_go_ingredients_title)
  await expect(card.getByTestId("journey-skip")).toBeVisible()

  // Otra sesión del navegador: el Dashboard sale directo, sin volver a la bienvenida.
  await page.evaluate(() => sessionStorage.clear())
  await page.goto("/dashboard", { waitUntil: "networkidle" })
  await page.waitForTimeout(1500)
  expect(new URL(page.url()).pathname).toBe("/dashboard")
  expect(errors).toEqual([])
  await context.close()
})

test("cuenta vacía que toca «Saltar»: no la vuelve a ver aunque siga sin datos", async ({ browser }) => {
  const email = "e2e-bienvenida-saltar@gastrometrics.test"
  const password = `e2e-saltar-${Date.now()}`
  const owner = await freshAccount(email, password)
  ids.push(owner)
  const context = await quietContext(browser, owner)
  const page = await context.newPage()
  await signIn(page, email, password)

  await page.goto("/dashboard")
  await page.waitForURL(/\/bienvenida/, { timeout: 30_000 })
  await page.getByRole("button", { name: es.welcome_skip }).first().click()
  await page.waitForURL(/\/dashboard/)

  // El usuario acaba de pulsar «Saltar». No se le abre otra ventana automáticamente.
  // El recorrido completo sigue disponible por voluntad propia en Ayuda.
  const card = page.locator("[data-gm-page-tour]")
  await expect(card).toHaveCount(0)
  await page.waitForTimeout(1500)
  await expect(card).toHaveCount(0)
  // Tampoco reaparece en una recarga, aun sin ninguna marca de tour completado.
  await page.goto("/dashboard", { waitUntil: "networkidle" })
  await page.waitForTimeout(1500)
  expect(new URL(page.url()).pathname).toBe("/dashboard")
  await expect(card).toHaveCount(0)
  await page.locator("[data-support-fab]").click()
  await page.getByRole("button",{name:es.journey_start,exact:true}).click()
  await expect(card.getByTestId("journey-skip-part")).toBeVisible({ timeout: 20_000 })
  await card.getByTestId("journey-skip-part").click()
  await page.locator("[data-journey-pill]").click()
  await expect(card).toContainText(es.journey_go_ingredients_title)
  // La Ficha, la primera vez, ofrece importar la receta aunque no siga el tutorial.
  await page.goto("/ficha-tecnica", { waitUntil: "networkidle" })
  await expect(page.getByTestId("ficha-import-offer")).toBeVisible()

  await page.evaluate(() => sessionStorage.clear())
  await page.goto("/dashboard", { waitUntil: "networkidle" })
  await page.waitForTimeout(1500)
  expect(new URL(page.url()).pathname).toBe("/dashboard")
  // Entrar a /bienvenida a mano tampoco la muestra: va al Dashboard.
  await page.goto("/bienvenida")
  await page.waitForURL(/\/dashboard/, { timeout: 15_000 })
  await context.close()
})

test("cuenta que importa ingredientes y luego toca «Saltar»: conserva datos sin otro tutorial automático", async ({ browser }) => {
  const email = "e2e-bienvenida-saltar-importada@gastrometrics.test"
  const password = `e2e-saltar-importada-${Date.now()}`
  const owner = await freshAccount(email, password)
  ids.push(owner)
  const context = await quietContext(browser, owner)
  const page = await context.newPage()
  const errors = collectErrors(page)
  await signIn(page, email, password)
  await page.goto("/dashboard")
  await page.waitForURL(/\/bienvenida/, { timeout: 30_000 })
  await page.getByRole("button", { name: es.welcome_start }).click()
  await page.getByRole("button", { name: es.welcome_step1_import }).click()
  const dialog = page.locator('[data-journey="ing-import-dialog"]')
  await expect(dialog).toBeVisible({ timeout: 20_000 })
  await dialog.locator("#ingredient-paste").fill("Tomate parcial, 1 kg, 1.50")
  await dialog.getByRole("button", { name: es.ingredientes_paste_button }).click()
  await dialog.getByRole("button", { name: es.ingredientes_import_submit_button }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
  await page.waitForURL(/paso=2/, { timeout: 20_000 })
  await expect(page.getByTestId("welcome-imported")).toHaveText(es.welcome_imported_ingredients.replace("{n}", "1"))
  await page.getByRole("button", { name: es.welcome_skip }).first().click()
  await page.waitForURL(/\/dashboard/)
  const card = page.locator("[data-gm-page-tour]")
  await page.waitForTimeout(1500)
  await expect(card).toHaveCount(0)
  // El ingrediente confirmado sigue existiendo; el salto solo cambia la ayuda.
  await page.goto("/ingredientes", { waitUntil: "networkidle" })
  await expect(page.getByText("Tomate parcial", { exact: true }).first()).toBeVisible()
  await expect(card).toHaveCount(0)
  await page.goto("/dashboard", { waitUntil: "networkidle" })
  await page.waitForTimeout(1500)
  await expect(card).toHaveCount(0)
  await page.locator("[data-support-fab]").click()
  await page.getByRole("button", { name: es.journey_start, exact: true }).click()
  await expect(card.getByTestId("journey-skip-part")).toBeVisible({ timeout: 20_000 })
  expect(errors).toEqual([])
  await context.close()
})

test("cuenta vacía: «Costear una receta en 3 minutos» guarda ingredientes y receta con su precio (docs/453)", async ({ browser }) => {
  const email = "e2e-bienvenida-receta@gastrometrics.test"
  const password = `e2e-receta-${Date.now()}`
  const owner = await freshAccount(email, password)
  ids.push(owner)
  const context = await quietContext(browser, owner)
  const page = await context.newPage()
  await signIn(page, email, password)
  await page.goto("/bienvenida?paso=2")
  await page.getByRole("button", { name: es.quick_recipe_open }).click()
  const form = page.getByTestId("quick-recipe")
  await form.locator("#quick-name").fill("Pastel de prueba")
  await form.locator("#quick-portions").fill("8")
  for (const [field, value] of [["name", "Harina de prueba"], ["bought", "1"], ["paid", "40"], ["used", "500"]]) await form.locator(`#quick-1-${field}`).fill(value)
  // 500 g de 1 kg a 40 = 20; ÷ 8 = 2.50 por porción.
  await expect(form.getByTestId("quick-result")).toContainText("2.50")
  await form.getByRole("button", { name: es.quick_recipe_save }).click()
  await expect(page.getByText(es.welcome_done_desc.replace("{ingredients}", "1").replace("{recipes}", "1"))).toBeVisible({ timeout: 20_000 })
  await context.close()
})
