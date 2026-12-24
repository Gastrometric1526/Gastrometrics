import { referencedIngredientIds } from "./ingredient-recipe-usage"
import type { Ingredient } from "@/types/ingredient"
import type { Recipe } from "@/types/recipe"
import type { Menu } from "@/lib/types/menus"

/** Read-only grouping of the global inventory. Includes every enabled option and
 * nested sub-recipes; cycles and missing links cannot silently imply completeness. */
export function inventoryMenuScope(menu: Menu | undefined, ingredients: readonly Ingredient[], recipes: readonly Recipe[]) {
  const ids = new Set<string>()
  const missing = new Set<string>()
  const ingredientById = new Map(ingredients.map(i => [i.id, i]))
  const recipeById = new Map(recipes.map(r => [r.id, r]))
  const done = new Set<string>()
  const visiting = new Set<string>()
  const visit = (recipeId: string) => {
    if (visiting.has(recipeId)) { missing.add(recipeId); return }
    if (done.has(recipeId)) return
    const recipe = recipeById.get(recipeId)
    if (!recipe) { missing.add(recipeId); return }
    visiting.add(recipeId)
    for (const id of referencedIngredientIds(recipe)) {
      ids.add(id)
      const ingredient = ingredientById.get(id)
      if (!ingredient) { missing.add(id); continue }
      const linked = ingredient.recipeId || ingredient.recipeData?.originalRecipeId
      if (linked) visit(linked)
    }
    for (const child of recipe.productContents ?? []) if (child.quantity > 0) visit(child.recipeId)
    visiting.delete(recipeId)
    done.add(recipeId)
  }
  for (const row of menu?.items ?? []) if (row.enabled !== false) visit(row.recipeId)
  return { ids, complete: !!menu && missing.size === 0, missing: [...missing] }
}
export type InventoryMenuOption = { id: string; name: string; ids: ReadonlySet<string>; complete: boolean }
export function inventoryMenuOptions(menus: readonly Menu[], ingredients: readonly Ingredient[], recipes: readonly Recipe[]): InventoryMenuOption[] {
  return menus.map(menu => ({ id: menu.id, name: menu.name, ...inventoryMenuScope(menu, ingredients, recipes) }))
}
