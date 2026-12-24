import { describe, expect, it } from "vitest"
import { findIngredientRecipeUsage, recipesUsingAnyIngredient } from "./ingredient-recipe-usage"
import { SUBRECIPE_CLASSIFICATION, type Recipe, type RecipeIngredient } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"

const rec = (id: string, ids: Array<string | null>, opts: Partial<Recipe> = {}) => ({
  id,
  name: id,
  classification: "",
  ingredients: ids.map(ingredientId => ({ ingredientId } as RecipeIngredient)),
  ...opts,
}) as Recipe
const ing = (id: string, recipeId?: string) => ({ id, recipeId }) as Ingredient

describe("ingredient recipe usage", () => {
  it("uses stable IDs, ignores orphan/name-only lines, and deduplicates a recipe's rows", () => {
    const uses = findIngredientRecipeUsage("a", [ing("a"), ing("b")], [
      rec("used", ["a", "a"]),
      rec("other", ["b", null], { name: "a" }),
    ])
    expect(uses).toEqual([{ id: "used", name: "used", direct: true, isSubRecipe: false }])
  })

  it("follows multiple levels of subrecipes and labels direct use first", () => {
    const ingredients = [ing("egg"), ing("mayo", "mayo-recipe"), ing("dressing", "dressing-recipe")]
    const recipes = [
      rec("mayo-recipe", ["egg"], { classification: SUBRECIPE_CLASSIFICATION }),
      rec("dressing-recipe", ["mayo"], { isSubRecipe: true }),
      rec("salad", ["dressing"]),
      rec("sandwich", ["egg", "mayo"]),
    ]
    expect(findIngredientRecipeUsage("egg", ingredients, recipes)).toEqual([
      { id: "mayo-recipe", name: "mayo-recipe", direct: true, isSubRecipe: true },
      { id: "sandwich", name: "sandwich", direct: true, isSubRecipe: false },
      { id: "dressing-recipe", name: "dressing-recipe", direct: false, isSubRecipe: true },
      { id: "salad", name: "salad", direct: false, isSubRecipe: false },
    ])
    // Seleccionar la subreceta como ingrediente no lista su receta de origen:
    // muestra aquellas donde efectivamente se consume.
    expect(findIngredientRecipeUsage("dressing", ingredients, recipes).map(x => x.id)).toEqual(["salad"])
  })

  it("handles cyclic and duplicate subrecipe links without hanging or repeating recipes", () => {
    const ingredients = [ing("x"), ing("a", "r-a"), ing("a2", "r-a"), ing("b", "r-b")]
    const recipes = [rec("r-a", ["x", "b"]), rec("r-b", ["a", "a2"]), rec("other", ["b", "a"])]
    expect(findIngredientRecipeUsage("x", ingredients, recipes).map(x => [x.id, x.direct])).toEqual([
      ["r-a", true], ["other", false], ["r-b", false],
    ])
  })

  it("recognizes legacy recipeData links and beverage source ingredients", () => {
    const legacy = { id: "sub", recipeData: { originalRecipeId: "legacy" } } as Ingredient
    const recipes = [rec("legacy", ["a"]), rec("parent", ["sub"]), rec("wine", [], { beverage: { mode: "measure", sourceIngredientId: "a" } })]
    expect(findIngredientRecipeUsage("a", [legacy], recipes).map(x => [x.id, x.direct])).toEqual([
      ["legacy", true], ["wine", true], ["parent", false],
    ])
    expect(findIngredientRecipeUsage("unused", [legacy], recipes)).toEqual([])
  })

  it("blocks bulk deletion for any selected direct reference, including legacy beverage sources", () => {
    const recipes = [rec("meal", ["x", "x"]), rec("wine", [], { beverage: { mode: "package", sourceIngredientId: "y" } }), rec("unrelated", ["z"])]
    expect(recipesUsingAnyIngredient(recipes, new Set(["x", "y"])).map(r => r.id)).toEqual(["meal", "wine"])
    expect(recipesUsingAnyIngredient(recipes, new Set(["other"]))).toEqual([])
  })

  it.each([1000,1634])("detects a deletion-blocking reference in the last of %s recipes", count => {
    const recipes = Array.from({length: count}, (_, i) => rec("recipe-"+i, [i===count-1 ? "target" : "other"]))
    const ingredients = [ing("target"), ing("other")]
    expect(findIngredientRecipeUsage("target", ingredients, recipes).map(x=>x.id)).toEqual(["recipe-"+(count-1)])
    expect(recipesUsingAnyIngredient(recipes,new Set(["target"])).map(x=>x.id)).toEqual(["recipe-"+(count-1)])
  })

  it("does not return cost data and tolerates missing recipe references", () => {
    const recipes = [rec("meal", ["x"], { totalCost: 123, unitPrice: 456 }), rec("unrelated", ["missing"])]
    const result = findIngredientRecipeUsage("x", [ing("missing", "deleted")], recipes)
    expect(result).toEqual([{ id: "meal", name: "meal", direct: true, isSubRecipe: false }])
  })
})
