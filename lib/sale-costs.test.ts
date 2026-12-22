import { describe, expect, it } from "vitest"
import { fillSaleCosts, saleRefUnitCost } from "@/lib/sale-costs"
import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import type { SalesImport, SalesImportLine } from "@/types/sales-import"

// Casos calculados a mano (docs/381).
const recipe = (id: string, costPerServing: number) => ({ id, costPerServing, totalCost: costPerServing, yieldAmount: 1 }) as unknown as Recipe
const recipes = [recipe("burger", 70), recipe("queso", 12), recipe("postre", 25)]
const menus = [
  {
    id: "m1",
    name: "Menú",
    steps: [],
    items: [
      { id: "i1", recipeId: "burger", enabled: true },
      { id: "i2", recipeId: "postre", enabled: true },
    ],
  },
] as unknown as Menu[]

const line = (over: Partial<SalesImportLine>): SalesImportLine => ({
  id: "x",
  rawDishName: "x",
  recipeId: null,
  quantity: 1,
  unitPrice: 100,
  revenue: 100,
  theoreticalCost: 0,
  ...over,
})
const day = (lines: SalesImportLine[], over: Partial<SalesImport> = {}): SalesImport => ({
  id: "d",
  businessId: "b",
  fileName: "x",
  importedAt: "x",
  periodStart: null,
  periodEnd: null,
  totalRevenue: 0,
  totalTheoreticalCost: 0,
  lineCount: lines.length,
  unmatchedDishNames: [],
  lines,
  ...over,
})

describe("saleRefUnitCost", () => {
  it("receta = costo por porción; menú = suma de sus platos; sin vínculo = 0", () => {
    expect(saleRefUnitCost({ recipeId: "burger" }, recipes, menus)).toBe(70)
    expect(saleRefUnitCost({ menuId: "m1" }, recipes, menus)).toBe(95)
    expect(saleRefUnitCost({ recipeId: null }, recipes, menus)).toBe(0)
  })
})

describe("fillSaleCosts (docs/381)", () => {
  it("línea nueva: costo de su receta con extras; menú: costo del menú", () => {
    const next = day([
      line({ id: "a", recipeId: "burger", quantity: 2, modifiers: [{ name: "Queso", recipeId: "queso", quantity: 1, price: 20 }] }),
      line({ id: "b", menuId: "m1", quantity: 1 }),
      line({ id: "c", quantity: 3 }),
    ])
    const out = fillSaleCosts(next, null, recipes, menus)
    // 2 × (70 + 12) = 164; 1 × 95 = 95; sin receta = 0
    expect(out.lines.map((l) => l.theoreticalCost)).toEqual([164, 95, 0])
    expect(out.totalTheoreticalCost).toBe(259)
  })
  it("línea que ya estaba: conserva su costo por unidad aunque llegue en 0 (y lo escala si cambia la cantidad)", () => {
    const prev = day([line({ id: "a", recipeId: "burger", quantity: 2, theoreticalCost: 120 })])
    const next = day([line({ id: "a", recipeId: "burger", quantity: 3, theoreticalCost: 0 }), line({ id: "n", recipeId: "postre", quantity: 1 })])
    const out = fillSaleCosts(next, prev, recipes, menus)
    // a: 3 × (120 ÷ 2) = 180 (el costo de cuando se vendió, no el de hoy); n: 25
    expect(out.lines.map((l) => l.theoreticalCost)).toEqual([180, 25])
    expect(out.totalTheoreticalCost).toBe(205)
  })
  it("línea que ya estaba pero cambió sus extras: costo de hoy con los extras nuevos", () => {
    const prev = day([line({ id: "a", recipeId: "burger", quantity: 2, theoreticalCost: 120 })])
    const next = day([line({ id: "a", recipeId: "burger", quantity: 2, modifiers: [{ name: "Queso", recipeId: "queso", quantity: 1 }] })])
    // 2 × (70 + 12) = 164
    expect(fillSaleCosts(next, prev, recipes, menus).lines[0].theoreticalCost).toBe(164)
  })
  it("línea que cambió de plato: costo de hoy del plato nuevo", () => {
    const prev = day([line({ id: "a", recipeId: "burger", quantity: 1, theoreticalCost: 60 })])
    const out = fillSaleCosts(day([line({ id: "a", recipeId: "postre", quantity: 1 })]), prev, recipes, menus)
    expect(out.lines[0].theoreticalCost).toBe(25)
  })
  it("anulaciones: cuenta nueva con su costo (0 si no se preparó); cuenta vieja conserva el suyo", () => {
    const voidOf = (reason: "waste" | "not_made" | "courtesy", cost = 0) => ({ name: "Hamburguesa", quantity: 2, reason, cost, value: 400, recipeId: "burger", extras: [{ recipeId: "queso", quantity: 1 }] })
    const prev = day([], { tickets: [{ id: "t-old", channel: "dine_in", table: null, guests: null, time: null, waiter: null, payment: null, discount: 0, tip: 0, voids: [voidOf("waste", 150)] }] })
    const next = day([], {
      tickets: [
        { id: "t-old", channel: "dine_in", table: null, guests: null, time: null, waiter: null, payment: null, discount: 0, tip: 0, voids: [voidOf("waste")] },
        { id: "t-new", channel: "dine_in", table: null, guests: null, time: null, waiter: null, payment: null, discount: 0, tip: 0, voids: [voidOf("courtesy"), voidOf("not_made")] },
      ],
    })
    const out = fillSaleCosts(next, prev, recipes, menus)
    expect(out.tickets?.[0].voids?.[0].cost).toBe(150)
    // 2 × (70 + 12) = 164
    expect(out.tickets?.[1].voids?.map((v) => v.cost)).toEqual([164, 0])
  })
})

describe("menuForCost (servidor, docs/381)", () => {
  it("un menú guardado sin la marca «enabled» cuenta sus platos, igual que normalizeMenu", async () => {
    const { menuForCost } = await import("@/lib/menu-cost")
    const raw = { id: "m2", name: "Viejo", items: [{ id: "a", recipeId: "burger" }, { id: "b", recipeId: "postre", enabled: false }] }
    expect(saleRefUnitCost({ menuId: "m2" }, recipes, [menuForCost(raw)])).toBe(70)
  })
})

it("restores historical packaging costs and computes new ones from private channel settings", () => {
  const ticket = (id: string, packagingCost: number) => ({ id, channel: "takeaway" as const, table: null, guests: null, time: null, waiter: null, payment: null, discount: 0, tip: 0, packagingCost })
  const before = day([], { tickets: [ticket("old", 12)] })
  const next = day([], { tickets: [ticket("old", 0), ticket("new", 999)] })
  const result = fillSaleCosts(next, before, recipes, menus, { channels: [{ id: "takeaway", pricePercent: 0, enabled: true, packagingCost: 17 }] })
  expect(result.tickets?.map((t) => t.packagingCost)).toEqual([12, 17])
})
