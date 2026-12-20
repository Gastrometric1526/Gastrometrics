import { describe, expect, it } from "vitest"
import {
  balanceOf, bookingReceipt, bookingSale, bookingsByDay, bookingTotals, cancelBooking, customerSummary, dayMoneyOf, deliverBooking, keptDepositSale,
  bookingMargin, depositAsked, duplicateBooking, isExpiredQuote, isOpenBooking, mergeBooking, mergeMoneyIntoDay, withGuests, missingDayMoney, newBooking, nextBookingNumber, nextStatus, paymentState,
} from "./bookings"
import { mergeSaleIntoDay } from "./pos"
import { computeCashUp, emptyCashUp } from "./cash-up"
import { bookingMoney } from "./booking-money"
import type { Booking, BookingPayment } from "@/types/booking"
import type { Recipe } from "@/types/recipe"
import type { SalesImport } from "@/types/sales-import"

const NOW = new Date(2026, 11, 20, 10, 0)
const cake = { id: "cake", name: "Pastel", costPerServing: 180 } as unknown as Recipe
const pay = (p: Partial<BookingPayment>): BookingPayment => ({ id: "p1", kind: "deposit", method: "cash", amount: 500, day: "2026-12-20", at: NOW.toISOString(), ...p })
const booking = (p: Partial<Booking> = {}): Booking => ({
  ...newBooking({ id: "b1", number: 7, dueDate: "2026-12-24", channel: "takeaway", now: NOW }),
  customer: { name: "Ana", phone: "", email: "", taxId: "" },
  items: [
    { id: "i1", sourceType: "recipe", refId: "cake", name: "Pastel", quantity: 2, unitPrice: 600, note: null },
    { id: "i2", sourceType: "custom", refId: "", name: "Entrega", quantity: 1, unitPrice: 100, note: null },
  ],
  ...p,
})
const ctx = (day: string) => ({ id: `d-${day}`, businessId: "b", isoDate: new Date(`${day}T00:00:00`).toISOString(), fileName: day, now: NOW })

describe("encargos: lo que se debe", () => {
  it("2 pasteles de 600 y entrega de 100 con 50 de descuento = 1250; con 500 de anticipo faltan 750", () => {
    const b = booking({ discount: 50, payments: [pay({})] })
    const { total } = bookingTotals(b)
    expect(total).toBe(1250)
    expect(balanceOf(b, total)).toEqual({ paid: 500, balance: 750 })
    expect(paymentState(b, total)).toBe("partial")
  })
  it("estados del pago", () => {
    expect(paymentState(booking(), 1300)).toBe("pending")
    expect(paymentState(booking({ payments: [pay({ amount: 1300 })] }), 1300)).toBe("paid")
    expect(paymentState(booking({ payments: [pay({}), pay({ id: "p2", kind: "refund", amount: 200 })] }), 1300)).toBe("partly_refunded")
    expect(paymentState(booking({ payments: [pay({}), pay({ id: "p2", kind: "refund" })] }), 1300)).toBe("refunded")
  })
  it("con impuesto sumado aparte, el total lo lleva", () => {
    expect(bookingTotals(booking(), () => ({ added: true, parts: [{ percent: 15, weight: 1 }] })).total).toBe(1495)
  })
})

