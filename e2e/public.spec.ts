/**
 * Sitio público en un navegador real (docs/355): cada página abre sin errores y nada se
 * sale del ancho en computadora ni en un celular de 360 px. No necesita sesión ni llaves.
 */

import { test, expect } from "@playwright/test"
import { collectPageErrors, expectNoHorizontalOverflow, hasBackend } from "./helpers"

const PUBLIC_PAGES = [
  "/",
  "/planes",
  "/calculadora-food-cost",
  "/about",
  "/contacto",
  "/login",
  "/signup",
  "/terminos-de-uso",
  "/politica-privacidad",
  "/aviso-de-responsabilidad",
  // Páginas por tipo de negocio (docs/403).
  "/para/reposteria",
  "/para/restaurantes",
  "/para/catering",
  "/para/cafeterias-y-bares",
  "/para/food-trucks",
]

for (const path of PUBLIC_PAGES) {
  test(`${path} abre sin errores y nada se sale del ancho`, async ({ page }) => {
    const errors = collectPageErrors(page)
    const response = await page.goto(path, { waitUntil: "networkidle" })
    expect(response?.status(), `respuesta de ${path}`).toBeLessThan(400)
    await expect(page.locator("body")).not.toBeEmpty()
    await expectNoHorizontalOverflow(page)
    expect(errors, `errores en ${path}`).toEqual([])
  })
}

test("la portada dice desde el inicio que se importa lo que ya se tiene (docs/256)", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByText("Trae lo que ya tienes").first()).toBeVisible()
})

test("Planes muestra los 5 planes", async ({ page }) => {
  await page.goto("/planes")
  for (const plan of ["Foodie", "Home Cook", "Chef de Partie", "Sous Chef", "Chef Ejecutivo"]) {
    await expect(page.getByText(plan, { exact: false }).first(), plan).toBeVisible()
  }
})

test("Iniciar sesión tiene correo, contraseña y botón", async ({ page }) => {
  await page.goto("/login")
  await expect(page.locator("#email")).toBeVisible()
  await expect(page.locator("#password")).toBeVisible()
  await expect(page.locator('button[type="submit"]')).toBeVisible()
})

test.describe("con backend", () => {
  test.skip(!hasBackend, "Necesita las llaves de Supabase")

  test("el manual en PDF no se entrega sin sesión", async ({ request }) => {
    const response = await request.get("/api/manual")
    expect(response.status()).toBe(401)
  })
})

// Dos apps instalables (pedido del dueño, docs/365): /admin enlaza su propio manifest, que abre
// el panel; el resto del sitio, el de la app de cocina. Si vuelve app/manifest.ts, esto falla.
test("/admin se instala como su propia app y el resto como la app de cocina", async ({ page, request }) => {
  const admin = await (await request.get("/admin.webmanifest")).json()
  expect(admin).toMatchObject({ id: "/admin", start_url: "/admin", scope: "/admin" })
  const kitchen = await (await request.get("/manifest.webmanifest")).json()
  expect(kitchen.start_url).toBe("/dashboard")

  await page.goto("/admin")
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/admin.webmanifest")
  await page.goto("/login")
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest")
})

