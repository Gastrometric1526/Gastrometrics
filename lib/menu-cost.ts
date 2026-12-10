/**
 * Costo y precio de un menú vendido como una sola unidad y costo por porción de una receta.
 * Puro: lo usan la app (lib/menus.ts los re-exporta) y el servidor, que completa el costo de las
 * ventas que guarda un invitado sin «Ver costos» (docs/381).
 */

import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import { menuItemShares } from "./menu-shares"

/**
 * Precio y costo de vender UN menú completo como una sola unidad (docs/90, registro
 * manual de ventas sin POS) — no existía en ningún lado: app/menus/page.tsx solo
 * calcula el PROMEDIO por plato dentro del menú (getAveragePrice), útil para mostrar
 * "cuánto cuesta en promedio un plato de este menú", pero no "cuánto se cobra por
 * vender el menú entero una vez". Suma (no promedia) el precio/costo de cada ítem
 * habilitado — mismo criterio de precio que ya usa esa pantalla (priceOverride si el
 * usuario lo puso, si no el precio de venta ya calculado de la receta).
 */
export function getMenuUnitPriceAndCost(menu: Menu, recipes: Recipe[]): { price: number; cost: number } {
  // docs/314: un paso «elige uno» cuenta el promedio de sus opciones (cada plato × 1 ÷ N),
  // no la suma de todas. Los pasos «todos» suman como siempre.
  return menuItemShares(menu).reduce(
    (acc, item) => {
      const recipe = recipes.find((r) => r.id === item.recipeId)
      const price = item.priceOverride ?? recipe?.unitPrice ?? 0
      return { price: acc.price + price * item.share, cost: acc.cost + recipeServingCost(recipe) * item.share }
    },
    { price: 0, cost: 0 },
  )
}

/**
 * Costo por porción guardado, o costo total ÷ rendimiento si la receta no lo tiene
 * (docs/237): antes contaba 0 y el costo del menú vendido en Ventas salía de menos.
 */
export function recipeServingCost(recipe: Recipe | undefined): number {
  return recipe ? recipe.costPerServing ?? (recipe.totalCost || 0) / (recipe.yieldAmount > 0 ? recipe.yieldAmount : 1) : 0
}

/**
 * Un menú guardado, listo para costearlo en el servidor (docs/381). Solo lo que usa el costo:
 * ítems habilitados (los de antes, sin la marca, cuentan como habilitados, igual que
 * `normalizeMenu`) y sus pasos. `normalizeMenu` vive en lib/menus.ts, que no se puede importar
 * en el servidor.
 */
export function menuForCost(raw: { id: string; name?: string; steps?: unknown; items?: unknown }): Menu {
  const items = Array.isArray(raw.items) ? (raw.items as Record<string, unknown>[]) : []
  return {
    ...(raw as object),
    steps: Array.isArray(raw.steps) ? raw.steps : [],
    items: items.map((i) => ({ ...i, enabled: i.enabled !== false, priceOverride: i.priceOverride ?? null })),
  } as unknown as Menu
}
