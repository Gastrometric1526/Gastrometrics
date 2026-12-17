/**
 * Reportes desde el Dashboard del dueño (docs/428). Puro, cubierto por pruebas.
 *
 * - `ownBusinesses`: los negocios que creó la cuenta. La lista de negocios también trae aquellos
 *   donde la persona es invitada; esos no son suyos y no se suman a su Dashboard personal.
 * - `summarizeBusiness`: la fila de cada negocio en «Tus negocios», con las mismas funciones que
 *   Finanzas (venta neta sin ISV incluido, food cost teórico y margen solo de lo vinculado,
 *   docs/305) y el valor del inventario con el método del negocio (docs/313). Nunca otra fórmula.
 */

import { aggregateSalesByDish, linkedContribution, salesCoverage } from "@/lib/sales-analytics"
import { valueInventory, type ValuationMethod } from "@/lib/inventory-valuation"
import { buildPackageContentLookup } from "@/lib/inventory-value"
import type { SalesImport } from "@/types/sales-import"
import type { Recipe } from "@/types/recipe"
import type { Menu } from "@/lib/types/menus"
import type { Ingredient } from "@/types/ingredient"
import type { InventoryItem, InventorySnapshot } from "@/types/inventory"

export function ownBusinesses<T extends { ownerId?: string | null }>(businesses: T[], userId: string | null | undefined): T[] {
  return businesses.filter((b) => !b.ownerId || (!!userId && b.ownerId === userId))
}

export interface BusinessSummary {
  /** Venta neta (sin el ISV incluido en precios Food Cost %) de todo lo registrado. */
  netRevenue: number
  /** Costo teórico ÷ venta neta vinculada × 100; null sin ventas vinculadas. */
  theoreticalCostPercent: number | null
  /** Venta neta vinculada − comisión − costo teórico. */
  contributionMargin: number
  /** % de la venta sin receta ni menú (su costo no se conoce). */
  unlinkedPercent: number
  inventoryValue: number
  /** Fecha del último conteo (inicial o final), sin contar las compras. */
  lastCountAt: string | null
  periodStart: string | null
  periodEnd: string | null
}

export function summarizeBusiness(input: {
  salesImports: SalesImport[]
  recipes: Recipe[]
  menus: Menu[]
  inventory: InventoryItem[]
  ingredients: Ingredient[]
  inventoryHistory: InventorySnapshot[]
  valuationMethod: ValuationMethod
}): BusinessSummary {
  const dishes = aggregateSalesByDish(input.salesImports, input.recipes, input.menus)
  const revenue = dishes.reduce((s, d) => s + d.revenue, 0)
  const tax = dishes.reduce((s, d) => s + (d.tax || 0), 0)
  const linked = linkedContribution(dishes)
  const coverage = salesCoverage(dishes)
  const starts = input.salesImports.map((i) => i.periodStart).filter(Boolean) as string[]
  const ends = input.salesImports.map((i) => i.periodEnd).filter(Boolean) as string[]
  const counts = input.inventoryHistory.filter((s) => s.type !== "purchase").map((s) => s.date)
  const latest = (list: string[]) => list.reduce<string | null>((a, b) => (!a || Date.parse(b) > Date.parse(a) ? b : a), null)
  const earliest = (list: string[]) => list.reduce<string | null>((a, b) => (!a || Date.parse(b) < Date.parse(a) ? b : a), null)
  const round = (n: number) => Math.round(n * 100) / 100
  return {
    netRevenue: round(revenue - tax),
    theoreticalCostPercent: linked.netRevenue > 0 ? Math.round((linked.theoreticalCost / linked.netRevenue) * 1000) / 10 : null,
    contributionMargin: round(linked.contributionMargin),
    unlinkedPercent: coverage.unlinkedPercent,
    inventoryValue: round(valueInventory(input.inventory, input.ingredients, buildPackageContentLookup(input.ingredients)).totals[input.valuationMethod]),
    lastCountAt: latest(counts),
    periodStart: earliest(starts),
    periodEnd: latest(ends),
  }
}
