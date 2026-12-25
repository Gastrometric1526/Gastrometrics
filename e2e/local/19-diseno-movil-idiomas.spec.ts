/** Verifica los recorridos principales de cocina con las seis traducciones, en una pantalla estrecha.
 * Solo corre con la cuenta sintética de Supabase local. No cambia datos de negocio. */
import { test, expect } from "./fixtures"
import { expectCleanLayout, expectNoHorizontalOverflow } from "../helpers"
import { MODULES } from "./modules"

const languages = ["es", "en", "da", "fr", "pt", "zh"] as const
const ingredientsLabel = { es: "Ingredientes", en: "Ingredients", da: "Ingredienser", fr: "Ingrédients", pt: "Ingredientes", zh: "食材" } as const
const paths = MODULES.map(m => m.path)

for (const language of languages) {
  test.describe(`Diseño de cocina móvil (${language})`, () => {
    test.use({ viewport: { width: 360, height: 780 } })
    for (const path of paths) {
      test(`${path}: navegación legible y sin desbordamientos`, async ({ page, context, errors }) => {
        await context.addInitScript((lang) => localStorage.setItem("app_language", lang), language)
        await page.goto(path, { waitUntil: "networkidle" })
        await expect(page.locator("html")).toHaveAttribute("lang", language)
        await expect(page.locator('[data-tour="sidebar"]')).toContainText(ingredientsLabel[language])
        await expect(page.locator("main").first()).not.toContainText(/\b(nav|dashboard|ficha|inventory|service)_[a-z_]+\b/)
        expect(new URL(page.url()).pathname).not.toMatch(/^\/login/)
        await expect(page.locator("main").first()).toBeVisible()
        await expectNoHorizontalOverflow(page)
        await expectCleanLayout(page)
        if (["/inventario", "/salon", "/ventas", "/estadisticas"].includes(path)) {
          // No horizontal tab strip hides another module on a narrow device.
          // Each existing tab stays reachable without guessing it is off-screen.
          const list = page.getByRole("tablist").first()
          if (await list.isVisible()) {
            const tabs = list.getByRole("tab")
            for (const tab of await tabs.all()) {
              const box = await tab.boundingBox()
              if (box) {
                expect(box.x).toBeGreaterThanOrEqual(-1)
                expect(box.x + box.width).toBeLessThanOrEqual(361)
              }
            }
          }
        }
        expect(errors, `errores en ${path} (${language})`).toEqual([])
      })
    }
  })
}
