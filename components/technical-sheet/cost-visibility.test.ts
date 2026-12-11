import { describe, expect, it } from "vitest"
import { readFileSync } from "fs"
import path from "path"

// docs/388: las capturas del manual mostraron que una persona invitada sin «Ver costos» veía el
// margen de contribución de la Ficha, y que el botón «Generar orden de compra» salía aunque no
// tuviera Órdenes de compra. El margen es un dato de costo (docs/304) y el botón lleva a un
// módulo que no tiene.
const sheet = readFileSync(path.join(__dirname, "index.tsx"), "utf8")
const view = readFileSync(path.join(__dirname, "..", "..", "app", "ficha-tecnica", "[id]", "page.tsx"), "utf8")

/** Texto desde `from` hacia atrás hasta `back` caracteres: dónde se abre el bloque que lo contiene. */
const before = (src: string, needle: string, back: number) => {
  const i = src.indexOf(needle)
  expect(i).toBeGreaterThan(-1)
  return src.slice(Math.max(0, i - back), i)
}

describe("Ficha Técnica: lo que ve un invitado sin costos", () => {
  it("el campo Margen de contribución solo se muestra con seeCosts", () => {
    expect(before(sheet, 'htmlFor="contributionMargin"', 220)).toMatch(/seeCosts &&/)
  })
  it("ningún hook de permisos va dentro de un || (cambia la cantidad de hooks y la página se cae)", () => {
    // docs/388: useFeatureAccess(a) || useFeatureAccess(b) dejaba la Ficha en «Application error»
    // cuando el primer permiso cambiaba al cargar. Cada hook se llama siempre, a una variable.
    expect(view).not.toMatch(/useFeatureAccess\([^)]*\)\s*(\|\||&&)\s*useFeatureAccess/)
  })
  it("«Generar orden de compra» solo con acceso a Órdenes de compra", () => {
    expect(before(view, 'router.push(`/business/${businessId}/ordenes-compra?fromRecipe', 400)).toMatch(/canAccessPurchaseOrders &&/)
  })
})
