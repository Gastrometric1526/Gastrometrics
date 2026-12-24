import { describe, expect, it, vi } from "vitest"
import { saveIngredients, getIngredients } from "./storage/ingredients"
import * as recipeStorage from "./storage/recipes"
import { planReplacementCascade, recalculateAfterIngredientChanges, updateIngredientPricesAndRecalculate, updateIngredientPriceAndRecalculate } from "./recalculate"
import { CostCascadeCycleError } from "./cost-cascade-order"
import type { Ingredient } from "@/types/ingredient"
import type { Recipe } from "@/types/recipe"

const ing = (id: string, unit = 1, recipeId?: string): Ingredient => ({
  id, name: id, unit: "gramos", category: "ACEITES", supplier: "",
  pricing: { purchasePrice: unit, netContent: 1, pricePerUnit: unit, lastUpdated: "" },
  metadata: { createdAt: "", updatedAt: "", version: 1 },
  ...(recipeId ? { recipeId } : {}),
}) as Ingredient
const recipe = (id: string, ids: string[], sub = false): Recipe => ({
  id, name: id, classification: sub ? "Sub Receta / produccion (Mise en place)" : "Plato fuerte",
  isSubRecipe: sub, yieldAmount: 1, yieldUnit: "g", totalCost: ids.length, costPerServing: ids.length,
  unitPrice: 100, pricingMethod: "food_cost", targetFoodCostPercent: 30,
  ingredients: ids.map(ingredientId => ({ ingredientId, quantity: 1, unit: "gramos" })),
}) as unknown as Recipe

describe("cost cascade integrity 466", () => {
  it("replacement recalculates only the selected recipe plus downstream subrecipe consumers, even if same price", () => {
    const catalogue=[ing("old",1),ing("new",5),ing("linked",1,"sub")]
    const recipes=[recipe("selected",["new"]),recipe("sub",["new"],true),recipe("dependent",["linked"]),recipe("already-new",["new"]),recipe("unselected",["old"])]
    const result=planReplacementCascade("replace-selected",recipes,catalogue,["selected","sub"])
    expect(result.recipes.map(r=>r.id).sort()).toEqual(["dependent","selected","sub"])
    expect(result.recipes.find(r=>r.id==="dependent")?.totalCost).toBe(5)
    expect(result.linked.map(i=>i.id)).toEqual(["linked"])
    expect(recipes.find(r=>r.id==="already-new")?.totalCost).toBe(1)
    expect(recipes.find(r=>r.id==="unselected")?.totalCost).toBe(1)
  })

  it("501 independent changed ingredients affect all 501 recipes without truncation", async () => {
    const b = "cap-501"
    const before = Array.from({ length: 501 }, (_, n) => ing(`i${n}`))
    const after = before.map(i => ing(i.id, 2))
    await saveIngredients(before, b)
    await recipeStorage.saveRecipes(before.map(i => recipe(`r${i.id}`, [i.id])), b)
    await saveIngredients(after, b)
    const result = await recalculateAfterIngredientChanges(b, before, after)
    expect(result.affectedRecipes).toHaveLength(501)
    expect(recipeStorage.getRecipes(b).every(r => r.totalCost === 2)).toBe(true)
  })

  it("a shared diamond is computed at final cost once; unrelated rows are not sent", async () => {
    const b = "diamond-batch"
    await saveIngredients([ing("a"), ing("b"), ing("link-1", 1, "sub-1"), ing("link-2", 1, "sub-2"), ing("other")], b)
    await recipeStorage.saveRecipes([
      recipe("dish", ["link-1", "link-2"]), recipe("untouched", ["other"]),
      recipe("sub-2", ["b"], true), recipe("sub-1", ["a"], true),
    ], b)
    const write = vi.spyOn(recipeStorage, "saveRecipeRows")
    try {
      const result = await updateIngredientPricesAndRecalculate(b, [{ id: "a", price: 4 }, { id: "b", price: 5 }])
      expect(result.affectedRecipes.map(r => r.recipeId).sort()).toEqual(["dish", "sub-1", "sub-2"])
      expect(recipeStorage.getRecipes(b).find(r => r.id === "dish")?.totalCost).toBe(9)
      expect(write).toHaveBeenCalledTimes(1)
      expect(write.mock.calls[0][0].map(r => r.id).sort()).toEqual(["dish", "sub-1", "sub-2"])
    } finally { write.mockRestore() }
  })

  it("a linked cost that does not change does not rewrite downstream sale prices", async () => {
    const b = "unchanged-link"
    await saveIngredients([ing("a"), ing("link-1", 1, "sub-1")], b)
    await recipeStorage.saveRecipes([recipe("dish", ["link-1"]), recipe("sub-1", ["a"], true)], b)
    const result = await updateIngredientPriceAndRecalculate(b, "a", 1)
    expect(result.affectedRecipes.map(r => r.recipeId)).toEqual(["sub-1"])
  })

  it("reachable cycles reject before changing price or cost", async () => {
    const b = "cycle-safe"
    await saveIngredients([ing("source"), ing("la", 1, "ra"), ing("lb", 1, "rb")], b)
    await recipeStorage.saveRecipes([recipe("ra", ["source", "lb"], true), recipe("rb", ["la"], true)], b)
    const write = vi.spyOn(recipeStorage, "saveRecipeRows")
    try {
      await expect(updateIngredientPriceAndRecalculate(b, "source", 8)).rejects.toBeInstanceOf(CostCascadeCycleError)
      expect(getIngredients(b).find(i => i.id === "source")?.pricing.purchasePrice).toBe(1)
      expect(write).not.toHaveBeenCalled()
    } finally { write.mockRestore() }
  })

  it("a rejected recipe write rejects the operation and does not announce a success", async () => {
    const b = "failed-cascade"
    await saveIngredients([ing("source")], b)
    await recipeStorage.saveRecipes([recipe("dish", ["source"])], b)
    const write = vi.spyOn(recipeStorage, "saveRecipeRows").mockRejectedValueOnce(new Error("network"))
    const listener = vi.fn()
    window.addEventListener("priceRecalculated", listener)
    try {
      await expect(updateIngredientPriceAndRecalculate(b, "source", 9)).rejects.toThrow("network")
      expect(listener).not.toHaveBeenCalled()
      expect(recipeStorage.getRecipes(b)[0].totalCost).toBe(1)
    } finally { write.mockRestore(); window.removeEventListener("priceRecalculated", listener) }
  })

  it("same-browser concurrent price changes serialize rather than overwrite shared costs", async () => {
    const b = "parallel-cascade"
    await saveIngredients([ing("a"), ing("b")], b)
    await recipeStorage.saveRecipes([recipe("dish", ["a", "b"])], b)
    await Promise.all([updateIngredientPriceAndRecalculate(b, "a", 3), updateIngredientPriceAndRecalculate(b, "b", 7)])
    expect(recipeStorage.getRecipes(b)[0].totalCost).toBe(10)
  })
})
