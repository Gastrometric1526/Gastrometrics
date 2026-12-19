/**
 * Cálculo único de impuestos (docs/434, docs/435). Todos los resultados están calculados a mano.
 */
import { describe, expect, it } from "vitest"
import { applyTax, invoiceTotals, normalizeTaxProfile, percentAt, spreadDiscount, taxBreakdown, taxSpecFor, respecTax, withRateFrom, type TaxProfile } from "./tax"
import { buildImportLines, draftTicketsFromImport, emptyTicket, ticketTotal } from "./manual-sales"
import { aggregateSalesByDish, lineTaxAndCommission } from "./sales-analytics"
import { buildPosSale, mergeSaleIntoDay } from "./pos"
import { buildPosReceipt, posInvoice } from "./pos-waiter"
import { fillSaleCosts } from "./sale-costs"
import type { Recipe } from "@/types/recipe"
import type { Menu } from "@/lib/types/menus"
import type { PosOrder } from "@/types/pos"

const BEER = "Barra - Cervezas (Bar)"
const profile = (over: Partial<TaxProfile> = {}): TaxProfile => ({
  country: "HN",
  chargesTax: true,
  pricesIncludeTax: true,
  categories: [
    { id: "food", name: "Comida", rates: [{ percent: 15, from: "2026-01-01" }] },
    { id: "beer", name: "Alcohol", rates: [{ percent: 18, from: "2026-01-01" }], classifications: [BEER] },
    { id: "exempt", name: "Exento", rates: [{ percent: 0, from: "2026-01-01" }] },
  ],
  defaultCategoryId: "food",
  purchaseRecoverable: "none",
  ...over,
})
const recipe = (over: Partial<Recipe>): Recipe => ({ id: "r", name: "Plato", unitPrice: 230, costPerServing: 65, pricingMethod: "food_cost", isv: 15, classification: "Parrilla (Grillardin)", ...over }) as Recipe
const dish = recipe({})
const beer = recipe({ id: "b", name: "Cerveza", unitPrice: 118, costPerServing: 40, isv: 18, classification: BEER })
const inc = (percent: number) => ({ parts: [{ percent, weight: 1 }] })
const DAY = "2026-12-19"

describe("applyTax", () => {
  it("230 con 15 % incluido: neto 200, impuesto 30", () => {
    expect(applyTax(230, inc(15))).toMatchObject({ net: 200, tax: 30, gross: 230 })
  })
  it("100 más 15 % aparte: impuesto 15, total 115", () => {
    expect(applyTax(100, { added: true, parts: [{ percent: 15, weight: 1 }] })).toMatchObject({ net: 100, tax: 15, gross: 115 })
  })
  it("neto más impuesto da siempre el total, al centavo", () => {
    for (const amount of [0.01, 0.99, 10, 33.33, 99.99, 1234.57])
      for (const p of [0, 6, 7, 8, 12, 15, 18, 25]) {
        const r = applyTax(amount, inc(p))
        expect(Math.round((r.net + r.tax) * 100)).toBe(Math.round(amount * 100))
        expect(r.gross).toBe(amount)
      }
  })
  it("importe 0 no da NaN", () => {
    expect(applyTax(0, inc(15))).toMatchObject({ net: 0, tax: 0, gross: 0 })
  })
})

describe("spreadDiscount", () => {
  it("reparte en proporción y la suma es exacta", () => {
    expect(spreadDiscount([230, 118], 34.8)).toEqual([23, 11.8])
    const parts = spreadDiscount([10, 10, 10], 10)
    expect(parts.reduce((s, n) => s + n, 0)).toBeCloseTo(10, 10)
  })
  it("no pasa del subtotal ni es negativo", () => {
    expect(spreadDiscount([10], 50)).toEqual([10])
    expect(spreadDiscount([10], -5)).toEqual([0])
  })
})

