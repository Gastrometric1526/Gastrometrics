/**
 * Costo de las ventas que guarda un invitado sin «Ver costos» (docs/381).
 *
 * El Mesero y el Cajero (plantillas sin costos, docs/304) cobran en el POS o anotan ventas a
 * mano. Como ya no reciben los costos de las recetas, el costo de cada línea lo pone el
 * servidor al guardar, con las mismas funciones que usa la app (costo por porción de la receta,
 * costo del menú vendido y de los extras unidos a una receta). Puro, probado en
 * sale-costs.test.ts.
 *
 * - Línea que ya estaba guardada: conserva su costo por unidad (si cambia la cantidad, el costo
 *   se escala), igual que al volver a abrir un registro (`draftTicketsFromImport`).
 * - Línea nueva (o que cambió de plato): costo de hoy de su receta o menú, más sus extras.
 * - Anulaciones de una cuenta nueva: igual que `ticketVoid` (lib/pos.ts), 0 si no se preparó.
 */

import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import type { SalesImport, SalesImportLine, SalesTicket, SalesTicketVoid } from "@/types/sales-import"
import { getMenuUnitPriceAndCost, recipeServingCost } from "./menu-cost"
import { ruleFor, type ChannelProfile } from "./sales-channels"
import { modifiersUnitCost } from "./pos-modifiers"

const round2 = (n: number) => Math.round(n * 100) / 100

/** Costo de UNA unidad del plato o menú vendido, sin extras. */
export function saleRefUnitCost(ref: { recipeId?: string | null; menuId?: string | null }, recipes: Recipe[], menus: Menu[]): number {
  if (ref.menuId) {
    const menu = menus.find((m) => m.id === ref.menuId)
    return menu ? getMenuUnitPriceAndCost(menu, recipes).cost : 0
  }
  if (ref.recipeId) return recipeServingCost(recipes.find((r) => r.id === ref.recipeId))
  return 0
}

/** Mismo plato y mismos extras: el costo por unidad guardado sigue valiendo. */
function sameDish(a: SalesImportLine, b: SalesImportLine): boolean {
  const extras = (l: SalesImportLine) => JSON.stringify((l.modifiers ?? []).map((m) => [m.recipeId ?? null, m.quantity ?? 1]))
  return (a.recipeId ?? null) === (b.recipeId ?? null) && (a.menuId ?? null) === (b.menuId ?? null) && extras(a) === extras(b)
}

function freshLineCost(line: SalesImportLine, recipes: Recipe[], menus: Menu[]): number {
  const unit = saleRefUnitCost(line, recipes, menus) + modifiersUnitCost(line.modifiers, recipes)
  return line.quantity * unit
}

function freshVoidCost(v: SalesTicketVoid, recipes: Recipe[], menus: Menu[]): number {
  if (v.reason === "not_made") return 0
  const extras = (v.extras ?? []).reduce((sum, e) => sum + recipeServingCost(recipes.find((r) => r.id === e.recipeId)) * e.quantity, 0)
  return round2((saleRefUnitCost(v, recipes, menus) + extras) * v.quantity)
}

/**
 * El registro de ventas con los costos puestos por el servidor. `prev` = lo que había en la
 * base (null si es nuevo). Lo que mandó el navegador como costo no cuenta: llega en 0.
 */
export function fillSaleCosts(next: SalesImport, prev: SalesImport | null, recipes: Recipe[], menus: Menu[], profile?: ChannelProfile | null): SalesImport {
  const prevLines = new Map((prev?.lines ?? []).map((l) => [l.id, l]))
  const lines = (next.lines ?? []).map((line) => {
    const before = prevLines.get(line.id)
    if (before && sameDish(before, line)) {
      const unit = before.quantity > 0 ? before.theoreticalCost / before.quantity : 0
      return { ...line, theoreticalCost: line.quantity * unit }
    }
    return { ...line, theoreticalCost: freshLineCost(line, recipes, menus) }
  })

  const prevTickets = new Map((prev?.tickets ?? []).map((t) => [t.id, t]))
  const tickets = next.tickets?.map((ticket): SalesTicket => {
    const before = prevTickets.get(ticket.id)
    const packagingCost = before?.channel === ticket.channel ? before?.packagingCost : profile !== undefined && ticket.channel ? ruleFor(profile, ticket.channel)?.packagingCost : undefined
    const restored = { ...ticket, packagingCost }
    if (!ticket.voids?.length) return restored
    const voids = ticket.voids.map((v, i) => {
      const old = before?.voids?.[i]
      if (old && old.name === v.name && old.quantity === v.quantity && old.reason === v.reason) return { ...v, cost: old.cost }
      return { ...v, cost: freshVoidCost(v, recipes, menus) }
    })
    return { ...restored, voids }
  })

  return {
    ...next,
    lines,
    ...(tickets ? { tickets } : {}),
    totalTheoreticalCost: lines.reduce((sum, l) => sum + l.theoreticalCost, 0),
  }
}
