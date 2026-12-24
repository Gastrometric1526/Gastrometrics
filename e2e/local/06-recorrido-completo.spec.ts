/**
 * Recorrido completo (docs/386): las correcciones de docs/384 y docs/386 en el navegador, con
 * el texto de cada PDF revisado y una imagen de cada uno en test-results. Corre contra el Supabase
 * local (docs/357), después de 01–05 (ya hay ingredientes, la Pizza de prueba y un negocio).
 *
 * Números a mano:
 * - Harina 100 → 200 por 1000 g: Pizza = 200 g × 0.20 + 100 g × 0.05 = 40 + 5 = 45; precio 45 ÷ 0.30 = 150.
 * - J-07: venta de L 115 con 15 % ISV, costo 35, comisión 10 %: neto 100, comisión 11.50,
 *   margen 53.50 por plato; 10 platos = 535.00 (sin restar la comisión serían 650.00).
 */

import fs from "node:fs"
import path from "node:path"
import { createClient } from "@supabase/supabase-js"
import { test, expect, localEnv, isLocal } from "./fixtures"
import type { Page } from "@playwright/test"

// Sin reintento: la primera vuelta ya cambió los datos (el precio de la harina).
test.describe.configure({ mode: "serial", retries: 0 })
test.skip(!isLocal(), "Solo contra el Supabase local de Docker.")

const env = localEnv()
const OUT = path.resolve(__dirname, "..", "..", "test-results", "capturas")
fs.mkdirSync(OUT, { recursive: true })
const admin = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const findings: string[] = []
const note = (s: string) => {
  findings.push(s)
  fs.writeFileSync(path.join(OUT, "hallazgos.txt"), findings.join("\n") + "\n")
}

async function pdfText(file: string): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true }).promise
  const parts: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent()
    parts.push(c.items.map((it) => ("str" in it ? it.str : "")).join(" "))
  }
  return parts.join("\n")
}

