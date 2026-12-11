/**
 * Un libro de Excel con la receta y la lista de ingredientes (docs/394), de punta a punta
 * en el Supabase local: Ingredientes → Importar reconoce la lista, avisa que también trae
 * una receta y, después de importar, lleva el mismo libro a Mis Recetas → Importar receta,
 * que lee la ficha y empareja sus ingredientes con los recién importados.
 * El libro es sintético (lib/recipe-import/__fixtures__/recipe-sheets.ts), nunca el de una persona.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test, expect } from "./fixtures"
import { schoolWorkbook, writeWorkbook } from "../../lib/recipe-import/__fixtures__/recipe-sheets"

test("Libro con receta y lista: ingredientes primero, después la receta", async ({ page, errors }) => {
  const file = path.join(os.tmpdir(), `ficha-escuela-${Date.now()}.xlsm`)
  fs.writeFileSync(file, writeWorkbook(schoolWorkbook(), "xlsm"))

  await page.goto("/ingredientes?import=1", { waitUntil: "networkidle" })
  const dialog = page.getByRole("dialog", { name: /Importar ingredientes/ })
  await expect(dialog).toBeVisible()
  await dialog.locator('input[type="file"]').first().setInputFiles(file)
  // La hoja elegida es la lista, y se avisa que el libro también trae una receta.
  await expect(dialog).toContainText("Este libro también trae una receta")
  await expect(dialog).toContainText("Aceites - Girasol")
  await dialog.getByRole("button", { name: "Importar ingredientes" }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })

  // Siguiente paso: el mismo libro va a Importar receta.
  await page.getByRole("button", { name: "Importar la receta" }).click()
  await page.waitForURL(/\/mis-recetas/)
  const recipe = page.getByRole("dialog", { name: /Importar una receta/ })
  await expect(recipe).toBeVisible()
  await expect(recipe.locator('input[value^="Galletas de avena"]').first()).toBeVisible({ timeout: 30_000 })
  // El libro también trae la lista: se ofrece, aunque ya se importó.
  await expect(recipe).toContainText("también trae 6 ingredientes con precio")
  // Sus líneas de ingredientes se leyeron.
  await expect(recipe.locator('input[value="Dulce - Azucar Morena"]').first()).toBeVisible()
  expect(errors).toEqual([])
  fs.rmSync(file, { force: true })
})
