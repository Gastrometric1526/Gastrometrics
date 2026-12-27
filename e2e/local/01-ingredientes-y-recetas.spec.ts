/**
 * Ingredientes → Ficha Técnica → Mis Recetas → cascada de precios, guardando de verdad
 * en el Supabase local (docs/357). En orden: cada paso usa lo que creó el anterior.
 *
 * Números a mano (los de lib/golden-math.test.ts y la matriz de docs/306):
 * - Harina: 100 por 1000 g → 0.10 por gramo. Tomate: 50 por 1000 g → 0.05 por gramo.
 * - Pizza: 200 g de harina + 100 g de tomate = 20 + 5 = costo 25 por porción.
 * - Food Cost 30 % (de fábrica): 25 ÷ 0.30 = 83.33 → hacia arriba al escalón de 5 en HNL = 85.
 * - Harina sube a 200: costo 20 × 2 + 5 = 45 → 45 ÷ 0.30 = 150 → el precio sube a 150 (docs/162).
 */

import { test, expect, chooseOption, closeOpenSelects, isLocal, localEnv } from "./fixtures"
import { createClient } from "@supabase/supabase-js"
import type { Page } from "@playwright/test"

test.describe.configure({ mode: "serial" })

async function addIngredient(page: Page, name: string, price: string, content: string) {
  await page.goto("/ingredientes")
  await page.locator('[data-tour="ing-new"]').click()
  const dialog = page.getByRole("dialog", { name: /Agregar nuevo ingrediente/ })
  await expect(dialog).toBeVisible()
  await dialog.locator("#name").fill(name)
  await dialog.locator('[data-journey="ing-next"]').click()
  await dialog.locator("#purchasePrice").fill(price)
  await dialog.locator("#netContent").fill(content)
  await dialog.locator('[data-journey="ing-next"]').click()
  await expect(dialog.locator("#supplier")).toBeVisible()
  await dialog.locator('[data-journey="ing-next"]').click()
  await dialog.locator('[data-journey="ing-submit"]').click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(name).first()).toBeVisible()
}

test("Ingredientes: crear dos ingredientes con precio por gramo", async ({ page, errors }) => {
  await addIngredient(page, "Harina de trigo", "100", "1000")
  await addIngredient(page, "Tomate", "50", "1000")
  await page.reload()
  await expect(page.getByText("Harina de trigo").first()).toBeVisible()
  await expect(page.getByText("Tomate").first()).toBeVisible()
  // Valor total de la base: 100 + 50.
  await expect(page.locator("main")).toContainText("150.00")
  // Buscar filtra la lista.
  await page.locator('[data-tour="ing-search"] input, input[placeholder^="Buscar ingredientes"]').first().fill("Tomate")
  await expect(page.getByText("Harina de trigo")).toHaveCount(0)
  expect(errors).toEqual([])
})

test("Ingredientes: el panel distingue el ingrediente todavía sin recetas", async ({ page, errors }) => {
  await page.goto("/ingredientes")
  await page.locator("[data-ingredient-row]").filter({ hasText: "Tomate" }).getByText("Tomate", { exact: true }).click()
  const usage = page.getByTestId("ingredient-recipe-usage")
  await expect(usage).toContainText("Todavía no se usa en ninguna receta ni subreceta.")
  expect(errors).toEqual([])
})

/** Elige el ingrediente de la línea `index` de la Ficha con su buscador y pone la cantidad. */
/** Filas de la tabla de ingredientes de la Ficha (la marca data-journey solo está en la primera). */
const lineRows = (page: Page) => page.locator('[data-tour="ficha-ingredients-table"] tbody tr')

