import type { Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import { referencedIngredientIds } from "./ingredient-recipe-usage"
import { getPackageContent } from "./beverage"
import { unitAbbreviations } from "@/types/ingredient"

/** Restrict bulk replacement to physical ingredients with identical base units.
 * Measured beverages must have their actual serving line; package size must match.
 * No conversion, deletion, or change of serving quantity is inferred. */
export function replacementCandidate(source: Ingredient, target: Ingredient): boolean {
  return source.id !== target.id && source.unit === target.unit &&
    !source.recipeId && !source.recipeData?.originalRecipeId &&
    !target.recipeId && !target.recipeData?.originalRecipeId &&
    Number.isFinite(target.pricing?.pricePerUnit) && target.pricing.pricePerUnit >= 0
}

export function replaceSelectedIngredientLines(recipes: Recipe[], source: Ingredient, target: Ingredient, selected: ReadonlySet<string>): Recipe[] {
  if (!replacementCandidate(source, target) || !selected.size) throw new Error("replacement-incompatible")
  const selectedRows = recipes.filter(r => selected.has(r.id))
  if (selectedRows.length !== selected.size) throw new Error("replacement-stale")
  for (const recipe of selectedRows) {
    if (!referencedIngredientIds(recipe).has(source.id) || recipe.metadata?.syncedFrom) throw new Error("replacement-stale")
    const lines = recipe.ingredients?.filter(line => line.ingredientId === source.id) ?? []
    if (!lines.length || lines.some(line => !Number.isFinite(line.quantity) || line.quantity < 0 ||
      ![source.unit, unitAbbreviations[source.unit]].includes(line.unit))) throw new Error("replacement-incompatible")
    if (recipe.beverage?.mode === "measure" || recipe.beverage?.mode === "package") {
      if (recipe.beverage.sourceIngredientId !== source.id || recipe.ingredients.length !== 1) throw new Error("replacement-incompatible")
      if (recipe.beverage.mode === "package" && getPackageContent(source) !== getPackageContent(target)) throw new Error("replacement-incompatible")
      recipe.beverage = { ...recipe.beverage, sourceIngredientId: target.id }
    }
    recipe.ingredients = recipe.ingredients.map(line => line.ingredientId === source.id ? {
      ...line, ingredientId: target.id, name: target.name, category: target.category,
    } : line)
  }
  return recipes
}
