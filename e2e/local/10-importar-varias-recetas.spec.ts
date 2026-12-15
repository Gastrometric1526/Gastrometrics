/**
 * Varias recetas en un archivo (docs/415), de punta a punta en el Supabase local: se sube un
 * .txt con tres recetas, se eligen las tres, se guardan juntas y aparecen en Mis Recetas con
 * su costo. Los precios vienen escritos en la ficha («$0.02» el gramo), así el costo no depende
 * de lo que ya tenga la cuenta de prueba.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test, expect } from "./fixtures"

test("Un archivo con tres recetas: se eligen, se guardan juntas y quedan con su costo", async ({ page, errors }) => {
  // Solo letras: un número dentro del nombre se leería como cantidad. Pegado al nombre del
  // ingrediente, para que no se empareje con uno que la cuenta ya tenga («Sal»).
  const tag = Date.now().toString(36).replace(/\d/g, (d) => "abcdefghij"[Number(d)])
  const names = [`Pan de ajo ${tag}`, `Brownies ${tag}`, `Salsa roja ${tag}`]
  const file = path.join(os.tmpdir(), `recetario-${tag}.txt`)
  fs.writeFileSync(
    file,
    `Recetario de prueba

${names[0]}
Rinde: 4 porciones
Ingredientes:
Harina${tag} 500 g $0.02
Sal${tag} 10 g $0.01
Preparación:
1. Mezclar y hornear.

${names[1]}
Porciones: 10
Ingredientes:
Chocolate${tag} 200 g $0.20
Mantequilla${tag} 100 g $0.05
Preparación:
1. Derretir y hornear.

${names[2]}
Ingredientes:
Tomate${tag} 1000 g $0.03
Sal${tag} 5 g $0.01
Preparación:
Cocinar a fuego lento.
`,
  )

  await page.goto("/mis-recetas", { waitUntil: "networkidle" })
  await page.locator('[data-tour="recetas-import"]').first().click()
  const dialog = page.getByRole("dialog", { name: /Importar una receta/ })
  await expect(dialog).toBeVisible()
  // Menú de docs/421: zona grande para soltar o elegir el archivo, sin «Desde cero».
  await expect(dialog.getByTestId("recipe-import-drop-zone")).toBeVisible()
  await expect(dialog.getByText(/Desde cero/)).toHaveCount(0)
  await dialog.getByTestId("recipe-import-file-input").setInputFiles(file)

  // La lista para elegir, con las tres marcadas
  await expect(dialog).toContainText("Encontramos 3 recetas en el documento", { timeout: 30_000 })
  for (const name of names) await expect(dialog).toContainText(name)
  await dialog.getByTestId("recipe-import-multi-confirm").click()

  // Resultado: las tres guardadas, cada una con su costo, y la sal creada una sola vez
  const result = dialog.getByTestId("recipe-import-multi-result")
  await expect(result).toContainText("Listo: 3 recetas guardadas en Mis Recetas", { timeout: 60_000 })
  await expect(result).toContainText("Se crearon 5 ingredientes nuevos")
  const lines = await result.locator("li").allInnerTexts()
  expect(lines).toHaveLength(3)
  for (const line of lines) {
    expect(line).toContain("Costo por porción")
    expect(line).not.toMatch(/Costo por porción\D*0[.,]00(?!\d)/)
  }

  await dialog.getByRole("button", { name: "Ver Mis Recetas" }).click()
  await expect(dialog).toBeHidden()
  for (const name of names) await expect(page.getByText(name).first()).toBeVisible({ timeout: 30_000 })
  expect(errors).toEqual([])
  fs.rmSync(file, { force: true })
})
