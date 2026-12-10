import { describe, expect, it } from "vitest"
import { computeWeightedAverageCost, pricingAfterReturn, weightedAverageAfterReturn } from "./weighted-average-cost"

// Auditoría (docs/380): una devolución al proveedor sacaba las unidades pero dejaba el promedio igual.
describe("costo promedio al devolver al proveedor", () => {
  it("1 kg a L 50 + 1 kg a L 70 = L 60; devolver el kg de L 70 deja L 50", () => {
    const first = computeWeightedAverageCost({ previousStock: 0, newStock: 1, purchasePrice: 50, netContent: 1, previousWeightedAverageCost: undefined, previousWeightedAverageQuantity: 0 })
    const second = computeWeightedAverageCost({ previousStock: 1, newStock: 2, purchasePrice: 70, netContent: 1, previousWeightedAverageCost: first.weightedAverageCost, previousWeightedAverageQuantity: first.weightedAverageQuantity })
    expect(second.weightedAverageCost).toBe(60)
    expect(weightedAverageAfterReturn({ stockBefore: 2, returned: 1, unitCost: 70, weightedAverageCost: 60 })).toBe(50)
  })

  it("devolver todo lo que había: el promedio se queda (no hay stock que valorar)", () => {
    expect(weightedAverageAfterReturn({ stockBefore: 1, returned: 1, unitCost: 70, weightedAverageCost: 60 })).toBe(60)
  })

  it("sin promedio guardado o sin precio de la devolución: no cambia", () => {
    expect(weightedAverageAfterReturn({ stockBefore: 3, returned: 1, unitCost: 70, weightedAverageCost: undefined })).toBe(undefined)
    expect(weightedAverageAfterReturn({ stockBefore: 3, returned: 1, unitCost: 0, weightedAverageCost: 60 })).toBe(60)
  })

  it("nunca queda negativo (stock gastado antes de devolver a un precio alto)", () => {
    expect(weightedAverageAfterReturn({ stockBefore: 2, returned: 1, unitCost: 200, weightedAverageCost: 60 })).toBe(60)
  })
})

describe("último precio de compra al devolver", () => {
  it("devolver el lote del último precio vuelve al precio anterior", () => {
    const p = pricingAfterReturn({ weightedAverageCost: 60, lastPurchasePrice: 70, previousPurchasePrice: 50 }, { stockBefore: 2, returned: 1, unitCost: 70 })
    expect(p).toEqual({ weightedAverageCost: 50, lastPurchasePrice: 50, previousPurchasePrice: undefined })
  })

  it("devolver un lote de otro precio no toca el último precio", () => {
    const p = pricingAfterReturn({ weightedAverageCost: 60, lastPurchasePrice: 70, previousPurchasePrice: 50 }, { stockBefore: 2, returned: 1, unitCost: 50 })
    expect(p.lastPurchasePrice).toBe(70)
    expect(p.weightedAverageCost).toBe(70)
  })

  it("sin precio anterior guardado, el último precio se queda", () => {
    expect(pricingAfterReturn({ weightedAverageCost: 60, lastPurchasePrice: 70 }, { stockBefore: 2, returned: 1, unitCost: 70 }).lastPurchasePrice).toBe(70)
  })
})
