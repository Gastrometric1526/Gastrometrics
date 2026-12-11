import { describe, it, expect, beforeEach } from "vitest"
import { updateIngredientPriceAndRecalculate, recalculateAfterIngredientChanges } from "./recalculate"
import { repriceRecipeLines } from "./recipe-lines"
import { saveIngredients, getIngredients } from "./storage/ingredients"
import { saveRecipes, getRecipes } from "./storage/recipes"
import type { Ingredient } from "@/types/ingredient"
import type { Recipe, RecipeIngredient } from "@/types/recipe"

// docs/384 (auditoría externa): al cambiar el precio de un insumo, la base quedaba con el costo
// nuevo (totalCost) pero cada línea de la receta conservaba su costo viejo (unitCost, extension).
// La Ficha suma las líneas y el PDF las lee: mostraban L 25 / L 85 con L 45 / L 150 en la base.
// Estas pruebas exigen que líneas y total coincidan, con un cálculo independiente.

const businessId = "biz-lines"

function ingredient(id: string, purchasePrice: number, netContent: number, extra: Partial<Ingredient> = {}): Ingredient {
  return {
    id,
    name: id,
    category: "VERDURAS",
    unit: "gramos",
    pricing: { purchasePrice, netContent, pricePerUnit: purchasePrice / netContent, lastUpdated: "2026-12-01T00:00:00.000Z" },
    supplier: "",
    metadata: { createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", version: 1 },
    ...extra,
  } as unknown as Ingredient
}

/** Línea como la guarda la Ficha: con el costo que tenía el insumo ese día. */
function line(ingredientId: string, quantity: number, pricePerUnit: number): RecipeIngredient {
  return {
    id: `l-${ingredientId}`,
    ingredientId,
    name: ingredientId,
    category: "VERDURAS",
    quantity,
    unit: "gramos",
    measure: "g",
    cost: 0,
    unitCost: pricePerUnit,
    costPerMeasure: pricePerUnit,
    extension: quantity * pricePerUnit,
  }
}

const sumLines = (r: Recipe) => r.ingredients.reduce((s, l) => s + (l.extension || 0), 0)
const recipe = (id: string) => getRecipes(businessId).find((r) => r.id === id)!

beforeEach(() => localStorage.clear())

describe("las líneas de la receta se recalculan junto con el total", () => {
  it("cambio de precio de compra: cada línea y el total coinciden con el cálculo a mano", async () => {
    saveIngredients([ingredient("carne", 250, 1000), ingredient("cebolla", 20, 1000)], businessId)
    saveRecipes(
      [
        {
          id: "plato",
          name: "Carne encebollada",
          classification: "Plato fuerte",
          yieldAmount: 1,
          yieldUnit: "porciones",
          totalCost: 25 + 2,
          costPerServing: 27,
          pricingMethod: "food_cost",
          targetFoodCostPercent: 30,
          ingredients: [line("carne", 100, 0.25), line("cebolla", 100, 0.02)],
        } as unknown as Recipe,
      ],
      businessId,
    )

    await updateIngredientPriceAndRecalculate(businessId, "carne", 430)

    const r = recipe("plato")
    const carne = r.ingredients.find((l) => l.ingredientId === "carne")!
    // A mano: 430 ÷ 1000 g = 0.43 por g; 100 g → 43. Cebolla sin cambio: 100 × 0.02 = 2.
    expect(carne.unitCost).toBeCloseTo(0.43, 9)
    expect(carne.costPerMeasure).toBeCloseTo(0.43, 9)
    expect(carne.extension).toBeCloseTo(43, 9)
    expect(r.totalCost).toBeCloseTo(45, 9)
    expect(sumLines(r)).toBeCloseTo(r.totalCost, 9)
  })

  it("cambio del contenido del envase (mismo precio): las líneas también cambian", async () => {
    const before = [ingredient("queso", 100, 1000)]
    saveIngredients(before, businessId)
    saveRecipes(
      [
        {
          id: "pizza",
          name: "Pizza",
          classification: "Plato fuerte",
          yieldAmount: 2,
          yieldUnit: "porciones",
          totalCost: 20,
          costPerServing: 10,
          ingredients: [line("queso", 200, 0.1)],
        } as unknown as Recipe,
      ],
      businessId,
    )
    // El envase de L 100 ahora trae 500 g, no 1000 g: el gramo cuesta el doble.
    const after = [ingredient("queso", 100, 500)]
    saveIngredients(after, businessId)
    await recalculateAfterIngredientChanges(businessId, before, after)

    const r = recipe("pizza")
    expect(r.ingredients[0].unitCost).toBeCloseTo(0.2, 9)
    expect(r.ingredients[0].extension).toBeCloseTo(40, 9) // 200 g × 0.20
    expect(r.totalCost).toBeCloseTo(40, 9)
    expect(r.costPerServing).toBeCloseTo(20, 9)
    expect(sumLines(r)).toBeCloseTo(r.totalCost, 9)
  })

  it("subreceta: la línea del plato que la usa toma el nuevo costo de la subreceta", async () => {
    saveIngredients(
      [
        ingredient("tomate", 20, 1000),
        // Ingrediente vinculado a la subreceta: 20 de costo ÷ 10 porciones = 2 cada una.
        ingredient("salsa-ing", 2, 1, { unit: "unidad", recipeId: "salsa" }),
      ],
      businessId,
    )
    saveRecipes(
      [
        {
          id: "salsa",
          name: "Salsa",
          classification: "Sub Receta / produccion (Mise en place)",
          yieldAmount: 10,
          yieldUnit: "porciones",
          totalCost: 20,
          costPerServing: 2,
          ingredients: [line("tomate", 1000, 0.02)],
        } as unknown as Recipe,
        {
          id: "pasta",
          name: "Pasta",
          classification: "Plato fuerte",
          yieldAmount: 1,
          yieldUnit: "porciones",
          totalCost: 4,
          costPerServing: 4,
          ingredients: [{ ...line("salsa-ing", 2, 2), unit: "porciones", measure: "porc" }],
        } as unknown as Recipe,
      ],
      businessId,
    )

    await updateIngredientPriceAndRecalculate(businessId, "tomate", 40)

    // A mano: tomate 0.04 × 1000 = 40 → 4 por porción de salsa; pasta = 2 × 4 = 8.
    expect(recipe("salsa").ingredients[0].extension).toBeCloseTo(40, 9)
    expect(sumLines(recipe("salsa"))).toBeCloseTo(recipe("salsa").totalCost, 9)
    const pastaLine = recipe("pasta").ingredients[0]
    expect(pastaLine.unitCost).toBeCloseTo(4, 9)
    expect(pastaLine.extension).toBeCloseTo(8, 9)
    expect(recipe("pasta").totalCost).toBeCloseTo(8, 9)
    expect(sumLines(recipe("pasta"))).toBeCloseTo(recipe("pasta").totalCost, 9)
    // El ingrediente de la subreceta quedó al día (de ahí sale la línea del plato).
    expect(getIngredients(businessId).find((i) => i.id === "salsa-ing")?.pricing.pricePerUnit).toBeCloseTo(4, 9)
  })
})

describe("repriceRecipeLines: recetas guardadas antes de la corrección", () => {
  it("pone cada línea al precio actual del insumo y deja igual las que no tienen insumo", () => {
    const byId = new Map([["carne", ingredient("carne", 430, 1000)]])
    const stale = [line("carne", 100, 0.25), { ...line("x", 1, 5), ingredientId: null }]
    const fresh = repriceRecipeLines(stale, byId)
    expect(fresh[0].unitCost).toBeCloseTo(0.43, 9)
    expect(fresh[0].extension).toBeCloseTo(43, 9)
    expect(fresh[1]).toBe(stale[1])
    // No cambia lo que no tiene que cambiar: devuelve la misma línea si ya estaba al día.
    expect(repriceRecipeLines(fresh, byId)[0]).toBe(fresh[0])
  })
})

describe("withCurrentLineCosts: el PDF usa una sola fuente", () => {
  it("líneas, costo total y costo por porción salen de los precios actuales", async () => {
    const { withCurrentLineCosts } = await import("./recipe-lines")
    const byId = new Map([["carne", ingredient("carne", 430, 1000)], ["cebolla", ingredient("cebolla", 20, 1000)]])
    // Receta de antes de la corrección: la cascada ya le puso el total nuevo (45), las líneas no.
    const stale = {
      id: "plato",
      yieldAmount: 2,
      totalCost: 45,
      costPerServing: 22.5,
      unitPrice: 150,
      ingredients: [line("carne", 100, 0.25), line("cebolla", 100, 0.02)],
    } as unknown as Recipe
    const fresh = withCurrentLineCosts(stale, byId)
    expect(fresh.totalCost).toBeCloseTo(45, 9)
    expect(fresh.costPerServing).toBeCloseTo(22.5, 9)
    expect(sumLines(fresh)).toBeCloseTo(fresh.totalCost, 9)
    expect(fresh.unitPrice).toBe(150) // el precio guardado no se toca
    expect(stale.ingredients[0].extension).toBe(25) // no cambia la receta guardada
  })
})

describe("revisión cruzada (docs/386)", () => {
  it("si la persona NO recalculó, la Ficha y el PDF muestran lo mismo que Mis Recetas (costo de antes)", async () => {
    const { withCurrentLineCosts } = await import("./recipe-lines")
    // Precio nuevo en Ingredientes, pero la persona dijo «no» a recalcular: líneas y total siguen en 27.
    const byId = new Map([["carne", ingredient("carne", 430, 1000)], ["cebolla", ingredient("cebolla", 20, 1000)]])
    const kept = { id: "plato", yieldAmount: 2, totalCost: 27, costPerServing: 13.5, unitPrice: 85, ingredients: [line("carne", 100, 0.25), line("cebolla", 100, 0.02)] } as unknown as Recipe
    const shown = withCurrentLineCosts(kept, byId)
    expect(shown.totalCost).toBe(27)
    expect(sumLines(shown)).toBeCloseTo(27, 9)
  })

  it("línea con el insumo borrado: la cascada cuenta lo mismo que la Ficha (Σ de las líneas)", async () => {
    saveIngredients([ingredient("carne", 250, 1000)], businessId)
    saveRecipes(
      [{ id: "plato", name: "Plato", classification: "Plato fuerte", yieldAmount: 1, yieldUnit: "porciones", totalCost: 35, costPerServing: 35, ingredients: [line("carne", 100, 0.25), line("borrado", 10, 1)] } as unknown as Recipe],
      businessId,
    )
    await updateIngredientPriceAndRecalculate(businessId, "carne", 430)
    // A mano: carne 43 + la línea del insumo borrado, que la Ficha sigue sumando (10).
    expect(recipe("plato").totalCost).toBeCloseTo(53, 9)
    expect(sumLines(recipe("plato"))).toBeCloseTo(recipe("plato").totalCost, 9)
  })

  it("rendimiento vacío: el costo por porción usa el peso de los ingredientes, como la Ficha (docs/326)", async () => {
    saveIngredients([ingredient("carne", 250, 1000)], businessId)
    saveRecipes(
      [{ id: "plato", name: "Plato", classification: "Plato fuerte", yieldAmount: 0, yieldUnit: "g", totalCost: 50, costPerServing: 0.25, ingredients: [line("carne", 200, 0.25)] } as unknown as Recipe],
      businessId,
    )
    await updateIngredientPriceAndRecalculate(businessId, "carne", 500)
    // A mano: 200 g × 0.50 = 100; rinde lo que pesa, 200 g → 0.50 por g (antes daba 100 «por porción»).
    expect(recipe("plato").totalCost).toBeCloseTo(100, 9)
    expect(recipe("plato").costPerServing).toBeCloseTo(0.5, 9)
  })
})
