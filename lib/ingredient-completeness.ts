/**
 * Ingredientes sin datos (pedido del dueño, docs/421): uno sin precio deja las recetas que lo
 * usan sin su costo completo. Se avisa siempre: en «Qué hacer hoy» del Dashboard y arriba en
 * Ingredientes, con un filtro para verlos. Las filas que reflejan una subreceta no cuentan.
 */
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"

interface PricedIngredient {
  category?: string
  pricing?: { pricePerUnit?: number } | null
}

export function ingredientsMissingPrice<T extends PricedIngredient>(list: T[]): T[] {
  return list.filter((ing) => {
    if (ing.category === SUBRECIPE_CLASSIFICATION) return false
    const price = Number(ing.pricing?.pricePerUnit)
    return !(Number.isFinite(price) && price > 0)
  })
}
