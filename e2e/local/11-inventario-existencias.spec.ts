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

test("Dashboard: «Qué hacer hoy» no muestra pendientes en 0", async ({ page, errors }) => {
  await page.goto("/dashboard", { waitUntil: "networkidle" })
  const heading = page.getByRole("heading", { name: "Qué hacer hoy" })
  if (await heading.count()) {
    const section = heading.locator("xpath=..")
    await expect(section).not.toContainText(/(^|\s)0 (ingredientes|recetas|productos)/)
  }
  expect(errors).toEqual([])
})