describe("perfil", () => {
  it("la tasa vale desde su fecha", () => {
    const cat = { id: "x", name: "X", rates: [{ percent: 12, from: "2020-01-01" }, { percent: 15, from: "2026-12-20" }] }
    expect(percentAt(cat, "2026-12-19")).toBe(12)
    expect(percentAt(cat, "2026-12-20")).toBe(15)
  })
  it("cambiar la tasa desde hoy conserva la anterior y no borra un cambio programado", () => {
    const cat = { id: "x", name: "X", rates: [{ percent: 12, from: "2020-01-01" }, { percent: 20, from: "2027-01-01" }] }
    const next = withRateFrom(cat, 15, "2026-12-19")
    expect([percentAt(next, "2026-12-18"), percentAt(next, "2026-12-19"), percentAt(next, "2027-01-01")]).toEqual([12, 15, 20])
    expect(withRateFrom(next, 16, "2026-12-19").rates).toHaveLength(3)
    expect(withRateFrom(next, 15, "2026-12-19")).toBe(next)
  })
  it("otra fecha en la factura toma la tasa de ese día", () => {
    const p = profile({ categories: [{ id: "food", name: "Comida", rates: [{ percent: 12, from: "2020-01-01" }, { percent: 15, from: "2026-12-19" }] }] })
    const spec = taxSpecFor({ recipe: dish }, [dish], p, "2026-12-19")
    expect(respecTax(spec, p, "2026-12-01").parts[0].percent).toBe(12)
  })
  it("un perfil roto se limpia; sin categorías no hay perfil que cobre", () => {
    expect(normalizeTaxProfile(null)).toBeNull()
    expect(normalizeTaxProfile({ chargesTax: true, categories: [] })?.chargesTax).toBe(false)
    const p = normalizeTaxProfile({ ...profile(), defaultCategoryId: "no-existe", categories: [{ id: "a", name: " A ", rates: [{ percent: 500, from: "mal" }] }] })
    expect(p?.defaultCategoryId).toBe("a")
    expect(p?.categories[0]).toMatchObject({ name: "A", rates: [{ percent: 100 }] })
  })
  it("la categoría sale de la clasificación del plato; si no, la predeterminada", () => {
    expect(taxSpecFor({ recipe: beer }, [beer], profile(), DAY).parts[0]).toMatchObject({ id: "beer", percent: 18 })
    expect(taxSpecFor({ recipe: dish }, [dish], profile(), DAY).parts[0]).toMatchObject({ id: "food", percent: 15 })
  })
  it("sin perfil: la regla de hoy (Food Cost incluye el ISV; 6 rubros, no)", () => {
    expect(taxSpecFor({ recipe: dish }, [dish], null, DAY).parts).toEqual([{ percent: 15, weight: 1 }])
    expect(taxSpecFor({ recipe: recipe({ pricingMethod: "gastrometrics" }) }, [], null, DAY).parts).toEqual([{ percent: 0, weight: 1 }])
  })
  it("con «No cobro impuesto», nada lleva impuesto", () => {
    expect(taxSpecFor({ recipe: dish }, [dish], profile({ chargesTax: false }), DAY).parts[0].percent).toBe(0)
  })
  it("impuesto aparte, pero la receta ya lo lleva en su precio: no se cobra dos veces", () => {
    expect(taxSpecFor({ recipe: dish }, [dish], profile({ pricesIncludeTax: false }), DAY).added).toBeFalsy()
    expect(taxSpecFor({ recipe: recipe({ isv: 0 }) }, [], profile({ pricesIncludeTax: false }), DAY).added).toBe(true)
  })
  it("un menú reparte por el peso de cada plato", () => {
    const menu = { id: "m", name: "Maridaje", steps: [{ id: "s", name: "S", order: 0 }], items: [
      { id: "1", recipeId: "r", stepId: "s", enabled: true }, { id: "2", recipeId: "b", stepId: "s", enabled: true } ] } as unknown as Menu
    const r = applyTax(348, taxSpecFor({ menu }, [dish, beer], profile(), DAY))
    expect(r).toMatchObject({ net: 300, tax: 48, gross: 348 })
  })
})

