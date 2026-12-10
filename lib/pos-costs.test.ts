import { describe, expect, it } from "vitest"
import { buildPosSale, orderWithCurrentCosts, orderWithoutCosts } from "@/lib/pos"
import { fillSaleCosts } from "@/lib/sale-costs"
import type { SalesImport } from "@/types/sales-import"
import type { Menu } from "@/lib/types/menus"
import type { PosOrder } from "@/types/pos"
import type { Recipe } from "@/types/recipe"

// docs/381: el pedido compartido del POS no lleva costos; se ponen al cobrar. Calculado a mano.
const recipes = [
  { id: "burger", costPerServing: 70, totalCost: 70, yieldAmount: 1 },
  { id: "queso", costPerServing: 12, totalCost: 12, yieldAmount: 1 },
  { id: "postre", costPerServing: 25, totalCost: 25, yieldAmount: 1 },
] as unknown as Recipe[]
const menus = [{ id: "m1", name: "Menú", steps: [], items: [{ id: "a", recipeId: "burger", enabled: true }, { id: "b", recipeId: "postre", enabled: true }] }] as unknown as Menu[]

const queso = { extraId: "e", name: "Queso", price: 20, recipeId: "queso", quantity: 1 }
const order: PosOrder = {
  id: "o",
  tableId: "t",
  tableLabel: "5",
  areaName: null,
  channel: "dine_in",
  guests: 2,
  waiter: null,
  openedAt: "2026-12-10T18:00:00.000Z",
  status: "open",
  updatedAt: "2026-12-10T18:00:00.000Z",
  items: [
    { id: "i1", sourceType: "recipe", refId: "burger", name: "Hamburguesa", seat: 1, quantity: 2, unitPrice: 200, unitCost: 70, extras: [queso], note: null, status: "sent", sentAt: null, readyAt: null },
    { id: "i2", sourceType: "menu", refId: "m1", name: "Menú", seat: 2, quantity: 1, unitPrice: 300, unitCost: 95, extras: [], note: null, status: "sent", sentAt: null, readyAt: null },
  ],
  voids: [
    { id: "v", itemId: "x", sourceType: "recipe", refId: "burger", name: "Hamburguesa", seat: 1, quantity: 1, unitPrice: 220, unitCost: 82, extras: [queso], reason: "waste", at: "2026-12-10T18:10:00.000Z" },
  ],
}

describe("POS sin costos en el pedido guardado (docs/381)", () => {
  it("orderWithoutCosts: platos y anulaciones sin costo; lo demás igual", () => {
    const saved = orderWithoutCosts(order)
    expect(saved.items.map((i) => i.unitCost)).toEqual([0, 0])
    expect(saved.voids?.map((v) => v.unitCost)).toEqual([0])
    expect(saved.items.map((i) => i.unitPrice)).toEqual([200, 300])
  })

  it("al cobrar, el costo sale de hoy: igual que si el pedido lo hubiera guardado", () => {
    const fromSaved = buildPosSale(orderWithCurrentCosts(orderWithoutCosts(order), recipes, menus), { seats: null, payment: "cash", discount: 0, tip: 0 }, recipes, "2026-12-10T06:00:00.000Z", "t")
    // 2 × (70 + 12) = 164; menú 70 + 25 = 95; anulación 1 × (70 + 12) = 82
    expect(fromSaved.lines.map((l) => l.theoreticalCost)).toEqual([164, 95])
    expect(fromSaved.ticket.voids?.[0].cost).toBe(82)
    const original = buildPosSale(order, { seats: null, payment: "cash", discount: 0, tip: 0 }, recipes, "2026-12-10T06:00:00.000Z", "t")
    expect(fromSaved.lines.map((l) => l.theoreticalCost)).toEqual(original.lines.map((l) => l.theoreticalCost))
  })

  it("el descuento baja la venta, nunca el costo", () => {
    const withDiscount = buildPosSale(order, { seats: null, payment: "cash", discount: 100, tip: 0 }, recipes, "2026-12-10T06:00:00.000Z", "t")
    expect(withDiscount.lines.map((l) => l.theoreticalCost)).toEqual([164, 95])
    expect(withDiscount.ticket.voids?.[0].cost).toBe(82)
  })

  it("mesero sin costos: su aparato cobra con costos en 0 y el servidor pone los mismos que el dueño", () => {
    // Lo que tiene el mesero: recetas con costos en 0 (las leyó recortadas).
    const blind = recipes.map((r) => ({ ...r, costPerServing: 0, totalCost: 0 })) as Recipe[]
    const sale = buildPosSale(orderWithCurrentCosts(orderWithoutCosts(order), blind, menus), { seats: null, payment: "card", discount: 50, tip: 0 }, blind, "2026-12-10T06:00:00.000Z", "t")
    expect(sale.lines.map((l) => l.theoreticalCost)).toEqual([0, 0])
    const dayOf = { id: "d", lines: sale.lines, tickets: [sale.ticket], totalTheoreticalCost: 0 } as unknown as SalesImport
    const onServer = fillSaleCosts(dayOf, null, recipes, menus)
    expect(onServer.lines.map((l) => l.theoreticalCost)).toEqual([164, 95])
    expect(onServer.tickets?.[0].voids?.[0].cost).toBe(82)
    expect(onServer.totalTheoreticalCost).toBe(259)
  })
})
