/**
 * Ventas por todos los caminos a la vez (docs/450), calculado a mano: mesa, app de domicilio con
 * comisión, encargo con anticipo, cotización sin aceptar, factura y su nota de crédito.
 * Cada venta cuenta una sola vez y el dinero de la caja cuadra con lo que entró.
 */
import { describe, expect, it } from "vitest"
import { bookingSale, dayMoneyOf, deliverBooking, mergeMoneyIntoDay, newBooking } from "./bookings"
import { bookingDemand } from "./booking-production"
import { computeCashUp, emptyCashUp } from "./cash-up"
import { buildCreditNote, creditSalesImport, invoicedAmount } from "./invoice-credit"
import { buildPosSale, mergeSaleIntoDay } from "./pos"
import { aggregateSalesByDish, linkedContribution } from "./sales-analytics"
import type { ChannelRule } from "./sales-channels"
import type { TaxSpec } from "./tax"
import type { Booking } from "@/types/booking"
import type { Invoice } from "@/types/invoice"
import type { PosOrder } from "@/types/pos"
import type { Recipe } from "@/types/recipe"
import type { SalesImport } from "@/types/sales-import"

const NOW = new Date(2026, 11, 20, 12, 0)
const ISO = new Date("2026-12-20T00:00:00").toISOString()
const pollo = { id: "pollo", name: "Pollo", costPerServing: 40, unitPrice: 230, ingredients: [], yieldUnit: "porciones" } as unknown as Recipe
const iva: TaxSpec = { parts: [{ id: "food", percent: 15, weight: 1 }] } // 15 % incluido: 230 = 200 + 30
const taxOf = () => iva
const app: ChannelRule = { id: "own_app", name: "App", enabled: true, pricePercent: 0, commissionPercent: 20, commissionFixed: 5 }
const ctx = { id: "dia", businessId: "biz", isoDate: ISO, fileName: "Día", now: NOW }

const order = (id: string, quantity: number, unitPrice: number, channel: PosOrder["channel"]): PosOrder => ({
  id, tableId: null, tableLabel: null, areaName: null, channel, guests: 1, waiter: null, openedAt: ISO, updatedAt: ISO, status: "open",
  items: [{ id: `${id}-1`, sourceType: "recipe", refId: "pollo", name: "Pollo", seat: null, quantity, unitPrice, unitCost: 40, extras: [], note: null, status: "new", sentAt: null, readyAt: null }],
}) as unknown as PosOrder
const pos = (o: PosOrder, method: "cash" | "card" | "transfer", channel?: ChannelRule) =>
  buildPosSale(o, { seats: null, payment: method, discount: 0, tip: 0 }, [pollo], ISO, o.id, NOW, taxOf, channel)

const booking = (p: Partial<Booking>): Booking => ({
  ...newBooking({ id: "enc", number: 1, dueDate: "2026-12-20", channel: "takeaway", now: NOW }),
  customer: { name: "Ana", phone: "", email: "", taxId: "" },
  items: [{ id: "e1", sourceType: "recipe", refId: "pollo", name: "Pollo", quantity: 3, unitPrice: 230, note: null }],
  payments: [{ id: "ant", kind: "deposit", method: "cash", amount: 200, day: "2026-12-20", at: ISO }],
  ...p,
})

describe("todo el sistema comercial en un día", () => {
  // Mesa: 2 × 230 = 460 en efectivo (neto 400). App: 345 (neto 300), comisión 345 × 20 % + 5 = 74.
  // Encargo: 3 × 230 = 690 (neto 600), 200 de anticipo en efectivo y 490 con tarjeta al entregar.
  let day: SalesImport = mergeSaleIntoDay(null, pos(order("mesa", 2, 230, "dine_in"), "cash"), ctx)
  day = mergeSaleIntoDay(day, pos(order("app", 1, 345, "own_app"), "transfer", app), ctx)
  const enc = booking({})
  day = mergeMoneyIntoDay(day, dayMoneyOf(enc, enc.payments[0]), ctx)
  const delivered = deliverBooking(enc, { total: 690, tip: 0, payments: [{ method: "card", amount: 490 }], day: "2026-12-20", now: NOW })
  day = mergeSaleIntoDay(day, bookingSale(delivered, { recipes: [pollo], menus: [], taxOf }), ctx)

  // Factura de 230 (neto 200) corregida completa con una nota de crédito.
  const invoice: Invoice = {
    id: "f1", number: "0001", status: "issued", issueDate: "2026-12-20", clientName: "Luis", taxPercent: 0, subtotal: 230, taxAmount: 30, total: 230,
    items: [{ id: "l1", description: "Pollo", quantity: 1, unitPrice: 230, amount: 230, sourceId: "recipe:pollo", tax: iva }],
    taxBreakdown: [{ id: "food", percent: 15, net: 200, amount: 30 }], metadata: { createdAt: ISO, updatedAt: ISO, version: 1 },
  }
  const invoiceSale: SalesImport = {
    ...creditSalesImport(invoice, "biz", "Factura"), totalRevenue: 200,
    lines: [{ id: "l1", rawDishName: "Pollo", recipeId: "pollo", menuId: null, quantity: 1, unitPrice: 230, revenue: 200, theoreticalCost: 40, date: ISO, netOfTax: true, tax: { parts: [{ percent: 15, net: 200, amount: 30 }] } }],
  }
  const note = buildCreditNote(invoice, { l1: 1 }, [invoice], { id: "c1", number: "NC-0001", issueDate: "2026-12-20", now: ISO, newId: () => "n1" })!

  it("venta neta 1300, costo 280, comisión 74 y margen 946, cada venta una sola vez", () => {
    const dishes = aggregateSalesByDish([day, invoiceSale, creditSalesImport(note, "biz", "Nota de crédito")], [pollo])
    expect(dishes).toHaveLength(1)
    const total = linkedContribution(dishes)
    expect(total.netRevenue).toBeCloseTo(1300, 2) // 400 + 300 + 600 + 200 − 200
    expect(total.theoreticalCost).toBeCloseTo(280, 2) // 7 pollos × 40: lo corregido también se cocinó
    expect(total.commission).toBeCloseTo(74, 2)
    expect(total.contributionMargin).toBeCloseTo(946, 2)
    expect(invoicedAmount(invoice) + invoicedAmount(note)).toBe(0)
  })

  it("la caja espera lo que entró: 660 en efectivo, 490 con tarjeta y 345 por transferencia", () => {
    expect(computeCashUp(day, emptyCashUp("")).rows.map((r) => r.expected)).toEqual([660, 490, 345])
  })

  it("repetir una venta o un anticipo no los duplica", () => {
    expect(mergeMoneyIntoDay(day, dayMoneyOf(enc, enc.payments[0]), ctx)).toBe(day)
    expect(mergeSaleIntoDay(day, bookingSale(delivered, { recipes: [pollo], menus: [], taxOf }), ctx)).toBe(day)
  })

  it("una cotización sin aceptar no se vende ni se compra para ella", () => {
    expect(bookingDemand([booking({ status: "quote" })])).toEqual([])
    expect(bookingDemand([booking({ status: "confirmed" })])).toHaveLength(1)
  })
})