const ticket = (items: { r: Recipe; spec?: ReturnType<typeof inc> & { added?: boolean } }[], discount = 0) => ({
  ...emptyTicket("t1", { discount }),
  items: items.map(({ r, spec }, i) => ({ id: `i${i}`, sourceType: "recipe" as const, refId: r.id, name: r.name, quantity: 1, unitPrice: r.unitPrice!, unitCost: r.costPerServing!, ...(spec ? { tax: spec } : {}) })),
})
const day = (lines: ReturnType<typeof buildImportLines>, over = {}) => ({ id: "d", businessId: "b", fileName: "", importedAt: DAY, periodStart: DAY, periodEnd: DAY, totalRevenue: 0, totalTheoreticalCost: 0, lineCount: 1, unmatchedDishNames: [], source: "manual" as const, lines, tickets: [emptyTicket("t1")], ...over })

describe("la venta guarda su impuesto", () => {
  it("cambiar la receta después no cambia lo vendido", () => {
    const lines = buildImportLines([ticket([{ r: dish, spec: inc(15) }])], DAY)
    const raised = recipe({ isv: 25 })
    const [d] = aggregateSalesByDish([day(lines)], [raised])
    expect(d.tax).toBe(30)
    expect(d.contributionMargin).toBe(135) // 200 − 65
    expect(d.contributionMarginPercent).toBeCloseTo(67.5, 6)
  })
  it("una venta sin impuesto guardado (anterior) se calcula como siempre", () => {
    const lines = buildImportLines([ticket([{ r: dish }])], DAY)
    expect(lines[0].tax).toBeUndefined()
    expect(lineTaxAndCommission(lines[0], [dish]).tax).toBeCloseTo(30, 6)
  })
  it("impuesto aparte: la venta cuenta lo que pagó el cliente y la comisión sale de ahí", () => {
    const r = recipe({ unitPrice: 100, isv: 0, salesCommissionPercent: 10 })
    const tk = ticket([{ r, spec: { added: true, parts: [{ percent: 15, weight: 1 }] } }])
    const [line] = buildImportLines([tk], DAY)
    expect(line.revenue).toBe(115)
    expect(ticketTotal(tk)).toBe(115)
    expect(lineTaxAndCommission(line, [r])).toEqual({ tax: 15, commission: 11.5 })
  })
  it("volver a abrir y guardar conserva la tasa y los montos", () => {
    const lines = buildImportLines([ticket([{ r: dish, spec: inc(15) }, { r: beer, spec: inc(18) }], 34.8)], DAY)
    const back = draftTicketsFromImport(day(lines, { tickets: [emptyTicket("t1", { discount: 34.8 })] }), () => "z")
    expect(buildImportLines(back, DAY)).toEqual(lines)
  })
  it("el servidor pone el costo sin tocar el impuesto (equipo sin «Ver costos»)", () => {
    const lines = buildImportLines([ticket([{ r: dish, spec: inc(15) }])], DAY)
    expect(fillSaleCosts(day(lines), null, [recipe({ isv: 99 })], []).lines[0].tax).toEqual(lines[0].tax)
  })
})

