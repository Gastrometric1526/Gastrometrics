import { describe, expect, it } from "vitest"
import { mainMethod, methodSplit, ONE_PAYMENT, paymentsFrom, rebalancePayments, withTip } from "./ticket-payments"
import { computeCashUp, emptyCashUp, salesByPayment, summarizeCashUps } from "./cash-up"
import { buildImportLines, draftTicketsFromImport, emptyTicket, summarizeTickets, ticketsToSave } from "./manual-sales"
import { bookingMoney } from "./booking-money"
import type { SalesImport, SalesTicket } from "@/types/sales-import"

const day = (tickets: Partial<SalesTicket>[], sales: number[], money: SalesImport["money"] = []): SalesImport => ({
  id: "d", businessId: "b", fileName: "", importedAt: "2026-12-20T12:00:00.000Z", periodStart: new Date("2026-12-20T00:00:00").toISOString(), periodEnd: null,
  totalRevenue: 0, totalTheoreticalCost: 0, lineCount: 0, unmatchedDishNames: [], source: "manual",
  tickets: tickets.map((t, i) => ({ ...emptyTicket(`t${i}`), ...t })),
  lines: sales.map((revenue, i) => ({ id: `l${i}`, rawDishName: "x", recipeId: "r", quantity: 1, unitPrice: revenue, revenue, theoreticalCost: 0, ticketId: `t${i}` })),
  money,
})

describe("pago de una cuenta en varias formas", () => {
  it("una cuenta de antes (una sola forma) se lee igual", () => {
    expect(methodSplit({ payment: "cash", tip: 10 }, 100)).toEqual([{ method: "cash", sales: 100, tip: 10 }])
    expect(methodSplit({ payment: null, tip: 0 }, 100)).toEqual([{ method: "none", sales: 100, tip: 0 }])
  })
  it("500 pagados: 300 en efectivo y 200 con tarjeta, con 50 de propina en la tarjeta", () => {
    const payments = withTip([{ method: "cash", amount: 300 }, { method: "card", amount: 200 }], 50)
    expect(payments).toEqual([{ method: "cash", amount: 300 }, { method: "card", amount: 200, tip: 50 }])
    expect(methodSplit({ payment: "cash", tip: 50, payments }, 450)).toEqual([
      { method: "cash", sales: 300, tip: 0 },
      { method: "card", sales: 150, tip: 50 },
    ])
    expect(mainMethod(payments)).toBe("cash")
  })
  it("lo elegido en pantalla dice qué se cobró y cuánto falta", () => {
    expect(paymentsFrom(ONE_PAYMENT, 500)).toEqual({ payments: [{ method: "cash", amount: 500 }], missing: 0 })
    expect(paymentsFrom({ split: true, method: "cash", amounts: { cash: 300, card: 150 } }, 500)).toEqual({ payments: [{ method: "cash", amount: 300 }, { method: "card", amount: 150 }], missing: 50 })
  })
  it("una propina mayor que la parte con tarjeta sigue en la otra", () => {
    expect(withTip([{ method: "card", amount: 20 }, { method: "cash", amount: 80 }], 30)).toEqual([{ method: "card", amount: 20, tip: 20 }, { method: "cash", amount: 80, tip: 10 }])
  })
  it("el cuadre reparte cada parte en su forma de pago", () => {
    const imp = day([{ payment: "cash", tip: 50, payments: [{ method: "cash", amount: 300 }, { method: "card", amount: 200, tip: 50 }] }, { payment: "cash" }], [450, 100])
    const by = salesByPayment(imp)
    expect(by.cash.sales).toBe(400)
    expect(by.card).toMatchObject({ sales: 150, tips: 50 })
    const r = computeCashUp(imp, { ...emptyCashUp(""), openingFloat: 1000, countedCash: 1400, terminalTotal: 200 })
    expect(r.rows.map((x) => x.expected)).toEqual([1400, 200, 0])
    expect(r.status).toBe("balanced")
  })
  it("Reportes suma cada forma de pago, y el total es la venta una sola vez", () => {
    const s = summarizeTickets([day([{ payment: "cash", tip: 50, payments: [{ method: "cash", amount: 300 }, { method: "card", amount: 200, tip: 50 }] }], [450])])
    expect(s.revenue).toBe(450)
    expect(Object.fromEntries(s.byPayment.map((r) => [r.key, r.revenue]))).toEqual({ cash: 300, card: 150 })
  })
  it("al corregir una cuenta, la diferencia va al último pago que no es anticipo", () => {
    const p = [{ method: "transfer" as const, amount: 200, deposit: true as const }, { method: "cash" as const, amount: 300 }]
    expect(rebalancePayments(p, 550)).toEqual([p[0], { method: "cash", amount: 350 }])
    expect(rebalancePayments(p, 200)).toEqual([p[0]])
    expect(rebalancePayments([p[0]], 260)).toEqual([p[0], { method: "credit", amount: 60 }])
    expect(rebalancePayments(p, 500)).toBe(p)
  })
  it("editar el registro en Ventas conserva los pagos y los ajusta al total nuevo", () => {
    const imp = day([{ payment: "cash", payments: [{ method: "cash", amount: 60 }, { method: "card", amount: 40 }] }], [100])
    const [draft] = draftTicketsFromImport(imp, () => "n")
    draft.items[0].quantity = 2
    expect(ticketsToSave([draft])[0].payments).toEqual([{ method: "cash", amount: 60 }, { method: "card", amount: 140 }])
  })
})

