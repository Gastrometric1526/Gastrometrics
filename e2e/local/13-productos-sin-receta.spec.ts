/**
 * Productos sin receta (docs/438): se crean en Ventas → Productos, se venden en el registro y
 * se borran. Sin costo escrito dicen «Sin costo», nunca 0.
 */

import { test, expect } from "./fixtures"

test("Productos: un servicio y un producto comprado se crean, se venden y se borran", async ({ page, errors }) => {
  await page.goto("/ventas?tab=productos", { waitUntil: "networkidle" })
  const dialog = page.getByRole("dialog")
  const open = () => page.getByRole("button", { name: "Nuevo producto" }).click()

  // Servicio sin costo
  await open()
  await dialog.getByRole("radio", { name: "Servicio" }).click()
  await dialog.getByRole("button", { name: "Guardar" }).click()
  await expect(dialog).toContainText("Escribe un nombre.")
  await dialog.locator("#product-name").fill("Transporte E2E")
  await dialog.locator("#product-price").fill("150")
  await dialog.getByRole("button", { name: "Guardar" }).click()
  await expect(dialog).toBeHidden()
  const service = page.locator("[data-product-row]", { hasText: "Transporte E2E" })
  await expect(service).toContainText("Sin costo")

  // Producto comprado: toma su costo de un ingrediente
  await open()
  await dialog.getByRole("combobox", { name: "Ingrediente" }).click()
  await page.getByRole("option").first().click()
  await dialog.locator("#product-name").fill("Comprado E2E")
  await dialog.locator("#product-price").fill("90")
  await dialog.getByRole("button", { name: "Guardar" }).click()
  await expect(dialog).toBeHidden()

  // De verdad se guardaron: siguen ahí al volver a cargar
  await page.reload({ waitUntil: "networkidle" })
  await expect(page.locator("[data-product-row]", { hasText: "Comprado E2E" })).toBeVisible()
  await expect(service).toBeVisible()

  // Salen en el registro de ventas
  await page.getByRole("tab", { name: "Registrar" }).click()
  await page.locator('[data-tour="ventas-register-button"]').click()
  await dialog.getByPlaceholder(/Busca/).first().fill("Transporte")
  await expect(dialog.getByRole("button", { name: /Transporte E2E/ }).first()).toBeVisible()
  await page.goto("/ventas?tab=productos", { waitUntil: "networkidle" })

  // Se borran, con su pregunta
  for (const name of ["Transporte E2E", "Comprado E2E"]) {
    await page.locator("[data-product-row]", { hasText: name }).click()
    await page.locator("[data-detail-panel]").getByRole("button", { name: "Eliminar producto" }).click()
    await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar producto" }).click()
    await expect(page.locator("[data-product-row]", { hasText: name })).toHaveCount(0)
  }

  expect(errors).toEqual([])
})
