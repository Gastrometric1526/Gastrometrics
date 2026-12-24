import type { Ingredient } from "@/types/ingredient"
import type { Recipe } from "@/types/recipe"

/** A snapshot-local lookup: never retain another business/account's catalogue. */
export interface RecipeCatalogIndex {
  ingredientsById: ReadonlyMap<string, Ingredient>
  recipesById: ReadonlyMap<string, Recipe>
}

export function createRecipeCatalogIndex(ingredients: readonly Ingredient[], recipes: readonly Recipe[]): RecipeCatalogIndex {
  const ingredientsById = new Map(ingredients.map((i) => [i.id, i]))
  const recipesById = new Map<string, Recipe>()
  // Legacy lookup was Array.find(), so keep the first if corrupt data repeats an ID.
  for (const recipe of recipes) if (!recipesById.has(recipe.id)) recipesById.set(recipe.id, recipe)
  return { ingredientsById, recipesById }
}
