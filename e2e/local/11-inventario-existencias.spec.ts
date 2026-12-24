/**
 * Inventario, Fase 1 del rediseño (docs/423), y «Qué hacer hoy» solo con pendientes. Después
 * de 01: los ingredientes creados ahí aparecen en Inventario sin contar.
 */

import { test, expect } from "./fixtures"

test("Inventario: contar es la acción principal, los estados tienen texto y el panel explica el estimado", async ({ page, errors }) => {
  await page.goto("/inventario", { waitUntil: "networkidle" })

  await expect(page.getByRole("heading", { name: "Inventario", level: 1 })).toBeVisible()
  await expect(page.locator('[data-tour="inv-register"]')).toHaveText(/Contar existencias/)

  // «Acciones» reúne lo demás
  await page.getByTestId("inventory-actions").click()
  await expect(page.getByTestId("inventory-action-add")).toBeVisible()
  await expect(page.getByTestId("inventory-action-loss")).toBeVisible()
  await page.keyboard.press("Escape")

  // Pestañas nuevas
  for (const tab of ["Existencias", "Resumen", "Pérdidas y diferencias", "Historial"]) {
    await expect(page.getByRole("tab", { name: tab })).toBeVisible()
  }

  // Sin conteo: «Sin contar», nunca «Disponible»; la cifra filtra la lista
  const row = page.locator("[data-inventory-row]:visible").first()
  await expect(row).toBeVisible()
  await page.getByRole("button", { name: /Sin contar/ }).first().click()
  await expect(page.getByTestId("inventory-active-filters")).toBeVisible()
  const statuses = await page.locator("[data-inventory-row]:visible [data-stock-status]").evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-stock-status")),
  )
  expect(statuses.length).toBeGreaterThan(0)
  expect(new Set(statuses)).toEqual(new Set(["uncounted"]))

  // Tocar un producto abre su panel con el desglose del estimado
  await page.locator("[data-inventory-row]:visible").first().click()
  const panel = page.locator("[data-detail-panel]")
  await expect(panel).toBeVisible()
  await expect(panel.getByTestId("stock-breakdown")).toContainText("Todavía no se ha contado")
  await expect(panel.getByRole("button", { name: "Contar existencias" })).toBeVisible()
  await expect(panel.getByRole("button", { name: "Registrar pérdida" })).toBeVisible()

  expect(errors).toEqual([])
})

test("Inventario: hoja de conteo manual descargable, selección y presentación", async ({ page, errors }) => {
  await page.goto("/inventario", { waitUntil: "networkidle" })
  await page.getByTestId("inventory-actions").click()
  await page.getByTestId("inventory-action-count-sheet").click()
  const dialog = page.getByRole("dialog", { name: "Hoja de conteo" })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText("0 = agotado")
  await dialog.getByRole("button", { name: "Deseleccionar todos" }).click()
  await expect(dialog.getByTestId("count-sheet-download")).toBeDisabled()
  await dialog.getByRole("button", { name: "Seleccionar todos" }).click()
  await dialog.getByLabel("Unidad a contar").selectOption("pack")
  const downloaded = page.waitForEvent("download")
  await dialog.getByTestId("count-sheet-download").click()
  expect((await downloaded).suggestedFilename()).toMatch(/Hoja_de_conteo.*\.pdf$/)
  await expect(dialog).toBeHidden()
  expect(errors).toEqual([])
})

test("Dashboard: «Qué hacer hoy» no muestra pendientes en 0", async ({ page, errors }) => {
  await page.goto("/dashboard", { waitUntil: "networkidle" })
  const heading = page.getByRole("heading", { name: "Qué hacer hoy" })
  if (await heading.count()) {
    const section = heading.locator("xpath=..")
    await expect(section).not.toContainText(/(^|\s)0 (ingredientes|recetas|productos)/)
  }
  expect(errors).toEqual([])
})

test("Estaciones: se crean desde Acciones, se ven con «N de M contados», se cuentan solas y se borran sin tocar el stock (docs/424)", async ({ page, errors }) => {
  await page.goto("/inventario", { waitUntil: "networkidle" })
  const firstName = (await page.locator("[data-inventory-row]:visible p.font-medium").first().textContent())?.trim() ?? ""
  expect(firstName).not.toBe("")
  const before = await page.locator("[data-inventory-row]:visible").count()

  await page.getByTestId("inventory-actions").click()
  await page.getByTestId("inventory-action-stations").click()
  // Primera vez: sugerencias por sección o crear a mano
  await page.getByRole("dialog", { name: "Organiza por estaciones" }).getByRole("button", { name: "Crear una a mano" }).click()

  const editor = page.getByRole("dialog", { name: "Nueva estación" })
  await editor.locator("#station-name").fill("Estación de prueba")
  await editor.getByTestId("station-products").getByText(firstName, { exact: true }).click()
  await editor.getByTestId("station-save").click()
  await expect(editor).toBeHidden()

  // Pestaña nueva con la tarjeta
  await expect(page.getByRole("tab", { name: "Estaciones" })).toHaveAttribute("data-state", "active")
  const card = page.locator("[data-station-card]").filter({ hasText: "Estación de prueba" })
  await expect(card).toContainText(/de 1 contados/)

  // Panel: contar solo esta estación
  await card.click()
  const panel = page.locator("[data-detail-panel]")
  await panel.getByRole("button", { name: "Contar estación" }).click()
  const count = page.getByRole("dialog").filter({ hasText: "Estación: Estación de prueba" })
  await expect(count).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(count).toBeHidden()

  // Borrarla no toca los productos
  await page.getByRole("tab", { name: "Estaciones" }).click()
  await card.click()
  await panel.getByRole("button", { name: "Eliminar" }).click()
  await page.getByRole("alertdialog").getByRole("button").last().click()
  await expect(page.getByRole("tab", { name: "Estaciones" })).toHaveCount(0)
  await page.getByRole("tab", { name: "Existencias" }).click()
  await expect(page.locator("[data-inventory-row]:visible")).toHaveCount(before)

  expect(errors).toEqual([])
})

test("Presentación desde Inventario: se elige en el panel y queda en Ingredientes (docs/426)", async ({ page, errors }) => {
  await page.goto("/inventario", { waitUntil: "networkidle" })
  const rows = page.locator("[data-inventory-row]:visible")
  const n = await rows.count()
  let name = ""
  for (let i = 0; i < n && !name; i++) {
    await rows.nth(i).click()
    const missing = page.getByTestId("inventory-presentation-missing")
    if (await missing.isVisible().catch(() => false)) {
      name = (await rows.nth(i).locator("p.font-medium").first().textContent())?.trim() ?? ""
      await missing.getByTestId("inventory-presentation-picker").click()
      await page.getByRole("option", { name: "Lata" }).click()
      await expect(missing).toBeHidden()
    } else {
      await page.keyboard.press("Escape")
    }
  }
  test.skip(!name, "Todos los productos ya tienen presentación")

  await page.goto("/ingredientes", { waitUntil: "networkidle" })
  await expect(page.locator("[data-ingredient-row]").filter({ hasText: name }).first()).toContainText("Lata")
  expect(errors).toEqual([])
})
