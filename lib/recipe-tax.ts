/**
 * Cómo entra el impuesto en el precio de una receta (docs/437). Un solo sitio para todos los
 * cálculos: la Ficha, los PDF, Finanzas, el Menu Engineering y lo que se cobra.
 *
 * - Receta de antes (sin `taxMode`): igual que siempre. En Food Cost el ISV va dentro del precio;
 *   en 6 rubros es un rubro sobre el costo (docs/156).
 * - `taxMode` «included»: el precio guardado es lo que paga el cliente, impuesto incluido.
 * - `taxMode` «added»: el precio guardado es el de la carta sin impuesto; se suma al cobrar.
 *   En los dos, el impuesto deja de ser un rubro del costo en cualquier método.
 */
import { LEGACY_PRICING_METHOD } from "@/types/business"
import type { Recipe } from "@/types/recipe"

export type RecipeTaxFields = Pick<Recipe, "pricingMethod" | "isv" | "taxMode">

/** % de impuesto que se calcula sobre el precio (dentro o aparte). 0 si el ISV es un rubro del costo. */
export function priceTaxPercent(recipe: RecipeTaxFields | null | undefined): number {
  if (!recipe) return 0
  const onPrice = !!recipe.taxMode || (recipe.pricingMethod || LEGACY_PRICING_METHOD) === "food_cost"
  return onPrice ? Math.max(Number(recipe.isv) || 0, 0) : 0
}

/** % que el precio guardado ya lleva dentro. */
export function taxPercentInPrice(recipe: RecipeTaxFields | null | undefined): number {
  return recipe?.taxMode === "added" ? 0 : priceTaxPercent(recipe)
}

/** Lo que paga el cliente por un precio guardado: el mismo, o más el impuesto si va aparte. */
export function customerPaysFor(recipe: RecipeTaxFields | null | undefined, price: number): number {
  return recipe?.taxMode === "added" ? price * (1 + priceTaxPercent(recipe) / 100) : price
}
