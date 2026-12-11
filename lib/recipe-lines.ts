import type { Ingredient } from "@/types/ingredient"
import type { RecipeIngredient } from "@/types/recipe"

/**
 * Pone cada línea de una receta al precio actual de su insumo (docs/384): costo por unidad,
 * costo por medida y extensión = cantidad × precio por unidad, la misma fórmula de la Ficha
 * al elegir un insumo. La Ficha y el PDF suman estas líneas: si la cascada solo cambiaba el
 * total, mostraban el costo viejo. Una línea sin insumo, con el insumo borrado o ya al día
 * se devuelve tal cual (mismo objeto).
 */
export function repriceRecipeLines(lines: RecipeIngredient[], ingredientsById: Map<string, Ingredient>): RecipeIngredient[] {
  return lines.map((line) => {
    const ing = line.ingredientId ? ingredientsById.get(line.ingredientId) : undefined
    if (!ing) return line
    const price = ing.pricing?.pricePerUnit || 0
    const extension = (line.quantity || 0) * price
    if (line.unitCost === price && line.costPerMeasure === price && line.extension === extension) return line
    return { ...line, unitCost: price, costPerMeasure: price, extension }
  })
}

/** Costo de producción de las líneas: Σ extensión (lo mismo que muestra la Ficha). */
export function linesProductionCost(lines: RecipeIngredient[]): number {
  return lines.reduce((sum, line) => sum + (line.extension || 0), 0)
}

/**
 * Copia de la receta con las líneas al precio actual y el costo total y por porción sacados de
 * esas mismas líneas (docs/384): el PDF lee las líneas para la tabla y el total para las cifras,
 * y antes podía mezclar uno viejo con uno nuevo. No toca el precio de venta guardado.
 */
export function withCurrentLineCosts<R extends { ingredients?: RecipeIngredient[]; totalCost: number; costPerServing?: number; yieldAmount: number }>(
  recipe: R,
  ingredientsById: Map<string, Ingredient>,
): R {
  const ingredients = repriceRecipeLines(recipe.ingredients ?? [], ingredientsById)
  const totalCost = linesProductionCost(ingredients)
  return { ...recipe, ingredients, totalCost, costPerServing: recipe.yieldAmount > 0 ? totalCost / recipe.yieldAmount : totalCost }
}
