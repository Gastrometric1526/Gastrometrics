import type { Unit } from "@/types/ingredient"
import type { ParsedIngredient } from "./parse-recipe"

/**
 * Precio escrito en la ficha ("Harina 0.500 Kg $11.00") → precio por la unidad de compra
 * del ingrediente nuevo (docs/151). Vacío si la ficha no traía costo. Archivo aparte para que
 * el diálogo no cargue todo el guardado de varias recetas (docs/415).
 */
export function priceFromSheet(p: Pick<ParsedIngredient, "unitCost" | "baseAmount" | "quantity">, unit: Unit): string {
  if (!p.unitCost || !p.baseAmount || !(p.quantity > 0)) return ""
  const perBase = p.unitCost / (p.baseAmount / p.quantity) // por g, ml o unidad
  const unitBase = unit === "kilogramos" || unit === "litros" ? 1000 : 1
  const price = Math.round(perBase * unitBase * 100) / 100
  return price > 0 ? String(price) : ""
}