describe("encargos: entregar", () => {
  it("una sola venta por el total, con el costo de hoy, y el anticipo marcado", () => {
    const b = deliverBooking(booking({ payments: [pay({})] }), { total: 1300, tip: 0, payments: [{ method: "card", amount: 800 }], day: "2026-12-24", now: NOW })
    expect(b.sale?.payments).toEqual([{ method: "cash", amount: 500, deposit: true }, { method: "card", amount: 800 }])
    const sale = bookingSale(b, { recipes: [cake], menus: [] })
    expect(sale.lines.reduce((s, l) => s + l.revenue, 0)).toBe(1300)
    expect(sale.lines.map((l) => [l.recipeId, l.theoreticalCost])).toEqual([["cake", 360], [null, 0]])
    expect(sale.ticket).toMatchObject({ id: "booking-b1", payment: "card", table: null, bookingId: "b1" })
    const day = mergeSaleIntoDay(null, sale, ctx("2026-12-24"))
    expect(mergeSaleIntoDay(day, sale, ctx("2026-12-24"))).toBe(day)
    expect(computeCashUp(day, emptyCashUp("")).rows.map((r) => r.expected)).toEqual([0, 800, 0])
  })
  it("reintentar no cambia lo que ya se decidió", () => {
    const opts = { total: 1300, tip: 0, payments: [{ method: "card" as const, amount: 1300 }], day: "2026-12-24", now: NOW }
    const first = deliverBooking(booking(), opts)
    expect(deliverBooking(first, { ...opts, day: "2026-12-25", payments: [{ method: "cash", amount: 1300 }] }).sale).toEqual(first.sale)
  })
  it("lo que no se cobra al entregar queda por cobrar, y el cobro posterior lo cierra", () => {
    const b = deliverBooking(booking({ payments: [pay({})] }), { total: 1300, tip: 0, payments: [], day: "2026-12-24", now: NOW })
    expect(b.sale?.payments).toEqual([{ method: "cash", amount: 500, deposit: true }, { method: "credit", amount: 800 }])
    expect(balanceOf(b, 1300)).toEqual({ paid: 500, balance: 800 })
    const done = { ...b, status: "delivered" as const, payments: [...b.payments, pay({ id: "p9", kind: "collection", amount: 800, day: "2026-12-30" })] }
    expect(balanceOf(done, 1300).balance).toBe(0)
  })
  it("lo pagado al entregar cuenta como pagado", () => {
    const b = deliverBooking(booking(), { total: 1300, tip: 50, payments: [{ method: "card", amount: 1350 }], day: "2026-12-24", now: NOW })
    expect(b.sale?.payments).toEqual([{ method: "card", amount: 1350, tip: 50 }])
    expect(balanceOf(b, 1300)).toEqual({ paid: 1300, balance: 0 })
  })
  it("dos anticipos del mismo modo y una devolución se netean por forma de pago", () => {
    const b = deliverBooking(booking({ payments: [pay({}), pay({ id: "p2", amount: 300 }), pay({ id: "p3", kind: "refund", amount: 200 })] }), { total: 1300, tip: 0, payments: [{ method: "cash", amount: 700 }], day: "2026-12-24", now: NOW })
    expect(b.sale?.payments).toEqual([{ method: "cash", amount: 600, deposit: true }, { method: "cash", amount: 700 }])
  })
  it("devolver por otra forma de pago no deja un anticipo negativo", () => {
    const b = deliverBooking(booking({ payments: [pay({}), pay({ id: "p3", kind: "refund", method: "transfer", amount: 200 })] }), { total: 1300, tip: 0, payments: [{ method: "cash", amount: 1000 }], day: "2026-12-24", now: NOW })
    expect(b.sale?.payments).toEqual([{ method: "cash", amount: 300, deposit: true }, { method: "cash", amount: 1000 }])
  })
})

