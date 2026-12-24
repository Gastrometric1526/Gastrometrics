/** Verifica los recorridos principales de cocina con las seis traducciones, en una pantalla estrecha.
 * Solo corre con la cuenta sintética de Supabase local. No cambia datos de negocio. */
import { test, expect } from "./fixtures"
import { expectCleanLayout, expectNoHorizontalOverflow } from "../helpers"

const languages = ["es", "en", "da", "fr", "pt", "zh"] as const
const ingredientsLabel = { es: "Ingredientes", en: "Ingredients", da: "Ingredienser", fr: "Ingrédients", pt: "Ingredientes", zh: "食材" } as const
const paths = ["/ingredientes", "/mis-recetas", "/menus", "/inventario", "/salon", "/estadisticas"]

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
        expect(errors, `errores en ${path} (${language})`).toEqual([])
      })
    }
  })
}
