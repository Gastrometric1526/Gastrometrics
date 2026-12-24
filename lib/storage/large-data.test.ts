import { describe, it, expect, vi } from "vitest"
import { ensureIngredientsLoaded, getIngredients } from "./ingredients"
import { ensureRecipesLoaded, getRecipes } from "./recipes"
import { previewIngredientCostChanges } from "../recalculate"

const db = vi.hoisted(() => {
  const business = "test-large"
  const id = (n: number) => String(n).padStart(6, "0")
  const ingredients = Array.from({ length: 1634 }, (_, n) => ({
    id: "ing-" + id(n), name: "Ingredient " + n, category: "VERDURAS", business_id: business,
    data: { unit: "gramos", pricing: { purchasePrice: 10, netContent: 1000, pricePerUnit: 0.01, lastUpdated: "" }, metadata: { createdAt: "", updatedAt: "", version: 1 } },
  }))
  const recipes = Array.from({ length: 1634 }, (_, n) => ({
    id: "recipe-" + id(n), name: "Recipe " + n, classification: "Platos fuertes", business_id: business, is_sub_recipe: false,
    data: { yieldAmount: 1, totalCost: 5, costPerServing: 5, unitPrice: 50, ingredients: [{ ingredientId: "ing-" + id(n), quantity: 500 }] },
  }))
  return {
    business,
    tables: {
      ingredients: [...ingredients, { ...ingredients[0], id: "foreign", business_id: "another-business" }],
      recipes: [...recipes, { ...recipes[0], id: "foreign", business_id: "another-business" }],
    },
  }
})
vi.mock("./team-data", () => ({ usesTeamRoute: async () => false }))
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({
    from(table: keyof typeof db.tables) {
      let rows = [...(db.tables[table] || [])]
      return {
        select() { return this },
        eq(_col: string, val: string) { rows = rows.filter(r => r.business_id === val); return this },
        is() { rows = rows.filter(r => r.business_id == null); return this },
        order() { rows.sort((a, b) => a.id.localeCompare(b.id)); return this },
        gt(_col: string, after: string) { rows = rows.filter(r => r.id > after); return this },
        async limit(count: number) { return { data: rows.slice(0, Math.min(1000, count)), error: null } },
      }
    },
  }),
}))

describe("large business reads", () => {
  it("loads 1634 rows and includes a recipe beyond the first page in the cost cascade", async () => {
    await Promise.all([ensureIngredientsLoaded(db.business), ensureRecipesLoaded(db.business)])
    const ingredients = getIngredients(db.business)
    const recipes = getRecipes(db.business)
    expect(ingredients).toHaveLength(1634)
    expect(recipes).toHaveLength(1634)
    expect(ingredients.every(row => row.businessId === db.business)).toBe(true)
    expect(recipes.every(row => row.businessId === db.business)).toBe(true)
    const changed = ingredients.map(row => row.id === "ing-001633" ? { ...row, pricing: { ...row.pricing, purchasePrice: 20, pricePerUnit: 0.02 } } : row)
    const preview = previewIngredientCostChanges(db.business, changed)
    expect(preview.affectedRecipes.map(row => row.recipeId)).toEqual(["recipe-001633"])
    expect(preview.affectedRecipes[0].newCost).toBeCloseTo(10)
    expect(getRecipes(db.business).find(row => row.id === "recipe-001633")?.totalCost).toBeCloseTo(5)
  })
})
