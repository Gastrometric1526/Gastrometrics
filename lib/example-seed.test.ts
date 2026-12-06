import { describe, it, expect } from "vitest"
import { EXAMPLE_INGREDIENT_NAMES, EXAMPLE_RECIPE_NAMES, isExampleIngredientName, isExampleRecipeName, notExampleNames } from "./example-seed"
import { SEED_CONTENT } from "./example-seed-content"

// El ingrediente y la receta de ejemplo los siembra la app, no la persona: /admin no los
// cuenta como creados por ella (pedido del dueño, docs/379).
describe("datos de ejemplo", () => {
  it("reconoce la receta y los 2 ingredientes de ejemplo en los 6 idiomas", () => {
    for (const lang of ["es", "en", "da", "fr", "pt", "zh"] as const) {
      expect(isExampleRecipeName(SEED_CONTENT[lang].recipeName)).toBe(true)
      expect(isExampleIngredientName(SEED_CONTENT[lang].chickenName)).toBe(true)
      expect(isExampleIngredientName(SEED_CONTENT[lang].oilName)).toBe(true)
    }
    expect(EXAMPLE_RECIPE_NAMES).toHaveLength(6)
    expect(EXAMPLE_INGREDIENT_NAMES).toHaveLength(12)
  })

  it("lo de la persona cuenta, aunque se parezca", () => {
    expect(isExampleRecipeName("Pollo a la plancha")).toBe(false)
    expect(isExampleRecipeName("Ejemplo: Pollo a la plancha con papas")).toBe(false)
    expect(isExampleIngredientName("Pechuga de pollo")).toBe(false)
    expect(isExampleRecipeName(null)).toBe(false)
  })

  it("arma la lista de PostgREST con cada nombre entre comillas", () => {
    const list = notExampleNames(["Ejemplo: Pollo a la plancha", "Pechuga de pollo (ejemplo)"])
    expect(list).toBe('("Ejemplo: Pollo a la plancha","Pechuga de pollo (ejemplo)")')
    expect(notExampleNames(['a "b"'])).toBe('("a \\"b\\"")')
  })
})
