import { describe, expect, it } from "vitest"
import type { Recipe } from "@/types/recipe"
import { independentScaledRecipe, scaledRecipeCopyName } from "./recipe-scale-copy"
import { scaleRecipeLine } from "./pax-scaling"

const original = {
  id: "original", name: "Salsa", classification: "Subreceta", yieldUnit: "g", yieldAmount: 1000, servings: 1,
  ingredients: [{ id: "line", ingredientId: "tomato", quantity: 800, unit: "gramos", extension: 8 }],
  metadata: { createdAt: "old", updatedAt: "old", version: 5, syncedFrom: { businessId: "other", recipeId: "related" } },
  businessId: "main", originalBusinessId: "other", subRecipeId: "old-ingredient",
} as unknown as Recipe

describe("independent scaled production recipe", () => {
  it("uses target-based multiplier and preserves existing source identity and links", () => {
    const name = scaledRecipeCopyName(original, 1000, 1200)
    expect(name).toBe("Salsa ×1.2")
    const scaled = {...original, yieldAmount: 1200, ingredients: original.ingredients.map(line => scaleRecipeLine(line, 1.2))}
    const copy = independentScaledRecipe(scaled, original, 1000, "new", name, true)
    expect(copy).toMatchObject({id: "new", name, yieldAmount: 1200, metadata: {copiedFrom: "original", version: 1}, originalSnapshot: {yieldAmount:1000, yieldUnit:"g", sourceName:"Salsa"}})
    expect(copy.ingredients[0].ingredientId).toBe("tomato")
    expect(copy.ingredients[0].quantity).toBe(960)
    expect(copy.originalSnapshot?.ingredients[0].quantity).toBe(800)
    expect(copy.metadata.syncedFrom).toBeUndefined()
    expect(copy.subRecipeId).toBeUndefined()
    expect(original.name).toBe("Salsa")
    expect(original.yieldAmount).toBe(1000)
    expect(scaledRecipeCopyName(copy, 1200, 2000)).toBe("Salsa ×2")
  })
  it("does not point an unsaved source at a nonexistent record", () => {
    const copy = independentScaledRecipe({...original, yieldAmount: 500}, original, 1000, "new", "Salsa ×0.5", false)
    expect(copy.metadata.copiedFrom).toBeUndefined()
    expect(copy.yieldAmount).toBe(500)
  })
})