describe("POS: cobro, recibo y factura con los mismos montos", () => {
  const item = (id: string, r: Recipe) => ({ id, sourceType: "recipe" as const, refId: r.id, name: r.name, quantity: 1, unitPrice: r.unitPrice!, unitCost: r.costPerServing!, extras: [], note: null, seat: null, status: "new" as const, sentAt: null, readyAt: null })
  const order = { id: "o", businessId: "b", tableId: null, tableLabel: "5", areaName: null, waiter: null, guests: 2, channel: "dine_in", status: "open", items: [item("a", dish), item("c", beer)], voids: [] } as unknown as PosOrder
  const itemsOf = (r: Recipe) => [item("a", r)] as unknown as PosOrder["items"]
  const both = [dish, beer]
  const taxOf = (i: { refId: string }) => taxSpecFor({ recipe: both.find((r) => r.id === i.refId) }, both, profile(), DAY)
  const invoiceInput = { id: "f", number: "1", businessId: "b", posTicketId: "t", clientName: "Ana", issueDate: DAY, newId: () => "x" }

  it("comida al 15 % y cerveza al 18 %: el desglose suma el total exacto", () => {
    const r = buildPosReceipt(order, { seats: null, payment: "card", discount: 0, tip: 0 }, new Date(), taxOf)
    expect(r.total).toBe(348)
    expect(r.taxes).toEqual([{ id: "food", name: "Comida", percent: 15, net: 200, amount: 30 }, { id: "beer", name: "Alcohol", percent: 18, net: 100, amount: 18 }])
  })
  it("descuento sobre dos tasas: se reparte y cobro, recibo y factura coinciden", () => {
    const pay = { seats: null, payment: "card" as const, discount: 34.8, tip: 10 }
    const r = buildPosReceipt(order, pay, new Date(), taxOf)
    // 230 − 23 = 207 → neto 180 + 27; 118 − 11.8 = 106.2 → neto 90 + 16.2
    expect(r.taxes.map((x) => [x.net, x.amount])).toEqual([[180, 27], [90, 16.2]])
    expect(r.total).toBe(323.2)
    const sale = buildPosSale(order, pay, both, DAY, "t", new Date(), taxOf)
    expect(taxBreakdown(sale.lines.map((l) => l.tax!))).toEqual(r.taxes)
    const inv = posInvoice(r, invoiceInput)
    expect(inv).toMatchObject({ total: 313.2, taxAmount: 43.2, discount: 34.8 })
    expect(inv.taxBreakdown).toEqual(r.taxes)
  })
  it("impuesto aparte: se suma al total, al cobro y a la factura", () => {
    const plain = [recipe({ unitPrice: 100, isv: 0 })]
    const o = { ...order, items: itemsOf(plain[0]) }
    const added = (i: { refId: string }) => taxSpecFor({ recipe: plain.find((r) => r.id === i.refId) }, plain, profile({ pricesIncludeTax: false }), DAY)
    const pay = { seats: null, payment: "cash" as const, discount: 0, tip: 0, received: 200 }
    const r = buildPosReceipt(o, pay, new Date(), added)
    expect(r).toMatchObject({ subtotal: 100, taxAdded: 15, total: 115, change: 85 })
    expect(buildPosSale(o, pay, plain, DAY, "t", new Date(), added).lines[0].revenue).toBe(115)
    expect(posInvoice(r, invoiceInput)).toMatchObject({ subtotal: 100, taxAmount: 15, total: 115 })
  })
  it("sin datos de impuesto, el recibo y la factura salen como siempre", () => {
    const r = buildPosReceipt(order, null)
    expect(r).toMatchObject({ total: 348, taxes: [], taxAdded: 0 })
    expect(posInvoice(r, invoiceInput)).toMatchObject({ subtotal: 348, taxAmount: 0, taxPercent: 0, total: 348 })
  })
  it("cobrar dos veces la misma cuenta cuenta una", () => {
    const sale = buildPosSale(order, { seats: null, payment: "card", discount: 0, tip: 0 }, both, DAY, "t", new Date(), taxOf)
    const ctx = { id: "d", businessId: "b", isoDate: DAY, fileName: "POS" }
    const first = mergeSaleIntoDay(null, sale, ctx)
    expect(mergeSaleIntoDay(first, sale, ctx)).toBe(first)
  })
})

describe("factura manual", () => {
  it("facturar el plato de 230: total 230, venta neta 200", () => {
    const t = invoiceTotals([{ amount: 230, tax: taxSpecFor({ recipe: dish }, [dish], profile(), DAY) }])
    expect(t).toMatchObject({ subtotal: 230, total: 230, taxAmount: 30, net: 200 })
    expect(t.lines[0].net).toBe(200)
  })
  it("la línea de factura ya viene neta: no resta el impuesto otra vez", () => {
    const line = { id: "l", rawDishName: "Plato", recipeId: "r", quantity: 1, unitPrice: 230, revenue: 200, theoreticalCost: 65, netOfTax: true, tax: applyTax(230, inc(15)).stored }
    expect(lineTaxAndCommission(line, [dish]).tax).toBe(0)
  })
})
