/** Impuesto de las compras (docs/439): al costo entra solo lo que no se recupera. */
import { describe, expect, it } from "vitest"
import { landedCost, taxToCostShare } from "@/lib/purchase-tax"
import { landedUnitCost, orderPurchaseValue, receiptSummary, returnCost, returnValue, returnsInPeriod } from "@/lib/purchase-receipt"
import { suggestedTaxProfile } from "@/lib/tax-countries"
import type { TaxProfile } from "@/lib/tax"
import type { PurchaseOrder } from "@/types/purchase-order"

const profile = (recoverable: TaxProfile["purchaseRecoverable"], percent?: number): TaxProfile => ({
  ...suggestedTaxProfile("HN", (k) => k, "2026-01-01"),
  purchaseRecoverable: recoverable,
  purchaseRecoverablePercent: percent,
})
// 10 kg a 10 = 100, impuesto 15, total 115.
const order = (over: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: "o1",
  name: "Orden",
  number: 1,
  date: "2026-12-01",
  recipes: [],
  items: [{ id: "l1", name: "Harina", totalQuantity: 10, unit: "kg", costPerUnit: 10, purchaseCost: 100, quantityToBuy: 10, supplier: "A" }],
  subtotal: 100,
  tax: 15,
  total: 115,
  status: "received",
  receipt: { at: "2026-12-02T12:00:00.000Z", lines: [{ key: "l1", quantity: 10, unitCost: 10 }] },
  ...over,
})

describe("impuesto de las compras", () => {
  it("100 + 15: cuesta 100 si se recupera todo, 115 si nada, 107.50 si la mitad", () => {
    expect(landedCost(100, 15, taxToCostShare(profile("all"))!)).toBe(100)
    expect(landedCost(100, 15, taxToCostShare(profile("none"))!)).toBe(115)
    expect(landedCost(100, 15, taxToCostShare(profile("part", 50))!)).toBe(107.5)
  })

  it("sin perfil de impuestos no hay regla: todo queda como siempre", () => {
    expect(taxToCostShare(null)).toBeUndefined()
    expect(orderPurchaseValue(order())).toBe(115)
    expect(landedUnitCost(order(), 10)).toBe(10)
  })

  it("quien no cobra impuesto no lo recupera", () => {
    expect(taxToCostShare({ ...profile("all"), chargesTax: false })).toBe(1)
  })

  it("la compra y el costo por unidad de una orden usan la misma parte", () => {
    for (const [share, total, unit] of [[0, 100, 10], [1, 115, 11.5], [0.5, 107.5, 10.75]] as const) {
      expect(orderPurchaseValue(order({ taxToCost: share }))).toBe(total)
      expect(landedUnitCost(order({ taxToCost: share }), 10)).toBeCloseTo(unit, 10)
      // Lo que cobra el proveedor no cambia.
      expect(receiptSummary(order({ taxToCost: share })).receivedTotal).toBe(115)
    }
  })

  it("una orden recibida sin revisar también quita lo que se recupera", () => {
    expect(orderPurchaseValue(order({ receipt: undefined, taxToCost: 0 }))).toBe(100)
    expect(orderPurchaseValue(order({ receipt: undefined }))).toBe(115)
  })

  it("una devolución sale con el mismo costo con que entró", () => {
    const ret = { id: "d1", at: "2026-12-03T12:00:00.000Z", reason: "damaged" as const, lines: [{ key: "l1", quantity: 2, unitCost: 10 }] }
    const o = order({ taxToCost: 0.5, returns: [ret] })
    expect(returnValue(o, ret).total).toBe(23) // lo que devuelve el proveedor
    expect(returnCost(o, ret)).toBe(21.5)
    expect(returnsInPeriod([o], () => true).total).toBe(21.5)
    expect(returnsInPeriod([order({ returns: [ret] })], () => true).total).toBe(23)
  })
})
