/**
 * Negocios: crear uno con sus gastos del mes y traer las recetas del espacio principal
 * (BusinessWelcomeDialog, docs/284; precio de lo migrado, docs/341). Después de 01.
 *
 * La Pizza usa Food Cost con su propio objetivo (30 %): al migrar conserva ese objetivo, así
 * que su precio no cambia (85) y no sale la ventana de precio, que solo aparece cuando el
 * precio cambia en el negocio (lib/migration-price.ts).
 */

import { test, expect } from "./fixtures"

test.describe.configure({ mode: "serial" })

test("crear un negocio con gastos y traer las recetas del espacio principal", async ({ page, errors }) => {
  await page.goto("/negocios", { waitUntil: "networkidle" })
  await page.locator('[data-tour="negocios-new"]').click()

  const create = page.getByRole("dialog", { name: /Crear nuevo negocio/ })
  await create.locator("#name").fill("Sucursal de prueba")
  await create.getByRole("button", { name: "Siguiente" }).click()
  await create.locator("#rent").fill("20000")
  await create.getByRole("button", { name: "Siguiente" }).click()
  await expect(create.locator("#targetFoodCostPercent")).toBeVisible()
  await create.getByRole("button", { name: "Crear negocio" }).click()

  const welcome = page.getByRole("dialog", { name: /«Sucursal de prueba» está listo/ })
  await expect(welcome).toBeVisible()
  await welcome.getByRole("button", { name: "Traer de mi espacio principal" }).click()

  const bring = page.getByRole("dialog", { name: /Traer a «Sucursal de prueba»/ })
  await expect(bring).toContainText("Pizza de prueba")
  await bring.getByRole("button", { name: /Traer 1 recetas/ }).click()
  await expect(bring).toContainText("Listo: 1 recetas")

  // El precio no cambia aquí: no sale la ventana de precio.
  await expect(page.getByRole("dialog", { name: /Precio de tus recetas/ })).toHaveCount(0)

  await bring.getByRole("button", { name: /Entrar al negocio/ }).click()
  await expect(page).toHaveURL(/\/business\//)
  await expect(page.locator("main")).toContainText("Sucursal de prueba")
  await expect(page.locator("main")).toContainText("20,000.00")
  expect(errors).toEqual([])
})

test("la receta migrada está en el negocio con su costo y su precio", async ({ page, errors }) => {
  await page.goto("/negocios", { waitUntil: "networkidle" })
  const card = page.locator("main").locator("div", { hasText: "Sucursal de prueba" }).filter({ has: page.getByRole("button", { name: /Acceder/ }) }).last()
  await card.getByRole("button", { name: /Acceder/ }).click()
  await expect(page).toHaveURL(/\/business\/([^/?]+)/)
  const businessId = new URL(page.url()).pathname.split("/").pop()

  await page.goto(`/mis-recetas?business=${businessId}`, { waitUntil: "networkidle" })
  await expect(page.locator("main")).toContainText("Pizza de prueba")
  await expect(page.locator("main")).toContainText("25.00")
  await page.locator("main").getByRole("button", { name: "Ver", exact: true }).first().click()
  await expect(page.locator("main")).toContainText("85.00")
  expect(errors).toEqual([])
})
