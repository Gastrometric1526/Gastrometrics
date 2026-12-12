/**
 * Recorrido guiado empezando por importar (docs/395). El dueño: «los tutoriales y el sistema de
 * empezar importando se traba o se sobremontan o vuelven a empezar después de ya haber
 * importado algo». Con una cuenta nueva y el recorrido encendido:
 * - Ingredientes: elegir «Importar mi lista» → la ventana de importar queda sin tarjetas
 *   encima → al importar, una sola tarjeta «¡Tus ingredientes ya están!» → la Merma; al
 *   recargar no vuelve a preguntar cómo cargar los ingredientes.
 * - Ficha: «Importar mi receta» → Mis Recetas con la ventana de importar, sin «Ir a la Ficha»
 *   encima → al volver con la receta, no pregunta otra vez «¿Ya tienes la receta escrita?».
 * Corre contra el Supabase local (docs/357) con su propia cuenta, para empezar sin datos.
 */

import { createClient } from "@supabase/supabase-js"
import type { Browser, BrowserContext, Page } from "@playwright/test"
import { test, expect, localEnv, isLocal, signIn, collectErrors } from "./fixtures"
import { CHANGELOG } from "../../lib/changelog"
import es from "../../lib/i18n/locales/es"

test.describe.configure({ mode: "serial", retries: 0 })
test.skip(!isLocal(), "Solo contra el Supabase local de Docker.")

const env = localEnv()
const EMAIL = "e2e-recorrido@gastrometrics.test"
const PASSWORD = `e2e-recorrido-${Date.now()}`
const admin = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

/** Cuenta nueva y vacía (se rehace en cada corrida). */
async function freshAccount(): Promise<string> {
  const db = admin()
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 })
  const old = list?.users.find((u) => u.email === EMAIL)
  if (old) await db.auth.admin.deleteUser(old.id)
  const { data, error } = await db.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: "Recorrido de Prueba", gm_onboarding: { status: "skipped", at: "2026-12-12T00:00:00.000Z" } } })
  if (error || !data.user) throw error ?? new Error("sin cuenta")
  return data.user.id
}

/** Lo demás ya visto (Novedades, pistas, invitaciones); el recorrido, encendido una sola vez. */
async function journeyContext(browser: Browser, owner: string): Promise<BrowserContext> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" })
  await context.addInitScript(
    ({ owner, version }) => {
      try {
        if (!localStorage.getItem("gm_journey_v1")) localStorage.setItem("gm_journey_v1", JSON.stringify({ started: true, existing: false, skipped: false, done: ["welcome"] }))
        localStorage.setItem("gm_hints_off", "1")
        localStorage.setItem(`changelog_seen_${owner}`, version)
        localStorage.setItem(`gm_feedback_ask:${owner}`, JSON.stringify({ moments: {}, questions: {}, lastAskAt: Date.now() }))
        localStorage.setItem(`gm_invites:${owner}`, JSON.stringify({ allOff: true, offAt: 9e15 }))
        // Sin el mes de cocina fundadora a mitad de la prueba (su aviso trae otro tutorial).
        localStorage.setItem(`gm_founder_checked:${owner}`, "1")
      } catch {}
    },
    { owner, version: CHANGELOG[0].version },
  )
  return context
}

const coach = (page: Page) => page.locator("[data-gm-page-tour]")

/** Durante `ms`, la tarjeta nunca muestra `text` (p. ej. no vuelve a preguntar lo importado). */
async function neverShows(page: Page, text: string, ms: number, until?: string) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    expect(await coach(page).filter({ hasText: text }).count(), `no debía mostrarse «${text}»`).toBe(0)
    expect(await coach(page).count(), "nunca dos tarjetas a la vez").toBeLessThanOrEqual(1)
    if (until && (await coach(page).filter({ hasText: until }).count()) > 0) return
    await page.waitForTimeout(150)
  }
}

let ownerId = ""
let context: BrowserContext
let page: Page
let errors: string[] = []

test.beforeAll(async ({ browser }) => {
  ownerId = await freshAccount()
  context = await journeyContext(browser, ownerId)
  page = await context.newPage()
  errors = collectErrors(page)
  await signIn(page, EMAIL, PASSWORD)
})

test.afterAll(async () => {
  await context?.close()
  if (ownerId) await admin().auth.admin.deleteUser(ownerId)
})

