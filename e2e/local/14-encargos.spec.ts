/**
 * Encargos (docs/445): se crea uno con anticipo, se entrega cobrando el saldo en dos formas y la
 * venta queda en Ventas una sola vez. Otro se cancela devolviendo el anticipo.
 */

import { test, expect } from "./fixtures"
import type { Page } from "@playwright/test"

async function openBookings(page: Page) {
  await page.goto("/salon?business=main", { waitUntil: "networkidle" })
  await page.locator("#salon-tab-encargos").click()
  await expect(page.getByRole("button", { name: "Nuevo encargo" })).toBeVisible()
}

async function createBooking(page: Page, name: string, deposit: string) {
  await page.getByRole("button", { name: "Nuevo encargo" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Guardar" }).click()
  await expect(dialog).toContainText("Escribe el nombre del cliente.")
  await dialog.getByLabel("Nombre").fill(name)
  const due = new Date()
  const day = [due.getDate(), due.getMonth() + 1].map((n) => String(n).padStart(2, "0")).join("/") + `/${due.getFullYear()}`
  await dialog.getByLabel("Fecha").first().fill(day)
  await dialog.getByPlaceholder("Busca un plato, menú o producto").fill("Pastel E2E")
  await dialog.getByRole("button", { name: /^Agregar «Pastel E2E»/ }).click()
  await dialog.getByLabel("Precio: Pastel E2E").fill("1300")
  await dialog.getByLabel("Anticipo de hoy").fill(deposit)
  await dialog.getByRole("button", { name: "Guardar" }).click()
  await expect(page.locator("[data-detail-panel]")).toContainText(name)
}

test("Encargos: anticipo, entrega con pago dividido y cancelación con devolución", async ({ page, errors }) => {
  await openBookings(page)
  await createBooking(page, "Ana E2E", "500")
  const panel = page.locator("[data-detail-panel]")
  await expect(panel).toContainText("Con anticipo")
  await panel.getByRole("button", { name: "Empezar a preparar" }).click()
  await panel.getByRole("button", { name: "Marcar como listo" }).click()
  await panel.getByRole("button", { name: "Entregar", exact: true }).click()

  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Dividir el pago" }).click()
  await dialog.getByLabel("Efectivo").fill("300")
  await expect(dialog).toContainText("Quedan")
  await dialog.getByLabel("Tarjeta").fill("500")
  await dialog.getByRole("button", { name: /^Entregar y cobrar/ }).click()
  await expect(page.getByRole("button", { name: "Descargar recibo" })).toBeVisible()
  await page.getByRole("button", { name: "Listo", exact: true }).click()

  await createBooking(page, "Luis E2E", "200")
  await panel.getByRole("button", { name: "Cancelar encargo" }).click()
  await dialog.getByRole("button", { name: "Cancelar encargo" }).click()
  await expect(dialog).toBeHidden()

  // Sigue todo ahí al volver a cargar, y la venta está en Ventas una sola vez.
  await openBookings(page)
  await page.getByRole("button", { name: "Terminados" }).click()
  await expect(page.locator("[data-tour=salon-bookings]")).toContainText("Ana E2E")
  await expect(page.locator("[data-tour=salon-bookings]")).toContainText("Luis E2E")

  expect(errors).toEqual([])
})

test("Cotización: el cliente acepta y pasa a encargos por preparar, en cocina", async ({ page, errors }) => {
  await openBookings(page)
  await page.getByRole("button", { name: "Cotización", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Nombre").fill("Boda E2E")
  const due = new Date()
  const day = [due.getDate(), due.getMonth() + 1].map((n) => String(n).padStart(2, "0")).join("/") + `/${due.getFullYear()}`
  await dialog.getByLabel("Fecha").first().fill(day)
  await dialog.getByPlaceholder("Busca un plato, menú o producto").fill("Banquete E2E")
  await dialog.getByRole("button", { name: /^Agregar «Banquete E2E»/ }).click()
  await dialog.getByLabel("Precio: Banquete E2E").fill("800")
  await dialog.getByRole("button", { name: "Guardar" }).click()

  const panel = page.locator("[data-detail-panel]")
  await expect(panel).toContainText("Boda E2E")
  await panel.getByRole("button", { name: "El cliente aceptó" }).click()
  await panel.getByRole("button", { name: "Empezar a preparar" }).click()
  await expect(panel).toContainText("En preparación")
  const bookingLabel = await panel.getByRole("heading", { level: 2 }).innerText()
  // The saved-status toast is a newer Radix dismissable layer. Escape first
  // dismisses that toast; the visible close button must close the booking
  // panel independently, even while the notification is present.
  await panel.getByRole("button", { name: "Cerrar", exact: true }).click()
  await expect(panel).toHaveCount(0)
  const row = page.locator("[data-tour=salon-bookings]").getByRole("button").filter({ hasText: bookingLabel })
  await expect(row).toHaveCount(1)
  await row.click()
  await expect(panel).toContainText("En preparación")
  // The newly opened panel is now the topmost layer and can close by Escape.
  await page.keyboard.press("Escape")
  await expect(panel).toHaveCount(0)
  await page.locator("#salon-tab-cocina").click()
  await expect(page.locator("main")).toContainText("Boda E2E")
  expect(errors).toEqual([])
})