describe("encargos: cancelar", () => {
  it("devolver 200 y quedarse 300: el negocio gana 300 una sola vez y no le queda anticipo en poder", () => {
    const b = cancelBooking(booking({ payments: [pay({})] }), { refund: { id: "r1", method: "cash", amount: 200 }, day: "2026-12-22", now: NOW })
    expect(b.status).toBe("cancelled")
    expect(b.cancelled?.kept).toBe(300)
    const sale = keptDepositSale(b, "Anticipo no devuelto")!
    expect(sale.lines).toHaveLength(1)
    expect(sale.lines[0]).toMatchObject({ revenue: 300, recipeId: null })
    let d20 = mergeMoneyIntoDay(null, dayMoneyOf(b, b.payments[0]), ctx("2026-12-20"))
    d20 = mergeMoneyIntoDay(d20, dayMoneyOf(b, b.payments[0]), ctx("2026-12-20"))
    const d22 = mergeSaleIntoDay(mergeMoneyIntoDay(null, dayMoneyOf(b, b.payments[1]), ctx("2026-12-22")), sale, ctx("2026-12-22"))
    expect(bookingMoney([d20, d22])).toMatchObject({ received: 500, refunded: 200, applied: 300, held: 0 })
    expect(computeCashUp(d22, emptyCashUp("")).rows[0].expected).toBe(-200)
  })
  it("sin anticipo no hay nada que anotar", () => {
    const b = cancelBooking(booking(), { refund: null, day: "2026-12-22", now: NOW })
    expect(b.cancelled?.kept).toBe(0)
    expect(keptDepositSale(b, "x")).toBeNull()
  })
})

describe("encargos: orden y datos", () => {
  it("el dinero que no llegó a la caja del día se encuentra para volver a anotarlo", () => {
    const b = booking({ payments: [pay({}), pay({ id: "old", day: "2026-11-01" })] })
    expect(missingDayMoney([b], [], "2026-12-13").map((m) => [m.day, m.money.id, m.money.amount])).toEqual([["2026-12-20", "p1", 500]])
    const d: SalesImport = mergeMoneyIntoDay(null, dayMoneyOf(b, b.payments[0]), ctx("2026-12-20"))
    expect(missingDayMoney([b], [d], "2026-12-13")).toEqual([])
  })
  it("número siguiente y siguiente estado", () => {
    expect(nextBookingNumber([booking(), booking({ number: 12 })])).toBe(13)
    expect(nextBookingNumber([])).toBe(1)
    expect((["quote", "confirmed", "preparing", "ready", "delivered", "cancelled"] as const).map(nextStatus)).toEqual(["confirmed", "preparing", "ready", "delivered", null, null])
  })
  it("agrupa por día de entrega, lo atrasado primero, y deja aparte lo cerrado", () => {
    const list = [booking({ id: "a", dueDate: "2026-12-25" }), booking({ id: "b", dueDate: "2026-12-18" }), booking({ id: "c", dueDate: "2026-12-20", dueTime: "15:00" }), booking({ id: "d", dueDate: "2026-12-20", dueTime: "09:00" }), booking({ id: "e", status: "delivered" })]
    expect(bookingsByDay(list, "2026-12-20").map((g) => [g.day, g.late, g.bookings.map((b) => b.id)])).toEqual([
      ["2026-12-18", true, ["b"]],
      ["2026-12-20", false, ["d", "c"]],
      ["2026-12-25", false, ["a"]],
    ])
  })
  it("dos aparatos: los pagos de los dos quedan y gana el estado más avanzado", () => {
    const base = booking()
    const theirs = { ...base, payments: [pay({})], status: "preparing" as const, rev: 2 }
    const mine = { ...base, notes: "sin nueces", payments: [pay({ id: "p2", amount: 100 })] }
    expect(mergeBooking(base, mine, theirs)).toMatchObject({ notes: "sin nueces", status: "preparing", payments: [{ id: "p1" }, { id: "p2" }] })
  })
  it("si el otro aparato ya entregó, no se vuelve atrás", () => {
    const base = booking()
    const theirs = deliverBooking(base, { total: 1300, tip: 0, payments: [], day: "2026-12-24", now: NOW })
    expect(mergeBooking(base, { ...base, items: [] }, theirs)).toBe(theirs)
  })
  it("si entró un anticipo en otro aparato mientras se entregaba o cancelaba, hay que revisarlo", () => {
    const base = booking()
    const theirs = { ...base, payments: [pay({})], rev: 2 }
    const mine = deliverBooking(base, { total: 1300, tip: 0, payments: [{ method: "cash", amount: 1300 }], day: "2026-12-24", now: NOW })
    expect(mergeBooking(base, mine, theirs)).toBe(theirs)
    expect(mergeBooking(base, cancelBooking(base, { refund: null, day: "2026-12-24" }), theirs)).toBe(theirs)
  })
  it("el comprobante dice lo pagado y el saldo; el recibo, cómo se pagó", () => {
    const b = { ...booking(), payments: [pay({})] }
    const total = bookingTotals(b).total
    const paid = b.payments[0].amount
    expect(bookingReceipt(b)).toMatchObject({ paid: false, total, booking: { paid, balance: total - paid } })
    const done = deliverBooking(b, { total, tip: 50, payments: [{ method: "card", amount: total - paid + 50 }], day: "2026-12-24", now: NOW })
    const r = bookingReceipt(done)
    expect(r).toMatchObject({ paid: true, total: total + 50 })
    expect(r.booking).toBeUndefined()
    expect(r.payments!.reduce((s, p) => s + p.amount, 0)).toBe(total + 50)
  })
  it("ficha del cliente: encargos, lo comprado y lo que debe", () => {
    const a = deliverBooking(booking({ customerId: "c1" }), { total: 1300, tip: 0, payments: [{ method: "cash", amount: 1000 }], day: "2026-12-24", now: NOW })
    const s = customerSummary("c1", [{ ...a, status: "delivered" }, booking({ id: "x", customerId: "c1" }), booking({ id: "y" })], (b) => bookingTotals(b).total)
    expect(s).toEqual({ bookings: 2, sold: 1300, owes: 300 })
  })
})