test("importar ingredientes: avanza una sola vez, sin ventanas encimadas ni volver a preguntar", async () => {
  await page.goto("/ingredientes", { waitUntil: "networkidle" })
  await expect(coach(page)).toContainText(es.journey_ing_choose_title, { timeout: 20_000 })
  await coach(page).getByRole("button", { name: es.journey_ing_choose_import }).click()

  const dialog = page.locator('[data-journey="ing-import-dialog"]')
  await expect(dialog).toBeVisible()
  // La ventana de importar se explica sola: ninguna tarjeta del recorrido encima de sus botones.
  await page.waitForTimeout(800)
  await expect(coach(page)).toHaveCount(0)

  await dialog.locator("#ingredient-paste").fill("Tomate, 1 kg, 1.50\nAceite de oliva, 1 L, 8.90\nCebolla, 1 kg, 1.20\nHarina, 1 kg, 0.90")
  await dialog.getByRole("button", { name: es.ingredientes_paste_button }).click()
  await dialog.getByRole("button", { name: es.ingredientes_import_submit_button }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })

  // Una sola tarjeta: «¡Tus ingredientes ya están!», sin saltar directo a la merma.
  await expect(coach(page)).toContainText(es.journey_ing_import_done_title, { timeout: 15_000 })
  await expect(coach(page)).toHaveCount(1)
  await coach(page).getByRole("button", { name: new RegExp(`${es.tour_next}|${es.journey_continue}`) }).click()

  // Sigue a la merma una sola vez; nunca vuelve a «¿Cómo quieres cargar tus ingredientes?».
  await expect(coach(page)).toContainText(es.journey_merma_open_title, { timeout: 15_000 })
  await neverShows(page, es.journey_ing_choose_title, 2500)
  const done = await page.evaluate(() => JSON.parse(localStorage.getItem("gm_journey_v1") || "{}").done as string[])
  expect(done).toEqual(expect.arrayContaining(["ingredients-add", "ingredients-three"]))

  // Al recargar, tampoco.
  await page.reload({ waitUntil: "networkidle" })
  await expect(coach(page)).toContainText(es.journey_merma_open_title, { timeout: 20_000 })
  await neverShows(page, es.journey_ing_choose_title, 1500)
  expect(errors).toEqual([])
})

test("importar una receta desde la Ficha: sin «Ir a la Ficha» encima y sin volver a preguntar", async () => {
  // La merma ya se enseñó: la etapa siguiente es la Ficha.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("gm_journey_v1") || "{}")
    s.done = Array.from(new Set([...(s.done || []), "merma"]))
    localStorage.setItem("gm_journey_v1", JSON.stringify(s))
  })
  await page.goto("/ficha-tecnica", { waitUntil: "networkidle" })
  await expect(coach(page)).toContainText(es.journey_ficha_choose_title, { timeout: 20_000 })
  await coach(page).getByRole("button", { name: es.journey_ficha_choose_import }).click()

  await page.waitForURL(/\/mis-recetas/)
  const dialog = page.getByRole("dialog", { name: es.recipe_import_title })
  await expect(dialog).toBeVisible({ timeout: 15_000 })
  // Mientras importa: nada del recorrido encima de la ventana.
  await neverShows(page, es.journey_go_ficha_title, 1500)
  await expect(coach(page)).toHaveCount(0)
  // Primero se elige cómo traerla (docs/412): pegando el texto.
  await dialog.getByRole("button", { name: new RegExp(es.recipe_import_menu_text) }).click()

  await dialog.locator("textarea").fill("Salsa de tomate\nRinde: 4 porciones\n\nIngredientes:\n- 500 g de Tomate\n- 50 ml de Aceite de oliva\n- 100 g de Cebolla\n\nPreparación:\n1. Picar.\n2. Cocinar 20 minutos.")
  await dialog.getByRole("button", { name: es.recipe_import_analyze }).click()
  await dialog.getByRole("button", { name: es.recipe_import_confirm }).click()

  // De vuelta en la Ficha con la receta: pasa a revisarla, sin preguntar otra vez si importar.
  await page.waitForURL(/\/ficha-tecnica/, { timeout: 30_000 })
  await neverShows(page, es.journey_ficha_choose_title, 8000, es.journey_ficha_sub_title)
  await expect(coach(page)).toContainText(es.journey_ficha_sub_title, { timeout: 10_000 })
  await expect(coach(page)).toHaveCount(1)
  expect(errors).toEqual([])
})
