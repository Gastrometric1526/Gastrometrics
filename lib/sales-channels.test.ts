import { describe, expect, it } from "vitest"
import {
  attendsTables,
  channelLabel,
  channelOptions,
  channelPrice,
  channelTaxSpec,
  coverCommissionPercent,
  normalizeChannelProfile,
  repriceTicket,
  ruleFor,
  withTables,
  type ChannelProfile,
} from "./sales-channels"
import { buildImportLines, draftTicketsFromImport, emptyTicket, summarizeTickets, tableName, ticketsToSave } from "./manual-sales"
import { lineTaxAndCommission } from "./sales-analytics"
import { buildPosSale } from "./pos"
import type { TaxProfile } from "./tax"
import type { Recipe } from "@/types/recipe"
import type { SalesImport } from "@/types/sales-import"

// App de pedidos: precio +20 %, comisión 30 %.
const PROFILE = normalizeChannelProfile({
  channels: [
    { id: "dine_in", enabled: true },
    { id: "takeaway", enabled: true },
    { id: "delivery", enabled: true, pricePercent: 10 },
    { id: "bar", enabled: false },
    { id: "own_app", name: "App de pedidos", enabled: true, pricePercent: 20, commissionPercent: 30 },
  ],
}) as ChannelProfile
const APP = ruleFor(PROFILE, "own_app")
const recipe = { id: "r1", name: "Pollo", unitPrice: 200, costPerServing: 65, pricingMethod: "food_cost", isv: 0, salesCommissionPercent: 5 } as unknown as Recipe

describe("perfil de canales", () => {
  it("sin configurar no hay perfil y se ofrecen los cuatro de siempre", () => {
    expect(normalizeChannelProfile(undefined)).toBeNull()
    expect(normalizeChannelProfile({ channels: "x" })).toBeNull()
    expect(channelOptions(null).map((c) => c.id)).toEqual(["dine_in", "takeaway", "delivery", "bar"])
  })
  it("completa los que faltan y limpia valores fuera de rango", () => {
    const p = normalizeChannelProfile({
      channels: [{ id: "delivery", enabled: true, pricePercent: 900, commissionPercent: 95 }, { id: "raro", enabled: true }, { id: "own_x", enabled: true, name: "  " }],
    })!
    expect(p.channels.map((c) => c.id)).toEqual(["dine_in", "takeaway", "delivery", "bar", "own_x"])
    expect(p.channels[2]).toMatchObject({ pricePercent: 200, commissionPercent: 90 })
    expect(p.channels[0]).toEqual({ id: "dine_in", enabled: true, pricePercent: 0 })
  })
  it("con todo apagado queda para llevar: siempre se puede vender", () => {
    const p = normalizeChannelProfile({ channels: ["dine_in", "takeaway", "delivery", "bar"].map((id) => ({ id, enabled: false })) })!
    expect(channelOptions(p).map((c) => c.id)).toEqual(["takeaway"])
  })
  it("una cuenta de un canal apagado lo sigue mostrando al editarla", () => {
    expect(channelOptions(PROFILE, "bar").map((c) => c.id)).toContain("bar")
    expect(channelOptions(PROFILE).map((c) => c.id)).not.toContain("bar")
  })
  it("¿atiendes en mesas?: salón y barra se encienden y apagan juntos", () => {
    expect(attendsTables(null)).toBe(true)
    const no = withTables(PROFILE, false)
    expect(attendsTables(no)).toBe(false)
    expect(channelOptions(no).map((c) => c.id)).toEqual(["takeaway", "delivery", "own_app"])
    expect(attendsTables(withTables(no, true))).toBe(true)
  })
  it("nombre: el propio, el guardado en la venta o el de siempre", () => {
    const t = (k: string) => k
    expect(channelLabel("own_app", t, PROFILE)).toBe("App de pedidos")
    expect(channelLabel("own_gone", t, PROFILE, "Vieja app")).toBe("Vieja app")
    expect(channelLabel("own_gone", t, PROFILE)).toBe("ventas_channel_own")
    expect(channelLabel("delivery", t, PROFILE)).toBe("ventas_channel_delivery")
  })
})

