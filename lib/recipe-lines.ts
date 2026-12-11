import type { Ingredient } from "@/types/ingredient"
import type { RecipeIngredient } from "@/types/recipe"
import { scaleBaseYield } from "@/lib/yield-units"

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
 * ¿Las líneas ya no suman el costo guardado? Es la marca de una receta de antes de docs/384 (la
 * cascada cambiaba el total y no las líneas). Si suman lo mismo, la receta está al día o la
 * persona eligió NO recalcular al cambiar un precio: se respeta lo guardado, igual que en Mis
 * Recetas y el resto de la app (docs/386).
 */
export function linesOutOfStep(recipe: { ingredients?: RecipeIngredient[]; totalCost?: number }): boolean {
  return Math.abs(linesProductionCost(recipe.ingredients ?? []) - (recipe.totalCost || 0)) > 0.005
}

/** Líneas para mostrar en la Ficha: al precio actual solo si no cuadraban con el total guardado. */
export function linesToShow(recipe: { ingredients?: RecipeIngredient[]; totalCost?: number }, ingredientsById: Map<string, Ingredient>): RecipeIngredient[] {
  const lines = recipe.ingredients ?? []
  return linesOutOfStep(recipe) ? repriceRecipeLines(lines, ingredientsById) : lines
}

/**
 * Copia de la receta con las líneas al precio actual y el costo total y por porción sacados de
 * esas mismas líneas (docs/384): el PDF lee las líneas para la tabla y el total para las cifras,
 * y antes podía mezclar uno viejo con uno nuevo. No toca el precio de venta guardado. Solo si las
 * líneas no cuadraban con el total (`linesOutOfStep`); si cuadran, la receta va tal cual.
 */
export function withCurrentLineCosts<R extends { ingredients?: RecipeIngredient[]; totalCost: number; costPerServing?: number; yieldAmount: number }>(
  recipe: R,
  ingredientsById: Map<string, Ingredient>,
): R {
  if (!linesOutOfStep(recipe)) return recipe
  const ingredients = repriceRecipeLines(recipe.ingredients ?? [], ingredientsById)
  const totalCost = linesProductionCost(ingredients)
  return { ...recipe, ingredients, totalCost, costPerServing: totalCost / scaleBaseYield({ ...recipe, ingredients }) }
}