/** Dibuja cada página del PDF con pdf.js en el navegador y guarda una captura. */
async function pdfPicture(page: Page, file: string, name: string) {
  const root = path.resolve(__dirname, "..", "..", "node_modules", "pdfjs-dist", "build")
  await page.route("http://pdf.test/**", (route) => {
    const p = new URL(route.request().url()).pathname
    if (p === "/doc.pdf") return route.fulfill({ body: fs.readFileSync(file), contentType: "application/pdf" })
    if (p === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><body style="margin:0;background:#888"><script>
      try {
      import("/pdf.worker.mjs").then(async (worker) => { globalThis.pdfjsWorker = worker;
      const pdfjs = await import("/pdf.mjs");
      const data = new Uint8Array(await (await fetch("/doc.pdf")).arrayBuffer()); const doc = await pdfjs.getDocument({ data }).promise;
      for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i); const v = pg.getViewport({ scale: 1.5 });
        const c = document.createElement("canvas"); c.width = v.width; c.height = v.height; c.style.display = "block"; c.style.margin = "8px auto";
        document.body.appendChild(c); await pg.render({ canvasContext: c.getContext("2d"), viewport: v }).promise }
      document.body.dataset.done = "1"; }).catch((e) => { document.body.dataset.error = String(e); document.body.dataset.done = "1" });
      } catch (e) { document.body.dataset.error = String(e); document.body.dataset.done = "1" }</script></body>` })
    return route.fulfill({ body: fs.readFileSync(path.join(root, p.slice(1))), contentType: "text/javascript" })
  })
  await page.goto("http://pdf.test/")
  await page.waitForSelector("body[data-done]", { timeout: 30_000, state: "attached" })
  const err = await page.locator("body").getAttribute("data-error")
  if (err) note(`PDF ${name}: no se pudo dibujar (${err})`)
  await page.screenshot({ path: path.join(OUT, `pdf-${name}.png`), fullPage: true })
  await page.unrouteAll()
}

test("cambiar el precio de un ingrediente: la Ficha, Mis Recetas y el PDF dan el mismo costo (docs/384)", async ({ page, errors }) => {
  await page.goto("/ingredientes", { waitUntil: "networkidle" })
  await page.locator("main").getByText("Harina de trigo").first().click()
  await page.getByRole("button", { name: "Editar ingrediente" }).first().click()
  const dialog = page.getByRole("dialog", { name: /Editar ingrediente/ })
  await expect(dialog).toBeVisible()
  await dialog.locator('[data-journey="ing-next"]').click()
  await dialog.locator("#purchasePrice").fill("200")
  await dialog.locator('[data-journey="ing-next"]').click()
  await dialog.locator('[data-journey="ing-next"]').click()
  await dialog.locator('[data-journey="ing-submit"]').click()
  await page.getByRole("button", { name: "Sí, recalcular" }).click()
  await expect(page.getByText("Recetas recalculadas").first()).toBeVisible()

  await page.goto("/mis-recetas", { waitUntil: "networkidle" })
  await expect(page.locator("main")).toContainText("45.00")
  await page.screenshot({ path: path.join(OUT, "cascada-mis-recetas.png"), fullPage: true })
  await page.locator("main").getByRole("button", { name: "Ver", exact: true }).first().click()
  await expect(page).toHaveURL(/\/ficha-tecnica\/[^/]+/)
  await page.waitForLoadState("networkidle")
  const summary = page.locator('[data-tour="ficha-summary"]')
  await expect(summary).toContainText("45.00")
  await expect(summary).toContainText("150.00")
  // La línea de la harina: 200 g × 0.20 = 40.00 (antes se quedaba en 20.00).
  await expect(page.locator('[data-tour="ficha-ingredients-table"] tbody tr').first()).toContainText("40.00")
  await page.screenshot({ path: path.join(OUT, "cascada-ficha.png"), fullPage: true })

  for (const type of ["PDF administrativo", "PDF de empleado"]) {
    await page.getByRole("button", { name: "Exportar PDF" }).first().click()
    const dlg = page.getByRole("dialog", { name: /Exportar receta a PDF/ })
    await expect(dlg).toBeVisible()
    const card = dlg.getByText(type, { exact: false }).first()
    if (!(await card.count())) {
      note(`PDF: no encontré la opción «${type}»`)
      await page.keyboard.press("Escape")
      continue
    }
    await card.click()
    const [download] = await Promise.all([page.waitForEvent("download"), dlg.getByRole("button", { name: /Exportar PDF/ }).last().click()])
    const file = path.join(OUT, `receta-${type.replace(/\s+/g, "-")}.pdf`)
    await download.saveAs(file)
    const text = await pdfText(file)
    fs.writeFileSync(file.replace(/\.pdf$/, ".txt"), text)
    if (type === "PDF administrativo") {
      expect(text, "el PDF administrativo lleva el costo nuevo").toContain("45.00")
      expect(text, "y la línea nueva de la harina").toContain("40.00")
    }
    if (/\b20\.00\b/.test(text) && type === "PDF administrativo") note("PDF administrativo: aparece 20.00 (¿línea vieja de la harina?)")
    const fichaUrl = page.url()
    await pdfPicture(page, file, type.replace(/\s+/g, "-"))
    await page.goto(fichaUrl, { waitUntil: "networkidle" })
  }
  expect(errors).toEqual([])
})

test("PDF interno de un menú: costo, precio y margen como en la Ficha (docs/386)", async ({ page, errors }) => {
  const db = admin()
  const owner = env.E2E_OWNER_ID
  const { data: recs } = await db.from("recipes").select("id").eq("owner_id", owner).is("business_id", null).eq("name", "Pizza de prueba").limit(1)
  const pizzaId = recs?.[0]?.id as string
  expect(pizzaId, "la Pizza de 01").toBeTruthy()
  const now = new Date().toISOString()
  await db.from("menus").upsert({
    id: "e2e-menu", business_id: null, owner_id: owner, name: "Menú de prueba",
    data: { steps: [{ id: "s1", name: "Plato Fuerte", order: 1 }], items: [{ id: "i1", recipeId: pizzaId, stepId: "s1", section: "fuerte", enabled: true }], createdAt: now, updatedAt: now },
  })
  await page.goto("/menus", { waitUntil: "networkidle" })
  await page.locator("main").getByText("Menú de prueba").first().click()
  await page.screenshot({ path: path.join(OUT, "menu-panel.png"), fullPage: true })
  const panel = page.locator("[data-detail-panel]")
  await expect(panel.getByRole("button", { name: "Exportar PDF", exact: true })).toHaveCount(1)
  await panel.getByRole("button", { name: "Exportar PDF", exact: true }).click()
  const dialog = page.getByTestId("menu-pdf-export-dialog")
  await expect(dialog.getByRole("radio", { name: "Exportar PDF (cliente)" })).toHaveAttribute("aria-checked", "true")
  // La carta del cliente se descarga desde la misma ventana y nunca lleva el
  // costo ni el margen. La ventana se mantiene abierta para la copia interna.
  const [clientDownload] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Descargar PDF", exact: true }).click()])
  const clientFile = path.join(OUT, "menu-cliente.pdf")
  await clientDownload.saveAs(clientFile)
  const clientText = await pdfText(clientFile)
  expect(clientText).toContain("150.00")
  expect(clientText).not.toContain("45.00")
  expect(clientText).not.toContain("70.0%")
  await expect(dialog).toBeVisible()
  await dialog.getByRole("radio", { name: "Exportar PDF (interno)" }).click()
  await page.screenshot({ path: path.join(OUT, "menu-export.png"), fullPage: true })
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Descargar PDF", exact: true }).click()])
  await dialog.getByRole("button", { name: "Cerrar", exact: true }).first().click()
  const file = path.join(OUT, "menu-interno.pdf")
  await download.saveAs(file)
  const text = await pdfText(file)
  fs.writeFileSync(file.replace(/\.pdf$/, ".txt"), text)
  // A mano: Pizza costo 45, precio 150 → margen 105 ÷ 150 = 70.0 %.
  expect(text).toContain("45.00")
  expect(text).toContain("150.00")
  expect(text).toContain("70.0%")
  expect(text, "sin texto en español fijo").toContain("Costo del menú (platos: 1)")
  await pdfPicture(page, file, "menu-interno")
  expect(errors).toEqual([])
})

test("Finanzas resta la comisión: 10 platos J-07 dan 535.00 de margen (docs/384)", async ({ page, errors }) => {
  const db = admin()
  const owner = env.E2E_OWNER_ID
  const { data: biz } = await db.from("businesses").select("id").eq("owner_id", owner).limit(1)
  const businessId = biz?.[0]?.id as string
  expect(businessId, "hay un negocio de 03").toBeTruthy()
  const today = new Date()
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
  const recipe = {
    name: "Plato J-07", classification: "Línea caliente", pricingMethod: "food_cost", isv: 15, salesCommissionPercent: 10,
    yieldAmount: 1, yieldUnit: "porciones", totalCost: 35, costPerServing: 35, unitPrice: 115, customUnitPrice: 115, ingredients: [],
    createdAt: today.toISOString(), updatedAt: today.toISOString(),
  }
  await db.from("recipes").upsert({ id: "e2e-j07", business_id: businessId, owner_id: owner, name: recipe.name, classification: recipe.classification, is_sub_recipe: false, data: recipe })
  const line = { id: "e2e-j07-l", rawDishName: "Plato J-07", recipeId: "e2e-j07", quantity: 10, unitPrice: 115, revenue: 1150, theoreticalCost: 350, date: `${iso}T18:00:00` }
  await db.from("sales_imports").upsert({
    id: "e2e-j07-venta", business_id: businessId, owner_id: owner,
    data: { fileName: "Registro manual", importedAt: today.toISOString(), periodStart: iso, periodEnd: iso, totalRevenue: 1150, totalTheoreticalCost: 350, lineCount: 1, unmatchedDishNames: [], lines: [line], source: "manual" },
  })

  await page.goto(`/estadisticas?business=${businessId}&tab=finanzas`, { waitUntil: "networkidle" })
  const main = page.locator("main")
  await expect(main).toContainText("Plato J-07", { timeout: 20_000 })
  await expect(main).toContainText("535.00")
  await expect(main, "sin restar la comisión serían 650.00").not.toContainText("650.00")
  await page.screenshot({ path: path.join(OUT, "finanzas-j07.png"), fullPage: true })
  const be = await page.locator('[data-testid="finanzas-break-even"]').innerText()
  fs.writeFileSync(path.join(OUT, "finanzas-equilibrio.txt"), be)
  expect(errors).toEqual([])
})

test("campaña: el anuncio llega al registro y una campaña vencida no (docs/384)", async ({ page }) => {
  await page.goto("/?utm_source=google&utm_medium=cpc&utm_campaign=costeo-dic26&utm_content=calculadora", { waitUntil: "networkidle" })
  const stored = await page.evaluate(() => localStorage.getItem("gm_acq"))
  expect(stored, "la visita guarda la campaña").toContain("calculadora")
  const stamp = Date.now()
  const signup = (email: string, acquisition: unknown) =>
    page.evaluate(
      async ({ email, acquisition }) => (await fetch("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "e2e-campana-123", acceptedTerms: true, acquisition, profile: { fullName: "Prueba campaña" } }) })).status,
      { email, acquisition },
    )
  const fresh = JSON.parse(stored!)
  const old = { ...fresh, at: new Date(Date.now() - 100 * 86400_000).toISOString() }
  const a = `e2e-campana-${stamp}@gastrometrics.test`
  const b = `e2e-vencida-${stamp}@gastrometrics.test`
  note(`registro con campaña: HTTP ${await signup(a, fresh)}; con campaña vencida: HTTP ${await signup(b, old)}`)
  const { data } = await admin().auth.admin.listUsers({ page: 1, perPage: 1000 })
  const ua = data.users.find((u) => u.email === a)
  const ub = data.users.find((u) => u.email === b)
  expect(ua?.user_metadata?.acquisition?.content).toBe("calculadora")
  expect(ub, "la cuenta se crea").toBeTruthy()
  expect(ub?.user_metadata?.acquisition, "sin la campaña vencida").toBeUndefined()
  for (const u of [ua, ub]) if (u) await admin().auth.admin.deleteUser(u.id)
})

