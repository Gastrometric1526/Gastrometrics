/** Genuine normal-state app captures on a disposable local Supabase.
 * Every screenshot requires real seeded records, the expected locale, exact
 * route/UI-state assertions, decoded images, no visible tour or horizontal
 * overflow. A dedicated account per locale prevents cross-scope reuse.
 * No DOM insertion, mock API, production login or generated artwork.
 */
import path from "node:path"
import fs from "node:fs"
import { createHash, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { test, expect, type BrowserContext, type Page } from "@playwright/test"
import { quietOverlays, localEnv, signIn, collectErrors } from "../../e2e/local/fixtures"
import { expectNoHorizontalOverflow } from "../../e2e/helpers"
import { CURRENT_LEGAL_VERSION } from "../../lib/legal"
import es from "../../lib/i18n/locales/es"
import en from "../../lib/i18n/locales/en"
import da from "../../lib/i18n/locales/da"
import fr from "../../lib/i18n/locales/fr"
import pt from "../../lib/i18n/locales/pt"
import zh from "../../lib/i18n/locales/zh"
import { buildDemo } from "../scripts/landing-demo-data.mjs"

const texts = { es, en, da, fr, pt, zh }
type Locale = keyof typeof texts
const LANGS = Object.keys(texts) as Locale[]
const ROOT = path.resolve(__dirname, "../..")
const OUT = path.join(ROOT, "test-results", "public-landing-baseline-captures")
const APP = "http://localhost:3100"
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex")
const safeLocal = (raw: string | undefined) => {
  try {
    const u = new URL(raw || "")
    return u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname) &&
      !u.username && !u.password && u.pathname === "/" && !u.search && !u.hash
  } catch { return false }
}
function guard() {
  const env = localEnv()
  if (process.env.GM_CAPTURE_LANDING_BASELINE !== "1" || env.E2E_LOCAL !== "1" ||
      !safeLocal(env.NEXT_PUBLIC_SUPABASE_URL) || process.env.NEXT_PUBLIC_SUPABASE_URL !== env.NEXT_PUBLIC_SUPABASE_URL ||
      env.E2E_EMAIL !== "e2e@gastrometrics.test" || !env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.E2E_BASE_URL || process.env.RESEND_API_KEY || process.env.STRIPE_SECRET_KEY) {
    throw new Error("Public capture requires the isolated test backend, dummy accounts and no email/payment keys")
  }
  return env
}
async function fence(context: BrowserContext, backend: string) {
  const allowed = new Set([APP, new URL(backend).origin])
  await context.route("**/*", route => {
    try { return allowed.has(new URL(route.request().url()).origin) ? route.continue() : route.abort("blockedbyclient") }
    catch { return route.abort("blockedbyclient") }
  })
}
type Row = Record<string, unknown> & { id: string; owner_id: string; data?: Record<string, unknown> }
type Seed = { currency: string; tables: Record<string, Row[]> }
type Screen = {
  id: string
  route: string
  pathname: string
  marker: string
  fixtureText?: string
  tab?: string
  scroll?: string
  importDialog?: boolean
}
type Entry = {
  file: string
  sourceSha: string
  fixtureId: string
  locale: Locale
  screen: string
  page: string
  expectedMarker: string
  selectedTab?: string
  viewport: { width: number; height: number }
  navRegion?: { x: number; y: number; width: number; height: number }
  sha256: string
  bytes: number
  result: "verified-state"
}

