import { describe, expect, it } from "vitest"
import { combineAccess, isSalesReportsPath, salesReportsEntry, salesReportsHref } from "./sales-reports-navigation"
import { cleanChannelPrices, editChannelPrice, sellingPrice } from "./sales-channels"

describe("Sales and Reports workspace", () => {
  it("only locks when every independent grant is denied", () => {
    expect(combineAccess(false, false, false, false)).toBe(false)
    expect(combineAccess(null, false, false)).toBe(null)
    expect(combineAccess(false, true, null)).toBe(true)
    expect(salesReportsEntry(true, true)).toBe("/ventas")
    expect(salesReportsEntry(true, false)).toBe("/ventas")
    expect(salesReportsEntry(false, true)).toBe("/estadisticas")
    expect(salesReportsEntry(false, false)).toBe("/ventas")
  })
  it("keeps business scope and recognizes both legacy routes as one navigation destination", () => {
    expect(salesReportsHref("/estadisticas", "main")).toBe("/estadisticas")
    expect(salesReportsHref("/estadisticas", "cafetería & cocina")).toBe("/estadisticas?business=cafeter%C3%ADa%20%26%20cocina")
    expect(salesReportsHref("/ventas", "branch-2")).toBe("/ventas?business=branch-2")
    expect(isSalesReportsPath("/ventas")).toBe(true)
    expect(isSalesReportsPath("/estadisticas")).toBe(true)
    expect(isSalesReportsPath("/salon")).toBe(false)
  })
  it("changes or resets only the chosen channel and keeps inactive-channel prices", () => {
    const saved = { dine_in: 20, delivery: 29, own_old: 35 }
    const edited = editChannelPrice(saved, "delivery", 31.5)
    expect(edited).toEqual({ dine_in: 20, delivery: 31.5, own_old: 35 })
    const reset = editChannelPrice(edited, "delivery", 0)
    expect(cleanChannelPrices(reset)).toEqual({ dine_in: 20, own_old: 35 })
    expect(saved.delivery).toBe(29)
    expect(sellingPrice({ price: 22, channelPrices: reset }, "delivery", null, "USD")).toBe(22)
  })
})
