/** Facturas (docs/449): una nota de crédito resta de lo facturado y bloquea la factura. */

import { test, expect } from "./fixtures"

test("Factura, nota de crédito y número oficial", async ({ page, errors }) => {
  await page.goto("/ventas?tab=facturas&business=main", { waitUntil: "networkidle" })
  await page.getByRole("button", { name: "Nueva factura" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByPlaceholder("Nombre o razón social").fill("Cliente NC E2E")
  await dialog.getByPlaceholder("Descripción").fill("Servicio E2E")
  await dialog.locator("input[inputmode=decimal]").nth(0).fill("2")
  await dialog.locator("input[inputmode=decimal]").nth(1).fill("100")
  await dialog.getByRole("button", { name: "Guardar" }).click()
  await expect(dialog).toBeHidden()

  const row = page.locator("[data-invoice-row]").filter({ hasText: "Cliente NC E2E" })
  await row.click()
  const panel = page.locator("[data-detail-panel]")
  await panel.getByRole("button", { name: "Hacer nota de crédito" }).click()
  const credit = page.getByRole("dialog").filter({ hasText: "Corrige la factura" })
  await credit.getByLabel("Cantidad: Servicio E2E").fill("1")
  await credit.getByRole("button", { name: /^Guardar nota de/ }).click()
  await expect(page.locator("[data-invoice-row]").filter({ hasText: "NC-0001" })).toContainText("100")

  await page.locator("[data-invoice-row]").filter({ hasText: "Cliente NC E2E" }).filter({ hasNotText: "NC-0001" }).click()
  await expect(panel).toContainText("Corregida")
  await expect(panel.getByRole("button", { name: "Hacer nota de crédito" })).toBeVisible()
  await expect(panel.getByRole("button", { name: "Editar", exact: true })).toHaveCount(0)
  await panel.getByRole("button", { name: "Factura oficial" }).click()
  const official = page.getByRole("dialog").filter({ hasText: "sistema autorizado" })
  await official.getByRole("button", { name: "Emitida", exact: true }).click()
  await official.getByLabel("Número oficial").fill("000-001-01-00000001")
  await official.getByRole("button", { name: "Guardar" }).click()
  // El panel se cerró al abrir la ventana: se abre otra vez y ya dice el número.
  await page.locator("[data-invoice-row]").filter({ hasText: "Cliente NC E2E" }).filter({ hasNotText: "NC-0001" }).click()
  await expect(panel).toContainText("000-001-01-00000001")
  expect(errors).toEqual([])
})
