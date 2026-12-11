import { describe, it, expect, afterEach } from "vitest"
import { laborCostForFinance, laborShiftCoverage, type StaffShift } from "./labor"
import { summarizeTickets } from "./manual-sales"
import type { SalesImport } from "@/types/sales-import"

// docs/386 (revisión cruzada): Finanzas arma el período con la medianoche LOCAL en UTC
// (new Date(...).toISOString()). Cortar ese texto o compararlo contra «AAAA-MM-DD» corría
// un día al este o al oeste de UTC. Se prueba en las dos zonas.
const original = process.env.TZ
afterEach(() => {
  process.env.TZ = original
})

const shift = (date: string): StaffShift => ({ id: date, staffId: "a", date, start: "08:00", end: "16:00", hours: 8, rate: 50 }) as unknown as StaffShift

for (const tz of ["America/Tegucigalpa", "Europe/Paris"]) {
  describe(`días del período en ${tz}`, () => {
    it("los turnos del 1 y del 30 de noviembre cuentan; el 31 de octubre no", () => {
      process.env.TZ = tz
      const from = new Date(2026, 10, 1).toISOString()
      const to = new Date(2026, 10, 30).toISOString()
      // A mano: 2 turnos × 8 h × 50 = 800; el del 31 de octubre está fuera.
      expect(laborCostForFinance([shift("2026-11-01"), shift("2026-11-30")], from, to, 0).cost).toBe(800)
      expect(laborCostForFinance([shift("2026-10-31")], from, to, 0).fromShifts).toBe(false)
      expect(laborShiftCoverage([shift("2026-11-01")], from, to, "2026-11-30").firstDay).toBe("2026-11-01")
    })

    it("los comensales del primer día del período cuentan", () => {
      process.env.TZ = tz
      const day1 = new Date(2026, 10, 1).toISOString()
      const imp = {
        id: "v", businessId: "main", source: "manual", periodStart: day1, periodEnd: day1, importedAt: day1,
        lines: [{ id: "l", rawDishName: "x", recipeId: null, quantity: 1, unitPrice: 100, revenue: 100, theoreticalCost: 0, ticketId: "t" }],
        tickets: [{ id: "t", guests: 3, table: "1" }],
      } as unknown as SalesImport
      expect(summarizeTickets([imp], { from: day1, to: new Date(2026, 10, 30).toISOString() }).guests).toBe(3)
    })
  })
}

describe("comensales del punto de equilibrio (docs/386)", () => {
  it("platos por comensal salen solo de las cuentas con comensales, no de todas las ventas", async () => {
    const { guestTicketDishes } = await import("./manual-sales")
    const { breakEvenFromPeriod } = await import("./break-even")
    const day = "2026-11-02"
    const manual = {
      id: "m", businessId: "main", source: "manual", periodStart: day, periodEnd: day, importedAt: day,
      lines: [
        { id: "a", rawDishName: "Pizza", recipeId: "pz", quantity: 2, unitPrice: 100, revenue: 200, theoreticalCost: 70, ticketId: "t" },
        { id: "b", rawDishName: "Agua", recipeId: null, quantity: 5, unitPrice: 20, revenue: 100, theoreticalCost: 0, ticketId: "t" },
        { id: "c", rawDishName: "Pizza", recipeId: "pz", quantity: 1, unitPrice: 100, revenue: 100, theoreticalCost: 35, ticketId: "t" },
      ],
      tickets: [{ id: "t", guests: 3 }],
    } as unknown as SalesImport
    // A mano: 3 platos con receta para 3 comensales → 1 plato por comensal (el agua no es plato vinculado).
    expect(guestTicketDishes([manual])).toBe(3)
    // 100 platos vendidos en total (POS sin comensales): el equilibrio de 172 platos = 172 comensales, no 5.
    const r = breakEvenFromPeriod({ fixedCosts: 9600, linkedNetRevenue: 10000, linkedContribution: 5582, dishesSold: 100, guests: 3, guestTicketDishes: 3 })
    expect(Math.ceil(r!.units)).toBe(172)
    expect(Math.ceil(r!.covers!)).toBe(172)
  })
})