describe("anticipos: el dinero entra un día y la venta es otro", () => {
  const deposit = { id: "p1", bookingId: "b1", label: "#1 Ana", kind: "deposit" as const, method: "cash" as const, amount: 500 }
  it("el día del anticipo hay dinero en caja y cero ventas", () => {
    const imp = day([], [], [deposit])
    const r = computeCashUp(imp, { ...emptyCashUp(""), countedCash: 500 })
    expect(r.rows[0]).toMatchObject({ sales: 0, other: 500, expected: 500, difference: 0 })
    expect(r.unassigned.tickets).toBe(0)
    expect(summarizeTickets([imp]).revenue).toBe(0)
    expect(summarizeCashUps([imp]).daysWithSales).toBe(1)
  })
  it("el día de la entrega la venta es completa y la caja solo espera el saldo", () => {
    const imp = day([{ payment: "cash", payments: [{ method: "cash", amount: 500, deposit: true }, { method: "card", amount: 700 }] }], [1200])
    const r = computeCashUp(imp, { ...emptyCashUp(""), countedCash: 0, terminalTotal: 700 })
    expect(r.rows.map((x) => x.expected)).toEqual([0, 700, 0])
    expect(r.deposits).toBe(500)
    expect(r.status).toBe("balanced")
    const by = Object.fromEntries(summarizeTickets([imp]).byPayment.map((x) => [x.key, x.revenue]))
    expect(by).toEqual({ cash: 500, card: 700 })
  })
  it("una devolución sale de la caja y lo que queda a crédito no se espera en ella", () => {
    const imp = day([{ payment: null, payments: [{ method: "credit", amount: 300 }] }], [300], [{ ...deposit, kind: "refund", amount: -200 }])
    const r = computeCashUp(imp, { ...emptyCashUp(""), openingFloat: 1000, countedCash: 800 })
    expect(r.rows[0]).toMatchObject({ expected: 800, difference: 0 })
    expect(r.credit).toEqual({ tickets: 1, amount: 300 })
  })
  it("resumen: recibido, devuelto, aplicado, en poder del negocio y por cobrar", () => {
    const d1 = day([], [], [deposit, { ...deposit, id: "p2", bookingId: "b2", method: "transfer", amount: 300 }])
    const d2 = day([{ payments: [{ method: "cash", amount: 500, deposit: true }, { method: "credit", amount: 700 }] }], [1200], [{ ...deposit, id: "p3", bookingId: "b2", kind: "refund", amount: -100 }])
    const d3 = day([], [], [{ ...deposit, id: "p4", kind: "collection", method: "card", amount: 250 }])
    expect(bookingMoney([d1, d2, d3])).toEqual({ received: 800, refunded: 100, applied: 500, held: 200, credit: 700, collected: 250, receivable: 450 })
  })
})

describe("línea sin receta", () => {
  it("un cargo escrito a mano no queda unido a ninguna receta", () => {
    const [l] = buildImportLines([{ ...emptyTicket("t"), items: [{ id: "i", sourceType: "recipe", refId: "", name: "Transporte", quantity: 1, unitPrice: 200, unitCost: 0 }] }], "2026-12-20")
    expect(l.recipeId).toBeNull()
    expect(l.revenue).toBe(200)
  })
})
