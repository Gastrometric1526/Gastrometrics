import { describe, expect, it } from "vitest"
import { buildCreditNote, creditableQuantities, creditSalesImport, invoicedAmount, isLocked, nextCreditNumber } from "./invoice-credit"
import { aggregateSalesByDish, classifyMenuEngineering, menuEngineeringThresholds } from "./sales-analytics"
import type { Invoice } from "@/types/invoice"
import type { SalesImport } from "@/types/sales-import"

const food = { parts: [{ id: "food", percent: 15, weight: 1 }] }
const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  id: "f1", number: "0007", status: "issued", issueDate: "2026-12-10", clientName: "Ana",
  items: [
    { id: "a", description: "Pollo", quantity: 2, unitPrice: 115, amount: 230, sourceId: "recipe:r1", tax: food },
    { id: "b", description: "Sopa", quantity: 1, unitPrice: 115, amount: 115, tax: food },
  ],
  // 345 con el 15 % incluido: 300 + 45.
  taxPercent: 0, subtotal: 345, taxAmount: 45, total: 345,
  taxBreakdown: [{ id: "food", percent: 15, net: 300, amount: 45 }],
  metadata: { createdAt: "", updatedAt: "", version: 1 }, ...over,
})
let n = 0
const meta = { id: "c1", number: "NC-0001", issueDate: "2026-12-20", now: "2026-12-20T12:00:00Z", newId: () => `x${++n}` }

describe("notas de crédito (docs/449)", () => {
  it("total: deja la factura en cero, también su impuesto", () => {
    const f = invoice()
    const c = buildCreditNote(f, { a: 2, b: 1 }, [f], meta)!
    expect([c.total, c.taxAmount, c.correctsNumber]).toEqual([345, 45, "0007"])
    expect(invoicedAmount(f) + invoicedAmount(c)).toBe(0)
    expect(creditableQuantities(f, [f, c])).toEqual({ a: 0, b: 0 })
    expect(buildCreditNote(f, { a: 1 }, [f, c], { ...meta, id: "c2" })).toBeNull()
  })
  it("parcial: resta una vez el neto, sin devolver comida ni costo", () => {
    const f = invoice()
    const c = buildCreditNote(f, { a: 1 }, [f], meta)!
    const s = creditSalesImport(c, "biz", "Nota de crédito")
    expect(c.total).toBe(115)
    expect(s.totalRevenue).toBe(-100) // 115 ÷ 1.15
    expect(s.lines[0]).toMatchObject({ quantity: 0, theoreticalCost: 0, recipeId: "r1", revenue: -100 })
    expect(s.lines[0].tax?.parts[0].amount).toBe(-15)
    expect(creditableQuantities(f, [f, c])).toEqual({ a: 1, b: 1 })
  })
  it("nunca corrige más de lo facturado, y una nota anulada libera lo suyo", () => {
    const f = invoice()
    expect(buildCreditNote(f, { a: 9 }, [f], meta)!.items[0].quantity).toBe(2)
    const c = { ...buildCreditNote(f, { a: 2 }, [f], meta)!, status: "void" as const }
    expect(creditableQuantities(f, [f, c]).a).toBe(2)
    expect(invoicedAmount(c)).toBe(0)
  })
  it("con descuento e impuesto encima, las partes suman el total", () => {
    const items = [{ id: "a", description: "Menú", quantity: 3, unitPrice: 100, amount: 300 }]
    // (300 − 30) × 1.10 = 297
    const f = invoice({ items, discount: 30, taxPercent: 10, subtotal: 300, taxAmount: 27, total: 297, taxBreakdown: undefined })
    const one = buildCreditNote(f, { a: 1 }, [f], meta)!
    const rest = buildCreditNote(f, { a: 2 }, [f, one], { ...meta, id: "c2" })!
    expect([one.discount, one.total]).toEqual([10, 99]) // (100 − 10) × 1.10
    expect([rest.discount, rest.total]).toEqual([20, 198])
    expect(creditSalesImport(one, "biz", "NC").totalRevenue).toBe(-90)
  })
  it("numeración propia y bloqueo de lo ya corregido o ya declarado", () => {
    const f = invoice()
    const c = buildCreditNote(f, { a: 1 }, [f], meta)!
    expect(nextCreditNumber([f, c])).toBe("NC-0002")
    expect(isLocked(f, [f])).toBe(false)
    expect(isLocked(f, [f, c])).toBe(true)
    expect(isLocked(invoice({ fiscal: { status: "issued", reference: "A-1" } }), [])).toBe(true)
    expect(isLocked(invoice({ fiscal: { status: "pending" } }), [])).toBe(false)
  })
})

describe("notas de crédito en los reportes (docs/449)", () => {
  const sale = (quantity: number, revenue: number, cost: number, ref: string) => ({ id: `${ref}${quantity}`, rawDishName: ref, recipeId: ref, menuId: null, quantity, unitPrice: 0, revenue, theoreticalCost: cost, date: "2026-12-20", netOfTax: true })
  const day = (lines: unknown[]) => ({ id: "s", businessId: "biz", fileName: "", importedAt: "2026-12-20", periodStart: "2026-12-20", periodEnd: "2026-12-20", totalRevenue: 0, totalTheoreticalCost: 0, lineCount: 1, unmatchedDishNames: [], lines }) as SalesImport

  it("resta de la fila de su producto y deja el costo", () => {
    const [row, ...rest] = aggregateSalesByDish([day([sale(0, -50, 0, "product:agua"), sale(4, 200, 40, "product:agua")])], [])
    expect(rest).toEqual([])
    // 200 − 50 = 150 de venta; 150 − 40 = 110 de margen.
    expect(row).toMatchObject({ revenue: 150, quantitySold: 4, contributionMargin: 110, linked: true })
  })
  it("un plato que solo tiene una nota en el período no entra en Menu Engineering", () => {
    const dishes = aggregateSalesByDish([day([sale(0, -50, 0, "r9"), sale(10, 1000, 300, "r1")])], [])
    expect(classifyMenuEngineering(dishes).map((d) => d.recipeId)).toEqual(["r1"])
    expect(menuEngineeringThresholds(dishes)).toMatchObject({ dishCount: 1, averageUnitMargin: 70 })
  })
})