function remap(value: unknown, fixture: string, owner: string): unknown {
  if (typeof value === "string") {
    if (value.startsWith("demo-")) return fixture + value.slice(4)
    if (value === "main::floor" || value === "main::staff") return "main:" + owner + value.slice(4)
    return value
  }
  if (Array.isArray(value)) return value.map(v => remap(v, fixture, owner))
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remap(v, fixture, owner)]))
  return value
}
async function seed(admin: ReturnType<typeof createClient>, locale: Locale, owner: string, fixture: string) {
  const source = buildDemo(locale, owner) as unknown as Seed
  const demo = remap(source, fixture, owner) as Seed
  // The old screenshot fixture emulated reads, and thus included one extra
  // inventory column and fake team identities. Select the actual persisted
  // schema explicitly; all other domain data remains the same curated demo.
  for (const table of ["ingredients", "recipes", "menus", "inventory_items", "inventory_snapshots", "purchase_orders", "sales_imports", "pos_data"]) {
    const rows = demo.tables[table].map(row => {
      if (table === "inventory_items") {
        const { created_at: _extra, ...valid } = row
        return valid
      }
      if (table === "pos_data" && row.kind === "order") {
        // Persisted order model never stores dish cost (may be viewed by staff).
        const data = row.data!
        return { ...row, data: { ...data, items: (data.items as Record<string, unknown>[]).map(line => ({ ...line, unitCost: 0 })) } }
      }
      return row
    })
    expect(rows.length).toBeGreaterThan(0)
    const result = await admin.from(table).insert(rows)
    expect(result.error, "Seed actual table " + table).toBeNull()
    const verify = await admin.from(table).select("id", { count: "exact", head: true }).eq("owner_id", owner).is("business_id", null)
    expect(verify.error).toBeNull()
    expect(verify.count, "Scoped seed count " + table).toBe(rows.length)
  }
  return demo
}
function screens(demo: Seed, fixture: string): Screen[] {
  const recipe = demo.tables.recipes.find(row => row.id === fixture + "-recipe-burger")!
  const menu = demo.tables.menus.find(row => row.id === fixture + "-menu-lunch")!
  const ingredient = demo.tables.ingredients[0]
  const ruta = "/ficha-tecnica/" + recipe.id
  return [
    { id: "dashboard", route: "/dashboard", pathname: "/dashboard", marker: '[data-tour="dash-new-recipe"]', fixtureText: "Chef Demo" },
    { id: "ingredientes", route: "/ingredientes", pathname: "/ingredientes", marker: '[data-tour="ing-table"]', fixtureText: String(ingredient.name) },
    { id: "mis-recetas", route: "/mis-recetas", pathname: "/mis-recetas", marker: '[data-tour="recetas-stats"]', fixtureText: String(recipe.name) },
    { id: "ficha", route: ruta + "?business=main&mode=view", pathname: ruta, marker: '[data-tour="ficha-header"]', fixtureText: String(recipe.name) },
    { id: "precio", route: ruta + "?business=main&mode=view", pathname: ruta, marker: '[data-tour="ficha-pricing"]', scroll: '[data-tour="ficha-pricing"]', fixtureText: String(recipe.name) },
    { id: "inventario", route: "/inventario", pathname: "/inventario", marker: '[data-testid="inventory-status-filter"]', fixtureText: String(ingredient.name) },
    { id: "reportes", route: "/estadisticas", pathname: "/estadisticas", marker: '[data-tour="stats-overview-cards"]', tab: "#stats-tab-panorama" },
    { id: "menus", route: "/menus", pathname: "/menus", marker: '[data-menu-card="' + menu.id + '"]', fixtureText: String(menu.name) },
    { id: "ordenes", route: "/ordenes-compra", pathname: "/business/main/ordenes-compra", marker: '[data-tour="ordenes-insights"]', fixtureText: String(menu.name) },
    { id: "mep", route: "/mep?menu=" + menu.id, pathname: "/mep", marker: '[data-tour="mep-dishes"]', fixtureText: String(menu.name) },
    { id: "pos", route: "/salon?business=main", pathname: "/salon", marker: '[data-tour="salon-map"]', tab: "#salon-tab-salon" },
    { id: "horario", route: "/salon?business=main", pathname: "/salon", marker: '[data-testid="staff-schedule"]', tab: "#salon-tab-horario", fixtureText: "Ana" },
    { id: "finanzas", route: "/estadisticas", pathname: "/estadisticas", marker: '[data-tour="finanzas-key-cards"]', tab: "#stats-tab-finanzas", scroll: '[data-tour="finanzas-key-cards"]' },
    { id: "importar", route: "/ingredientes", pathname: "/ingredientes", marker: '[data-journey="ing-import-dialog"]', importDialog: true },
  ]
}
async function assertQuiet(page: Page) {
  expect(await page.locator("[data-gm-page-tour],[data-tour-overlay],[data-guided-journey],[data-journey-card]").filter({ visible: true }).count()).toBe(0)
  await expectNoHorizontalOverflow(page)
}
async function settle(page: Page) {
  // Wait for local webfonts; only visible images must decode before the shot.
  await page.evaluate(async () => {
    await document.fonts.ready
    const visible = [...document.images].filter(el => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight
    })
    await Promise.all(visible.map(async el => {
      el.loading = "eager"
      await el.decode()
    }))
  })
}
async function load(page: Page, screen: Screen, locale: Locale) {
  const response = await page.goto(screen.route, { waitUntil: "domcontentloaded" })
  expect(response?.ok(), screen.route).toBe(true)
  await expect.poll(() => new URL(page.url()).pathname).toBe(screen.pathname)
  await expect(page.locator("html")).toHaveAttribute("lang", locale)
  if (screen.tab) {
    const tab = page.locator(screen.tab)
    await expect(tab).toBeVisible()
    await tab.click()
    await expect(tab).toHaveAttribute("aria-selected", "true")
  }
  const action = screen.importDialog ? page.locator('[data-tour="ing-import"]') : page.locator(screen.marker).first()
  await expect(action).toBeVisible()
  if (screen.fixtureText) await expect(page.locator("body")).toContainText(screen.fixtureText)
  await assertQuiet(page)
}
// DOM visibility can precede the compositor's first real painted frame. Decode
// the actual JPEG bytes outside the DOM and require substantive luminance
// variance; retry at most three times without altering the captured viewport.
async function paintedCapture(page: Page, capture: () => Promise<Buffer>): Promise<Buffer> {
  let deviation = 0
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    const bytes = await capture()
    deviation = await page.evaluate(async encoded => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], { type: "image/jpeg" }))
      const canvas = new OffscreenCanvas(96, 96)
      const ctx = canvas.getContext("2d")!
      ctx.drawImage(image, 0, 0, 96, 96)
      image.close()
      const { data } = ctx.getImageData(0, 0, 96, 96)
      let sum = 0, squares = 0
      for (let i = 0; i < data.length; i += 4) {
        const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
        sum += luma; squares += luma * luma
      }
      const n = data.length / 4
      return Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2))
    }, bytes.toString("base64"))
    if (deviation >= 8) return bytes
    await page.waitForTimeout(200)
  }
  throw Error(`Blank or unpainted captured frame (luminance deviation ${deviation.toFixed(2)})`)
}
function record(locale: Locale, fixture: string, sourceSha: string, screen: Screen, page: Page, name: string, bytes: Buffer, navRegion?: Entry["navRegion"]): Entry {
  expect(bytes.length).toBeGreaterThan(navRegion ? 1_000 : 5_000)
  const target = path.join(OUT, locale, name)
  fs.writeFileSync(target, bytes)
  return {
    file: path.relative(OUT, target).replace(/\\/g, "/"), sourceSha, fixtureId: fixture, locale,
    screen: screen.id, page: new URL(page.url()).pathname + new URL(page.url()).search,
    expectedMarker: screen.marker, selectedTab: screen.tab, viewport: page.viewportSize()!,
    navRegion, sha256: hash(bytes), bytes: bytes.length, result: "verified-state",
  }
}
async function shot(page: Page, screen: Screen, locale: Locale, fixture: string, sourceSha: string, mode: "desk" | "phone"): Promise<Entry[]> {
  await load(page, screen, locale)
  const entries: Entry[] = []
  if (mode === "phone") {
    // Capture the actual fixed navigation before opening any modal, with the
    // relevant route/active state. Keep the viewport shot itself unaltered.
    const nav = page.locator("nav.fixed.bottom-0")
    await expect(nav).toBeVisible()
    const box = await nav.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
    const bytes = await paintedCapture(page, () => nav.screenshot({ type: "jpeg", quality: 92, animations: "disabled", caret: "hide" }))
    entries.push(record(locale, fixture, sourceSha, { ...screen, marker: screen.importDialog ? "nav.fixed.bottom-0 (before opening import dialog)" : "nav.fixed.bottom-0" }, page, "phone-nav-" + screen.id + ".jpg", bytes, box!))
  }
  if (screen.importDialog) {
    await page.locator('[data-tour="ing-import"]').click()
    const dialog = page.locator(screen.marker)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole("heading", { name: texts[locale].ingredientes_import_dialog_title })).toBeVisible()
    const rect = await dialog.boundingBox()
    expect(rect!.x).toBeGreaterThanOrEqual(-1)
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  } else {
    await expect(page.locator('[role="dialog"]:visible')).toHaveCount(0)
  }
  if (screen.scroll) {
    const marker = page.locator(screen.scroll).first()
    await marker.evaluate(el => el.scrollIntoView({ block: "start" }))
    await expect(marker).toBeInViewport()
  } else {
    const marker = page.locator(screen.marker).first()
    await expect(marker).toBeVisible()
    // A visible DOM element below the viewport is not a valid proof of the
    // pictured UI. Scroll only if its actual live position is outside view.
    const visible = await marker.evaluate(el => {
      const r = el.getBoundingClientRect()
      return r.bottom > 0 && r.top < innerHeight
    })
    if (!visible) await marker.evaluate(el => el.scrollIntoView({ block: "start" }))
    await expect(marker).toBeInViewport()
  }
  await settle(page)
  await assertQuiet(page)
  // Modal remains open, and tab selection is still correct at capture time.
  if (screen.importDialog) await expect(page.locator(screen.marker)).toBeInViewport()
  else await expect(page.locator(screen.marker).first()).toBeInViewport()
  if (screen.tab) await expect(page.locator(screen.tab)).toHaveAttribute("aria-selected", "true")
  const bytes = await paintedCapture(page, () => page.screenshot({ type: "jpeg", quality: 92, animations: "disabled", caret: "hide" }))
  entries.push(record(locale, fixture, sourceSha, screen, page, mode + "-" + screen.id + ".jpg", bytes))
  return entries
}
async function exportPdf(page: Page, screen: Screen, locale: Locale, fixture: string, sourceSha: string) {
  await load(page, screen, locale)
  await page.getByRole("button", { name: texts[locale].ficha_tecnica_export_pdf, exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  const admin = dialog.locator("#administrative")
  await expect(admin).toBeEnabled()
  await admin.click()
  await expect(admin).toHaveAttribute("aria-checked", "true")
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: texts[locale].ficha_tecnica_export_pdf, exact: true }).click(),
  ])
  const target = path.join(OUT, locale, "pdf-ficha.pdf")
  await download.saveAs(target)
  const bytes = fs.readFileSync(target)
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-")
  return record(locale, fixture, sourceSha, { ...screen, id: "pdf-ficha", marker: "actual administrative PDF export" }, page, "pdf-ficha.pdf", bytes)
}

