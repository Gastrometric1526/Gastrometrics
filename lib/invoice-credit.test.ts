import { describe, expect, it } from "vitest"
import { buildCreditNote, creditableQuantities, creditSalesImport, invoicedAmount, isLocked, nextCreditNumber } from "./invoice-credit"
import type { Invoice } from "@/types/invoice"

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