describe("precio por canal", () => {
  it("200 + 20 % = 240; el redondeo es el de la moneda, hacia arriba", () => {
    expect(channelPrice(200, APP, "HNL")).toBe(240)
    expect(channelPrice(201, APP, "HNL")).toBe(245) // 241.20
    expect(channelPrice(10.6, APP, "USD")).toBe(13) // 12.72
  })
  it("sin ajuste el precio no se toca ni se redondea", () => {
    expect(channelPrice(201, ruleFor(PROFILE, "takeaway"), "HNL")).toBe(201)
    expect(channelPrice(201, undefined, "HNL")).toBe(201)
  })
  it("un descuento por canal también redondea hacia arriba", () => {
    expect(channelPrice(200, { id: "takeaway", enabled: true, pricePercent: -7 }, "HNL")).toBe(190) // 186
  })
  it("cuánto subir para cubrir la comisión", () => {
    // 100 ÷ (1 − 0.30) = 142.857… → 42.9 %
    expect(coverCommissionPercent(30, 0)).toBe(42.9)
    // Con 15 % de impuesto incluido: 100 ÷ (1 − 0.30 × 1.15) = 152.67… → 52.7 %
    expect(coverCommissionPercent(30, 15)).toBe(52.7)
    expect(coverCommissionPercent(0, 15)).toBe(0)
  })
})

describe("comisión del canal en la venta", () => {
  const ticket = { ...emptyTicket("t1", { channel: "own_app", channelName: "App de pedidos", commissionPercent: 30 }), items: [{ id: "l1", sourceType: "recipe" as const, refId: "r1", name: "Pollo", quantity: 2, unitPrice: 240, unitCost: 65 }] }
  it("queda en la línea y reemplaza la de la receta: 480 × 30 % = 144", () => {
    const [line] = buildImportLines([ticket], "2026-12-20T06:00:00.000Z")
    expect(line.commissionPercent).toBe(30)
    expect(lineTaxAndCommission(line, [recipe]).commission).toBe(144)
  })
  it("comisión 0 en el canal también reemplaza la de la receta", () => {
    const [line] = buildImportLines([{ ...ticket, commissionPercent: 0 }], "2026-12-20T06:00:00.000Z")
    expect(lineTaxAndCommission(line, [recipe]).commission).toBe(0)
  })
  it("sin comisión de canal manda la de la receta, como siempre: 480 × 5 % = 24", () => {
    const [line] = buildImportLines([{ ...ticket, commissionPercent: undefined }], "2026-12-20T06:00:00.000Z")
    expect("commissionPercent" in line).toBe(false)
    expect(lineTaxAndCommission(line, [recipe]).commission).toBe(24)
  })
  it("con el impuesto aparte se cobra sobre lo que pagó el cliente: 276 × 30 % = 82.80", () => {
    const [line] = buildImportLines([{ ...ticket, items: [{ ...ticket.items[0], quantity: 1, tax: { added: true, parts: [{ percent: 15, weight: 1 }] } }] }], "2026-12-20T06:00:00.000Z")
    expect(lineTaxAndCommission(line, [recipe]).commission).toBeCloseTo(82.8, 6)
  })
  it("Reportes: venta y comisión por canal, con su nombre, y se conserva al volver a abrir", () => {
    const imp = { id: "d", businessId: "b", fileName: "", importedAt: "2026-12-20T06:00:00.000Z", periodStart: "2026-12-20T06:00:00.000Z", periodEnd: null, totalRevenue: 480, totalTheoreticalCost: 130, lineCount: 1, unmatchedDishNames: [], lines: buildImportLines([ticket], "2026-12-20T06:00:00.000Z"), tickets: ticketsToSave([ticket]), source: "manual" } as SalesImport
    expect(summarizeTickets([imp]).byChannel[0]).toMatchObject({ key: "own_app", name: "App de pedidos", revenue: 480, commission: 144 })
    expect(draftTicketsFromImport(imp, () => "n")[0]).toMatchObject({ channel: "own_app", channelName: "App de pedidos", commissionPercent: 30 })
  })
})