for (const locale of LANGS) test("Actual public baseline in " + locale, async ({ browser }) => {
  const env = guard()
  const rootSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim()
  const rootTree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], { cwd: ROOT, encoding: "utf8" }).trim()
  if (process.env.GITHUB_SHA && rootSha !== process.env.GITHUB_SHA) throw Error("Source revision differs from CI")
  fs.mkdirSync(path.join(OUT, locale), { recursive: true })
  const fixture = "landing-" + locale + "-" + randomUUID()
  const syntheticEmail = fixture + "@gastrometrics.test"
  const password = "test-" + randomUUID()
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const created = await admin.auth.admin.createUser({ email: syntheticEmail, password, email_confirm: true, user_metadata: { full_name: "Chef Demo", gm_onboarding: { status: "skipped", at: new Date().toISOString() } } })
  expect(created.error).toBeNull()
  const owner = created.data.user!.id
  // Fresh browser context has no session from the other local tests.
  const browserLocale = { es: "es-HN", en: "en-US", da: "da-DK", fr: "fr-FR", pt: "pt-PT", zh: "zh-CN" }[locale]
  const context = await browser.newContext({ baseURL: APP, locale: browserLocale, viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", serviceWorkers: "block", acceptDownloads: true, timezoneId: "America/Tegucigalpa" })
  try {
    await fence(context, env.NEXT_PUBLIC_SUPABASE_URL)
    const demo = buildDemo(locale, owner) as unknown as Seed
    const profile = await admin.from("profiles").update({ full_name: "Chef Demo", currency: demo.currency, preferred_language: locale, terms_version: CURRENT_LEGAL_VERSION, terms_accepted_at: new Date().toISOString(), onboarding_completed: true, product_updates_opt_in: false }).eq("id", owner).select("id").single()
    expect(profile.error).toBeNull()
    const plan = await admin.from("account_plans").upsert({ account_id: owner, plan_slug: "chef-ejecutivo", updated_at: new Date().toISOString() })
    expect(plan.error).toBeNull()
    const seeded = await seed(admin, locale, owner, fixture)
    await quietOverlays(context, owner)
    await context.addInitScript(({ locale, currency }) => {
      localStorage.setItem("app_language", locale)
      localStorage.setItem("currency_code", currency)
      localStorage.setItem("main_color_theme", "naranja-brasa")
      localStorage.setItem("theme", "light")
    }, { locale, currency: seeded.currency })
    const page = await context.newPage()
    const errors = collectErrors(page)
    await signIn(page, syntheticEmail, password)
    const entries: Entry[] = []
    const allScreens = screens(seeded, fixture)
    for (const size of [{ mode: "desk", width: 1280, height: 900 }, { mode: "phone", width: 390, height: 844 }] as const) {
      await page.setViewportSize({ width: size.width, height: size.height })
      for (const s of allScreens) {
        try { entries.push(...await shot(page, s, locale, fixture, rootSha, size.mode)) }
        catch (error) { throw new Error(`${locale}/${size.mode}/${s.id}: ${String(error)}`) }
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 })
    entries.push(await exportPdf(page, allScreens.find(s => s.id === "ficha")!, locale, fixture, rootSha))
    expect(entries).toHaveLength(43)
    expect(errors).toEqual([])
    fs.writeFileSync(path.join(OUT, locale, "manifest.json"), JSON.stringify({ locale, syntheticOnly: true, sourceSha: rootSha, tree: rootTree, entries }, null, 2))
  } finally {
    await context.close()
    // Purpose-created disposable account. Never delete or overwrite a
    // shared test account, and the runner tears down the entire local DB.
    expect((await admin.auth.admin.deleteUser(owner)).error).toBeNull()
  }
})
