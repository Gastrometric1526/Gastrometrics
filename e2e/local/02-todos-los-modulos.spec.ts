/**
 * Cada módulo de la app con sesión, ya con datos (después de 01): abre sin errores de la
 * página ni de la consola, y nada se sale del ancho en computadora ni en un celular de
 * 360 px (lo que docs/352 dejó pendiente de ver con sesión). Corre contra el Supabase
 * local (docs/357).
 */

import { test, expect } from "./fixtures"
import { expectCleanLayout, expectFilledRows, expectNoHorizontalOverflow } from "../helpers"
import { MODULES } from "./modules"


// Los textos de cada idioma se descargan aparte (docs/359): en inglés la app debe verse en
// inglés, no quedarse en español ni mostrar claves crudas.
test("la app en inglés descarga y muestra sus textos (docs/359)", async ({ page, context, errors }) => {
  await context.addInitScript(() => localStorage.setItem("app_language", "en"))
  await page.goto("/dashboard", { waitUntil: "networkidle" })
  const nav = page.locator('[data-tour="sidebar"]')
  await expect(nav).toContainText("Ingredients")
  await expect(nav).not.toContainText("Ingredientes")
  await expect(page.locator("body")).not.toContainText(/\b(nav|dashboard|ficha)_[a-z_]+\b/)
  await expect(page.locator("html")).toHaveAttribute("lang", "en")
  expect(errors).toEqual([])
})

for (const size of [
  { name: "computadora", width: 1280, height: 900 },
  { name: "celular", width: 360, height: 780 },
]) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } })
    for (const m of MODULES) {
      test(`${m.path} abre sin errores y nada se sale del ancho`, async ({ page, errors }) => {
        await page.goto(m.path, { waitUntil: "networkidle" })
        expect(new URL(page.url()).pathname).not.toMatch(/^\/login/)
        await expect(page.locator("main").first()).toContainText(m.text)
        await expectNoHorizontalOverflow(page)
        // docs/363: nada cortado ni montado, tampoco el menú lateral.
        await expectCleanLayout(page)
        // docs/425: las filas de cifras y tarjetas siempre llenas, sin huecos al final.
        await expectFilledRows(page)
        expect(errors, `errores en ${m.path}`).toEqual([])
      })
    }
  })
}