describe("impuesto por canal", () => {
  const tax: TaxProfile = {
    chargesTax: true, pricesIncludeTax: true, defaultCategoryId: "food", purchaseRecoverable: "none",
    categories: [
      { id: "food", name: "Comida", rates: [{ percent: 19, from: "2000-01-01" }] },
      { id: "wine", name: "Vino", rates: [{ percent: 25, from: "2000-01-01" }], classifications: ["Bebidas"] },
      { id: "togo", name: "Para llevar", rates: [{ percent: 7, from: "2000-01-01" }] },
    ],
  }
  const rule = { id: "takeaway" as const, enabled: true, pricePercent: 0, taxCategoryId: "togo" }
  const food = { parts: [{ id: "food", name: "Comida", percent: 19, weight: 1 }] }
  it("cambia solo la categoría predeterminada", () => {
    expect(channelTaxSpec(food, rule, tax, "2026-12-20").parts).toEqual([{ id: "togo", name: "Para llevar", percent: 7, weight: 1 }])
    const wine = { parts: [{ id: "wine", name: "Vino", percent: 25, weight: 1 }] }
    expect(channelTaxSpec(wine, rule, tax, "2026-12-20")).toEqual(wine)
  })
  it("sin categoría propia, borrada o sin perfil fiscal no cambia nada", () => {
    expect(channelTaxSpec(food, { ...rule, taxCategoryId: undefined }, tax, "2026-12-20")).toEqual(food)
    expect(channelTaxSpec(food, { ...rule, taxCategoryId: "x" }, tax, "2026-12-20")).toEqual(food)
    expect(channelTaxSpec(food, rule, null, "2026-12-20")).toEqual(food)
  })
})

describe("cambiar el canal de una cuenta", () => {
  const base = { ...emptyTicket("t"), items: [
    { id: "a", sourceType: "recipe" as const, refId: "r1", name: "Pollo", quantity: 1, unitPrice: 200, unitCost: 65 },
    { id: "b", sourceType: "recipe" as const, refId: "r1", name: "Pollo", quantity: 1, unitPrice: 150, unitCost: 65 },
  ] }
  const price = () => 200
  it("actualiza los precios de carta y respeta los escritos a mano", () => {
    const app = repriceTicket(base, APP, PROFILE, price, "HNL")
    expect(app.items.map((i) => i.unitPrice)).toEqual([240, 150])
    expect(app).toMatchObject({ channel: "own_app", channelName: "App de pedidos", commissionPercent: 30 })
    const back = repriceTicket(app, ruleFor(PROFILE, "takeaway"), PROFILE, price, "HNL")
    expect(back.items.map((i) => i.unitPrice)).toEqual([200, 150])
    expect(back.commissionPercent).toBeUndefined()
    expect(back.channelName).toBeUndefined()
  })
})

describe("cobro en el POS", () => {
  it("la cuenta lleva la comisión y el nombre del canal", () => {
    const order = { id: "o", tableId: null, tableLabel: "App de pedidos 1", areaName: null, channel: "own_app" as const, guests: null, waiter: null, openedAt: "", status: "open" as const, updatedAt: "", items: [{ id: "i", sourceType: "recipe" as const, refId: "r1", name: "Pollo", seat: null, quantity: 1, unitPrice: 240, unitCost: 65, extras: [], note: null, status: "new" as const, sentAt: null, readyAt: null }] }
    const { ticket, lines } = buildPosSale(order, { seats: null, payment: "card", discount: 0, tip: 0 }, [recipe], "2026-12-20T06:00:00.000Z", "t", new Date(), undefined, APP)
    expect(ticket).toMatchObject({ channel: "own_app", channelName: "App de pedidos", commissionPercent: 30 })
    expect(lines[0].commissionPercent).toBe(30)
    // Un pedido sin mesa no sale en el detalle por mesas.
    expect(ticket.table).toBeNull()
  })
  it("«Mesa 5» no se repite como «Mesa Mesa 5»", () => {
    const t = () => "Mesa {table}"
    expect(tableName("5", t)).toBe("Mesa 5")
    expect(tableName("Mesa 5", t)).toBe("Mesa 5")
    expect(tableName("5", () => "{table} 号桌")).toBe("5 号桌")
  })
})