async function setLine(page: Page, index: number, ingredient: string, qty: string) {
  const row = lineRows(page).nth(index)
  const trigger = row.locator("td").nth(2).locator("button")
  const search = page.getByPlaceholder("Buscar ingrediente…")
  await expect(async () => {
    await closeOpenSelects(page)
    // Al centro de la pantalla: pegado al borde de arriba, algo fijo recibe el clic.
    await trigger.evaluate((el) => el.scrollIntoView({ block: "center" }))
    await trigger.click({ timeout: 3_000 })
    await expect(search).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  await search.fill(ingredient)
  await page.getByRole("option", { name: new RegExp(ingredient) }).first().click()
  await expect(search).toBeHidden()
  await expect(trigger).toContainText(ingredient)
  await row.locator("td").nth(3).locator("input").first().fill(qty)
}

test("Ficha Técnica: crear una receta con costo y precio sugerido", async ({ page, errors }) => {
  await page.goto("/ficha-tecnica", { waitUntil: "networkidle" })
  await page.locator("#name").fill("Pizza de prueba")
  await chooseOption(page, page.locator("#classification"), "Línea caliente")
  await page.locator("#yieldAmount").fill("1")

  await setLine(page, 0, "Harina de trigo", "200")
  // La Ficha agrega sola una fila vacía al llenar la última; si no, se agrega con el botón.
  if ((await lineRows(page).count()) < 2) await page.locator('[data-journey="ficha-add-line"]').click()
  await expect(lineRows(page).nth(1)).toBeVisible()
  await setLine(page, 1, "Tomate", "100")

  const summary = page.locator('[data-tour="ficha-summary"]')
  await expect(summary).toContainText("25.00")
  await expect(summary).toContainText("85.00")

  await page.locator('[data-journey="ficha-save-btn"]').click()
  // El aviso real de guardado: antes se buscaba «guardad…» y lo cumplía un texto fijo de la pantalla.
  await expect(page.getByText("«Pizza de prueba» se guardó en Mis Recetas").first()).toBeVisible({ timeout: 20_000 })
  expect(errors).toEqual([])
})

test("Ficha: «Alérgenos y tipo de plato» se pliega y recuerda si quedó abierta (docs/358)", async ({ page, errors }) => {
  await page.goto("/ficha-tecnica", { waitUntil: "networkidle" })
  const section = page.locator('[data-tour="ficha-dish-labels"]')
  const header = section.getByRole("button", { name: /Alérgenos y tipo de plato/ })
  await section.scrollIntoViewIfNeeded()
  await expect(header).toHaveAttribute("aria-expanded", "false")
  await expect(section).toContainText("Ver y marcar")
  await expect(section).not.toContainText("Apto para el cliente")

  await header.click()
  await expect(header).toHaveAttribute("aria-expanded", "true")
  await expect(section).toContainText("Apto para el cliente")
  await expect(section).toContainText("Ocultar")

  await page.reload({ waitUntil: "networkidle" })
  await expect(page.locator('[data-tour="ficha-dish-labels"]').getByRole("button", { name: /Alérgenos y tipo de plato/ })).toHaveAttribute("aria-expanded", "true")
  expect(errors).toEqual([])
})

test("Ficha: el cálculo del precio de venta se pliega con el método y el precio a la vista (docs/360)", async ({ page, errors }) => {
  await page.goto("/ficha-tecnica", { waitUntil: "networkidle" })
  const card = page.locator('[data-tour="ficha-pricing"]')
  const header = card.getByRole("button", { name: /Cálculo del precio de venta|precio de venta/i }).first()
  await card.scrollIntoViewIfNeeded()
  // Empieza abierto: se ve el método de costeo.
  await expect(header).toHaveAttribute("aria-expanded", "true")
  await expect(card.locator('[data-journey="ficha-pricing-method"]')).toBeVisible()

  await header.click()
  await expect(header).toHaveAttribute("aria-expanded", "false")
  await expect(card.locator('[data-journey="ficha-pricing-method"]')).toHaveCount(0)
  await expect(card).toContainText("Food Cost")
  await expect(card).toContainText("Ver el cálculo")

  // Recuerda que quedó plegado; se vuelve a abrir.
  await page.reload({ waitUntil: "networkidle" })
  const again = page.locator('[data-tour="ficha-pricing"]').getByRole("button", { name: /precio de venta/i }).first()
  await expect(again).toHaveAttribute("aria-expanded", "false")
  await again.click()
  await expect(again).toHaveAttribute("aria-expanded", "true")
  expect(errors).toEqual([])
})

test("Mis Recetas: la receta aparece con su costo y precio", async ({ page, errors }) => {
  await page.goto("/mis-recetas")
  await expect(page.getByText("Pizza de prueba").first()).toBeVisible()
  const main = page.locator("main")
  await expect(main).toContainText("1 recetas encontradas")
  await expect(main).toContainText("25.00") // costo
  await expect(main).toContainText("Ingredientes2") // lista de la tarjeta: etiqueta y cifra (docs/371)
  // Abrirla: la Ficha guardada trae el mismo precio sugerido.
  await page.locator("main").getByRole("button", { name: "Ver", exact: true }).first().click()
  await expect(page).toHaveURL(/\/ficha-tecnica\/[^/]+/)
  await expect(page.locator("main")).toContainText("85.00")
  await expect(page.locator("main")).toContainText("Harina de trigo")
  expect(errors).toEqual([])
})

test("Ingredientes: su panel muestra la receta que lo usa y abre la Ficha en modo vista", async ({ page, errors }) => {
  await page.goto("/ingredientes")
  await page.locator("[data-ingredient-row]").filter({ hasText: "Harina de trigo" }).getByText("Harina de trigo", { exact: true }).click()
  const usage = page.getByTestId("ingredient-recipe-usage")
  await expect(usage).toContainText("Uso directo")
  await expect(usage.getByRole("link", { name: /Pizza de prueba/ })).toHaveCount(1)
  await usage.getByRole("link", { name: /Pizza de prueba/ }).click()
  await expect(page).toHaveURL(/\/ficha-tecnica\/[^/?]+\?business=main&mode=view/)
  await expect(page.locator("main")).toContainText("Harina de trigo")
  expect(errors).toEqual([])
})

test("Ingredientes: no permite borrar un ingrediente mientras su receta tenga la referencia", async ({ page, errors }) => {
  await page.goto("/ingredientes")
  await page.locator("[data-ingredient-row]").filter({ hasText: "Tomate" }).getByText("Tomate", { exact: true }).click()
  const panel = page.locator("[data-detail-panel]")
  const deleteLabel = await panel.locator("button").filter({ hasText: /Eliminar/ }).last().textContent()
  expect(deleteLabel).toContain("Eliminar")
  await panel.locator("button").filter({ hasText: /Eliminar/ }).last().click()
  const dialog = page.getByRole("dialog").filter({ hasText: "No se puede eliminar: todavía hay recetas" })
  await expect(dialog).toContainText("Pizza de prueba")
  await expect(dialog.getByRole("button", { name: /Eliminar/ })).toBeDisabled()
  await expect(dialog.getByRole("link", { name: /Pizza de prueba/ })).toHaveAttribute("href", /mode=edit$/)
  await dialog.getByRole("button", { name: "Cancelar" }).click()
  await expect(page.getByText("Tomate", { exact: true }).first()).toBeVisible()
  expect(errors).toEqual([])
})

test("Importar receta desde un enlace: la ventana pide el enlace y nunca abre la red interna (docs/393)", async ({ page, errors }) => {
  await page.goto("/mis-recetas")
  await page.locator('[data-tour="recetas-import"]').click()
  const dialog = page.getByRole("dialog", { name: /Importar una receta/ })
  await dialog.getByRole("button", { name: "Desde un enlace" }).click()
  const input = dialog.getByLabel("Enlace de la página de la receta")
  await expect(input).toBeVisible()
  // Con sesión, el servidor revisa el enlace: una dirección interna se rechaza con el texto traducido.
  await input.fill("http://127.0.0.1/")
  await dialog.getByRole("button", { name: "Leer receta" }).click()
  await expect(page.getByText("Ese enlace no se puede abrir desde la app.", { exact: false }).first()).toBeVisible()
  // Sigue en el primer paso: nada se importó.
  await expect(input).toBeVisible()
  expect(errors).toEqual([])
})

test("Ficha: cantidad objetivo, vista previa en el campo, restablecer y guardar copia independiente", async ({ page, errors }) => {
  // El escenario crea y elimina exclusivamente su propia copia en el backend descartable.
  test.skip(!isLocal(), "Solo contra el Supabase local de Docker.")
  const env = localEnv()
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const owner = env.E2E_OWNER_ID
  if (!owner || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(env.NEXT_PUBLIC_SUPABASE_URL)) throw new Error("Entorno E2E no local")
  const copyName = "Pizza de prueba ×3"
  await page.goto("/mis-recetas")
  await page.locator("main").getByRole("button", { name: "Ver", exact: true }).first().click()
  await expect(page).toHaveURL(/\/ficha-tecnica\/[^/?]+/)
  const originalId = new URL(page.url()).pathname.split("/").at(-1)!
  await page.getByRole("button", { name: "Editar", exact: true }).click()
  // La navegación de Next es asíncrona: esperar modo edición antes de capturar su URL.
  await expect(page).toHaveURL(/mode=edit$/)
  const originalURL = page.url()
  const target = page.locator("#paxModifier")
  const qty = () => lineRows(page).nth(0).locator("td").nth(3).locator("input").first()
  try {
    await target.fill("2")
    await expect(qty()).toHaveValue("400")
    await expect(qty()).toHaveAttribute("readonly", "")
    await expect(lineRows(page).nth(0).locator("td").nth(3)).toContainText("↑")
    await page.getByRole("button", { name: "Restablecer cantidades" }).click()
    await expect(qty()).toHaveValue("200")
    await page.setViewportSize({ width: 360, height: 780 })
    await target.fill("3")
    await expect(qty()).toHaveValue("600")
    await page.locator('[data-journey="ficha-save-btn"]').click()
    const confirm = page.getByRole("alertdialog", { name: "¿Guardar una copia escalada?" })
    await expect(confirm.locator("#scaledCopyName")).toHaveValue(copyName)
    await confirm.getByRole("button", { name: "Guardar copia", exact: true }).click()
    await expect(page.getByText(`«${copyName}» se guardó en Mis Recetas`).first()).toBeVisible({ timeout: 20_000 })
    await expect(page).toHaveURL(/\/mis-recetas\?saved=[^&]+/)
    const copyId = new URL(page.url()).searchParams.get("saved")!
    expect(copyId).toBeTruthy()
    expect(copyId).not.toBe(originalId)
    const { data: copy, error } = await db.from("recipes").select("id,name,data").eq("owner_id", owner).is("business_id", null).eq("id", copyId).single()
    expect(error).toBeNull()
    expect(copy?.name).toBe(copyName)
    expect(copy?.data.yieldAmount).toBe(3)
    expect(copy?.data.ingredients[0].quantity).toBe(600)
    await page.goto(originalURL)
    await expect(page.locator("#yieldAmount")).toHaveValue("1")
    await expect(qty()).toHaveValue("200")
    expect(errors).toEqual([])
  } finally {
    // 03–06 usan exactamente una receta; no contaminar los recorridos siguientes.
    const { error } = await db.from("recipes").delete().eq("owner_id", owner).is("business_id", null).eq("name", copyName).neq("id", originalId)
    if (error) throw error
  }
})