test("una dirección que no existe muestra la página 404 propia, con salida al inicio (docs/400)", async ({ page }) => {
  const errors = collectPageErrors(page)
  const response = await page.goto("/esta-pagina-no-existe", { waitUntil: "networkidle" })
  expect(response?.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Ir a la página de inicio" })).toHaveAttribute("href", "/")
  await expectNoHorizontalOverflow(page)
  expect(errors).toEqual([])
})

test("portada: mover el precio de la mantequilla actualiza el costo de las recetas (docs/402)", async ({ page }) => {
  await page.goto("/")
  const demo = page.locator("#demo")
  await expect(demo.getByText("$0.55").first()).toBeVisible()
  await demo.locator("input[type=range]").fill("16")
  await expect(demo.getByText("$0.75").first()).toBeVisible()
  // El precio de venta sube al sugerido, como en la app (docs/162, docs/410).
  await expect(demo.getByText("subió de $1.00 a $1.50").first()).toBeVisible()
})

for (const lang of ["es", "en", "fr", "pt"]) {
  test(`en ${lang}, el texto de los botones de cada plan cabe dentro del botón (docs/410)`, async ({ page, context }) => {
    await context.addInitScript((l) => localStorage.setItem("app_language", l), lang)
    await page.goto("/planes")
    const cards = page.locator("[data-plans-grid]")
    await expect(cards.locator("a, button").first()).toBeVisible()
    const cut = await cards.evaluate((grid) =>
      [...grid.querySelectorAll<HTMLElement>("a, button")]
        .filter((b) => b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1)
        .map((b) => `${(b.textContent || "").trim()} ${b.scrollWidth}/${b.clientWidth}`),
    )
    expect(cut, "texto que se sale del botón").toEqual([])
  })
}

test("el menú del sitio lleva a Precios, también en el celular (docs/402)", async ({ page, isMobile }) => {
  await page.goto("/")
  if (isMobile) await page.getByRole("button", { name: "Abrir el menú" }).click()
  await page.getByRole("link", { name: "Precios", exact: true }).first().click()
  await expect(page).toHaveURL(/\/planes$/)
})

test("Planes compara los planes función por función: el POS propio desde Sous Chef (docs/403)", async ({ page }) => {
  await page.goto("/planes")
  const table = page.locator("#comparar table")
  await expect(table).toBeVisible()
  const posRow = table.locator("tr", { has: page.getByRole("rowheader", { name: "POS propio" }) })
  const cells = posRow.locator("td")
  await expect(cells).toHaveCount(5)
  await expect(cells.nth(0)).toHaveText("No incluido")
  await expect(cells.nth(3)).toHaveText("Incluido")
})

test("la portada lleva a la página de cada tipo de negocio (docs/403)", async ({ page }) => {
  await page.goto("/")
  await page.locator("a[href=\"/para/reposteria\"]").first().click()
  await expect(page).toHaveURL(/\/para\/reposteria$/)
  await expect(page.getByRole("heading", { level: 1 })).toContainText("repostería")
})

test("calculadora: el campo del costo se ve sin bajar y, en computadora, también el precio sugerido (docs/405)", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1366, height: 680 })
  await page.goto("/calculadora-food-cost")
  const cost = page.locator("#calc-cost")
  await expect(cost).toBeInViewport({ ratio: 1 })
  await cost.fill("100")
  if (!isMobile) await expect(page.getByText("Precio sugerido", { exact: true })).toBeInViewport()
})

test("los artículos no llevan la captura de la app en medio del texto (docs/405)", async ({ page }) => {
  await page.goto("/recursos/como-calcular-food-cost-restaurante")
  const lastSection = page.locator("article section[id^='s']").last()
  const figure = page.locator("article figure")
  await expect(figure).toHaveCount(1)
  const [sectionBox, figureBox] = [await lastSection.boundingBox(), await figure.boundingBox()]
  expect(figureBox!.y).toBeGreaterThan(sectionBox!.y)
})

for (const lang of ["en", "da", "fr", "pt", "zh"]) {
  test(`en ${lang} nada se sale del ancho en la portada, planes y una página por negocio (docs/409)`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("app_language", l), lang)
    for (const path of ["/", "/planes", "/para/restaurantes"]) {
      await page.goto(path, { waitUntil: "networkidle" })
      await expectNoHorizontalOverflow(page)
    }
  })
}

test("la primera vista de la visita se anota con el idioma del navegador, no con el «es» provisional (docs/409)", async ({ browser }) => {
  const context = await browser.newContext({ locale: "en-US" })
  const page = await context.newPage()
  const views: string[] = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/track") && r.method() === "POST") views.push(JSON.parse(r.postData() || "{}").language)
  })
  await page.goto("/planes", { waitUntil: "networkidle" })
  expect(views).toEqual(["en"])
  await context.close()
})
