import { describe, expect, it } from "vitest"
import { ownBusinesses, summarizeBusiness } from "./business-report"
import type { SalesImport } from "@/types/sales-import"
import type { InventorySnapshot } from "@/types/inventory"

const sale = (lines: { recipeId: string | null; revenue: number; cost: number }[], start = "2026-12-01"): SalesImport =>
  ({
    id: `imp-${start}`,
    businessId: "b1",
    fileName: "x",
    importedAt: `${start}T12:00:00.000Z`,
    periodStart: `${start}T12:00:00.000Z`,
    periodEnd: `${start}T12:00:00.000Z`,
    totalRevenue: 0,
    totalTheoreticalCost: 0,
    lineCount: lines.length,
    unmatchedDishNames: [],
    lines: lines.map((l, i) => ({ id: `l${i}`, rawDishName: `Plato ${i}`, recipeId: l.recipeId, quantity: 1, unitPrice: l.revenue, revenue: l.revenue, theoreticalCost: l.cost })),
  }) as SalesImport

describe("Reportes del Dashboard: solo los negocios de la cuenta (docs/428)", () => {
  it("deja fuera los negocios donde la persona es invitada", () => {
    const list = [
      { id: "a", ownerId: "yo" },
      { id: "b", ownerId: "otra" },
      { id: "c" }, // filas viejas sin dueño: de la cuenta
    ]
    expect(ownBusinesses(list, "yo").map((b) => b.id)).toEqual(["a", "c"])
  })
  it("sin saber quién es, no suma negocios con dueño", () => {
    expect(ownBusinesses([{ id: "a", ownerId: "yo" }], null)).toEqual([])
  })
})

describe("resumen de un negocio para «Tus negocios» (docs/428)", () => {
  it("usa las mismas cuentas que Finanzas: venta neta, food cost y margen solo de lo vinculado", () => {
    const s = summarizeBusiness({
      salesImports: [sale([{ recipeId: "r1", revenue: 100, cost: 30 }, { recipeId: null, revenue: 50, cost: 0 }])],
      recipes: [],
      menus: [],
      inventory: [],
      ingredients: [],
      inventoryHistory: [],
      valuationMethod: "last_purchase",
    })
    expect(s.netRevenue).toBe(150)
    expect(s.theoreticalCostPercent).toBe(30)
    expect(s.contributionMargin).toBe(70)
    expect(Math.round(s.unlinkedPercent)).toBe(33)
    expect(s.inventoryValue).toBe(0)
  })
  it("sin ventas: sin food cost ni período", () => {
    const s = summarizeBusiness({ salesImports: [], recipes: [], menus: [], inventory: [], ingredients: [], inventoryHistory: [], valuationMethod: "last_purchase" })
    expect(s.theoreticalCostPercent).toBeNull()
    expect(s.periodStart).toBeNull()
    expect(s.lastCountAt).toBeNull()
  })
  it("período = de la primera a la última venta; último conteo = el más reciente (no las compras)", () => {
    const snaps = [
      { id: "1", date: "2026-11-30T20:00:00.000Z", type: "initial" },
      { id: "2", date: "2026-12-10T20:00:00.000Z", type: "final" },
      { id: "3", date: "2026-12-12T20:00:00.000Z", type: "purchase" },
    ] as unknown as InventorySnapshot[]
    const s = summarizeBusiness({
      salesImports: [sale([{ recipeId: "r1", revenue: 10, cost: 3 }], "2026-12-01"), sale([{ recipeId: "r1", revenue: 10, cost: 3 }], "2026-12-05")],
      recipes: [],
      menus: [],
      inventory: [],
      ingredients: [],
      inventoryHistory: snaps,
      valuationMethod: "last_purchase",
    })
    expect(s.periodStart?.slice(0, 10)).toBe("2026-12-01")
    expect(s.periodEnd?.slice(0, 10)).toBe("2026-12-05")
    expect(s.lastCountAt).toBe("2026-12-10T20:00:00.000Z")
  })
})
