import type { Ingredient } from "@/types/ingredient"
import { SUBRECIPE_CLASSIFICATION, type Recipe } from "@/types/recipe"

/** Datos de navegación, sin precios ni otros datos administrativos de la receta. */
export interface IngredientRecipeUsage {
  id: string
  name: string
  isSubRecipe: boolean
  direct: boolean
}

type LinkedIngredient = Pick<Ingredient, "id" | "recipeId" | "recipeData">
type RecipeWithIngredients = Pick<Recipe, "id" | "name" | "classification" | "isSubRecipe" | "ingredients" | "beverage">

/** Referencias directas, incluyendo bebidas antiguas por medida/envase. */
export function referencedIngredientIds(recipe: RecipeWithIngredients): Set<string> {
  const ids = new Set((recipe.ingredients ?? []).map((item) => item.ingredientId).filter((id): id is string => !!id))
  if (recipe.beverage?.mode === "measure" || recipe.beverage?.mode === "package") {
    const source = recipe.beverage.sourceIngredientId
    if (source) ids.add(source)
  }
  return ids
}

export function recipesUsingAnyIngredient<R extends RecipeWithIngredients>(recipes: readonly R[], ingredientIds: ReadonlySet<string>): R[] {
  return recipes.filter(recipe => [...referencedIngredientIds(recipe)].some(id => ingredientIds.has(id)))
}

/**
 * Encuentra las recetas que consumen este ingrediente, directamente o mediante
 * una subreceta. Recibe exclusivamente las colecciones del negocio activo.
 * Un índice inverso evita recorrer todas las recetas por cada subreceta;
 * cada ingrediente y receta se visita una sola vez (incluso si hay un ciclo).
 */
export function findIngredientRecipeUsage(
  ingredientId: string,
  ingredients: readonly LinkedIngredient[],
  recipes: readonly RecipeWithIngredients[],
): IngredientRecipeUsage[] {
  const recipesByIngredient = new Map<string, RecipeWithIngredients[]>()
  const linkedByRecipe = new Map<string, string[]>()

  for (const recipe of recipes) {
    for (const id of referencedIngredientIds(recipe)) {
      const users = recipesByIngredient.get(id) ?? []
      users.push(recipe)
      recipesByIngredient.set(id, users)
    }
  }

  for (const ingredient of ingredients) {
    const recipeId = ingredient.recipeId || ingredient.recipeData?.originalRecipeId
    if (!recipeId) continue
    const linked = linkedByRecipe.get(recipeId) ?? []
    linked.push(ingredient.id)
    linkedByRecipe.set(recipeId, linked)
  }

  const queue = [ingredientId]
  const seen = new Set(queue)
  const result = new Map<string, IngredientRecipeUsage>()
  for (let i = 0; i < queue.length; i++) {
    // Se empieza por el ingrediente mismo: si una receta tiene las dos formas
    // de uso, la etiqueta «directo» prevalece y solo aparece una vez.
    for (const recipe of recipesByIngredient.get(queue[i]) ?? []) {
      if (result.has(recipe.id)) continue
      result.set(recipe.id, {
        id: recipe.id,
        name: recipe.name,
        isSubRecipe: recipe.isSubRecipe === true || recipe.classification === SUBRECIPE_CLASSIFICATION,
        direct: i === 0,
      })
      for (const linkedId of linkedByRecipe.get(recipe.id) ?? []) {
        if (seen.has(linkedId)) continue
        seen.add(linkedId)
        queue.push(linkedId)
      }
    }
  }

  return [...result.values()].sort((a, b) => Number(b.direct) - Number(a.direct) || a.name.localeCompare(b.name))
}
