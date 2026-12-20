/**
 * Productos sin receta en los cálculos (docs/438). Para vender, descontar inventario, sumar
 * costos e impuestos, un producto se presenta como una receta de una porción (`withProducts`): así
 * lo leen las MISMAS funciones del POS, el registro manual, las facturas, Finanzas y el stock
 * teórico. No hay una segunda fórmula de nada.
 *
 * «Sin costo» (un servicio sin costo escrito, un producto cuyo ingrediente no tiene precio, un
 * paquete al que le falta el costo de algo) nunca es costo cero: su venta queda fuera del margen,
 * igual que una venta sin receta (docs/305).
 */

import type { Ingredient } from "@/types/ingredient"
import type { Product } from "@/types/product"
import type { Recipe } from "@/types/recipe"
import { recipeServingCost } from "@/lib/menu-cost"

const PREFIX = "product:"
const MAX_DEPTH = 10

/** El id con que se guarda en una línea de venta (`recipeId`). */
export const productRef = (id: string): string => `${PREFIX}${id}`
export const isProductRef = (recipeId: string | null | undefined): boolean => !!recipeId?.startsWith(PREFIX)
export const productIdOf = (recipeId: string): string => recipeId.slice(PREFIX.length)

interface Sources {
  products: Product[]
  recipes: Recipe[]
  ingredients: Ingredient[]
}

/** Costo de una unidad. null = sin costo (nunca 0). */
export function productUnitCost(product: Product, from: Sources, depth = 0): number | null {
  if (depth > MAX_DEPTH) return null
  const known = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null)
  if (product.kind === "service") return known(product.cost)
  if (product.kind === "purchased") {
    const ingredient = from.ingredients.find((i) => i.id === product.ingredientId)
    return known((product.quantity ?? 0) * (ingredient?.pricing?.pricePerUnit ?? 0))
  }
  let total = 0
  for (const c of product.contents ?? []) {
    if (!(c.quantity > 0)) continue
    const inner = c.refType === "product" ? from.products.find((p) => p.id === c.refId) : undefined
    const unit = c.refType === "product" ? (inner ? productUnitCost(inner, from, depth + 1) : null) : known(recipeServingCost(from.recipes.find((r) => r.id === c.refId)))
    if (unit === null) return null
    total += unit * c.quantity
  }
  return known(total)
}

/** ¿Este paquete se contiene a sí mismo, directo o por otro paquete? */
export function packageLoops(product: Product, products: Product[]): boolean {
  const seen = new Set<string>()
  const visit = (p: Product): boolean =>
    (p.contents ?? []).some((c) => {
      if (c.refType !== "product") return false
      if (c.refId === product.id) return true
      if (seen.has(c.refId)) return false
      seen.add(c.refId)
      const inner = products.find((x) => x.id === c.refId)
      return !!inner && visit(inner)
    })
  return visit(product)
}

export type ProductProblem = "name" | "price" | "ingredient" | "quantity" | "contents" | "loop"

/** Qué falta para guardar. El costo de un servicio es opcional. */
export function productProblems(product: Product, products: Product[]): ProductProblem[] {
  const out: ProductProblem[] = []
  if (!product.name.trim()) out.push("name")
  if (!(product.price > 0)) out.push("price")
  if (product.kind === "purchased") {
    if (!product.ingredientId) out.push("ingredient")
    if (!((product.quantity ?? 0) > 0)) out.push("quantity")
  }
  if (product.kind === "package") {
    if (!(product.contents ?? []).some((c) => c.quantity > 0)) out.push("contents")
    if (packageLoops(product, products)) out.push("loop")
  }
  return out
}

function asRecipe(product: Product, from: Sources): Recipe {
  const cost = productUnitCost(product, from)
  const ingredient = product.kind === "purchased" ? from.ingredients.find((i) => i.id === product.ingredientId) : undefined
  return {
    id: productRef(product.id),
    businessId: product.businessId,
    name: product.name,
    classification: "",
    isSubRecipe: false,
    product: { kind: product.kind, noCost: cost === null },
    yieldAmount: 1,
    yieldUnit: "un",
    ingredients: ingredient
      ? [{ id: `${product.id}-line`, ingredientId: ingredient.id, name: ingredient.name, category: ingredient.category, quantity: product.quantity ?? 0, unit: ingredient.unit, measure: ingredient.unit, cost: cost ?? 0, unitCost: ingredient.pricing?.pricePerUnit ?? 0, costPerMeasure: ingredient.pricing?.pricePerUnit ?? 0 }]
      : [],
    productContents:
      product.kind === "package"
        ? (product.contents ?? []).filter((c) => c.quantity > 0).map((c) => ({ recipeId: c.refType === "product" ? productRef(c.refId) : c.refId, quantity: c.quantity }))
        : undefined,
    totalCost: cost ?? 0,
    costPerServing: cost ?? 0,
    unitPrice: product.price,
    customUnitPrice: product.price,
    channelPrices: product.channelPrices,
    pricingMethod: "food_cost",
    isv: product.isv ?? 0,
    taxMode: product.taxMode,
    taxCategoryId: product.taxCategoryId,
  } as unknown as Recipe
}

/** Las recetas más los productos, para vender y para leer ventas. Sin productos, la misma lista. */
export function withProducts(recipes: Recipe[], products: Product[], ingredients: Ingredient[]): Recipe[] {
  if (products.length === 0) return recipes
  const from = { products, recipes, ingredients }
  return [...recipes, ...products.map((p) => asRecipe(p, from))]
}