describe("cotizaciones y eventos (docs/447)", () => {
  const quote = booking({ status: "quote", kind: "event", validUntil: "2026-12-22", payments: [] })
  it("una cotización no se prepara ni cuenta como deuda; vence después de su último día", () => {
    expect(isOpenBooking(quote)).toBe(false)
    expect(isExpiredQuote(quote, "2026-12-22")).toBe(false)
    expect(isExpiredQuote(quote, "2026-12-23")).toBe(true)
    expect(nextStatus("quote")).toBe("confirmed")
    expect(customerSummary("c1", [{ ...quote, customerId: "c1" }], () => 1300)).toEqual({ bookings: 0, sold: 0, owes: 0 })
  })
  it("cambiar las personas cambia solo lo marcado por persona", () => {
    const b = { ...quote, items: [{ ...quote.items[0], perGuest: true }, quote.items[1]] }
    expect(withGuests(b, 80).items.map((i) => i.quantity)).toEqual([80, 1])
    expect(withGuests(b, null).items.map((i) => i.quantity)).toEqual([2, 1])
  })
  it("30 % de 1300 = 390 de anticipo; sin porcentaje, nada", () => {
    expect(depositAsked({ depositPercent: 30 }, 1300)).toBe(390)
    expect(depositAsked({}, 1300)).toBe(0)
  })
  it("margen: 1200 − 360 = 840; la entrega sin costo queda fuera de los dos lados", () => {
    expect(bookingMargin(quote, { recipes: [cake], menus: [] })).toEqual({ net: 1200, fee: 0, packaging: 0, cost: 360, left: 840, missing: ["Entrega"] })
    expect(bookingMargin({ ...quote, items: [quote.items[1]] }, { recipes: [cake], menus: [] })).toBeNull()
  })
  it("duplicar deja una cotización limpia", () => {
    let n = 0
    const paid = booking({ payments: [pay({})], status: "delivered", sale: { ticketId: "x", day: "2026-12-20", at: "", tip: 0, payments: [] } })
    const copy = duplicateBooking(paid, { id: "b2", number: 8, itemId: () => `n${n++}`, now: NOW })
    expect(copy).toMatchObject({ id: "b2", number: 8, status: "quote", dueDate: "", payments: [] })
    expect(copy.sale).toBeUndefined()
    expect(copy.items.map((i) => i.id)).toEqual(["n0", "n1"])
  })
})
