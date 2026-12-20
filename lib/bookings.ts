/**
 * Encargos: pedidos con fecha de entrega, anticipos y saldo (docs/445). Puro.
 *
 * Reglas de dinero:
 * - Un anticipo NO es venta: entra a la caja del día en que se recibe (`SalesImport.money`).
 * - La venta se anota completa el día de la entrega, una sola vez (id fijo por encargo), con las
 *   mismas funciones del cobro del POS. El anticipo aparece en ella como parte del pago.
 * - Lo que no se cobra al entregar queda por cobrar; cobrarlo después mueve la caja, no la venta.
 * - Al cancelar, lo que no se devuelve es un ingreso de ese día.
 */
import { buildPosSale, orderWithCurrentCosts, type PosTaxOf } from "@/lib/pos"
import { buildPosReceipt, type PosReceipt } from "@/lib/pos-waiter"
import { formatDate, toIsoDate } from "@/lib/date-format"
import { withTip } from "@/lib/ticket-payments"
import { lineTaxAndCommission } from "@/lib/sales-analytics"
import type { ChannelRule } from "@/lib/sales-channels"
import type { Menu } from "@/lib/types/menus"
import type { Booking, BookingPayment, BookingStatus } from "@/types/booking"
import type { PosOrder } from "@/types/pos"
import type { Recipe } from "@/types/recipe"
import type { DayMoney, PaymentMethod, SalesChannel, SalesImport, SalesImportLine, SalesTicket, TicketPayment } from "@/types/sales-import"

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

// ─── Crear y ordenar ──────────────────────────────────────────────────────────

export function newBooking(o: { id: string; number: number; dueDate: string; channel: SalesChannel; now?: Date }): Booking {
  const at = (o.now ?? new Date()).toISOString()
  return {
    id: o.id, number: o.number, kind: "order", status: "confirmed", customerId: null, customer: { name: "", phone: "", email: "", taxId: "" },
    address: null, dueDate: o.dueDate, dueTime: null, channel: o.channel, guests: null, items: [], discount: 0, payments: [], notes: "", createdAt: at, updatedAt: at,
  }
}

export const nextBookingNumber = (list: Pick<Booking, "number">[]): number => list.reduce((m, b) => Math.max(m, b.number), 0) + 1

/** «#7 Ana»: sirve en los 6 idiomas. */
export const bookingLabel = (b: Pick<Booking, "number" | "customer">): string => `#${b.number} ${b.customer.name}`.trim()

const FLOW: BookingStatus[] = ["quote", "confirmed", "preparing", "ready", "delivered"]

export function nextStatus(status: BookingStatus): BookingStatus | null {
  const i = FLOW.indexOf(status)
  return i < 0 ? null : FLOW[i + 1] ?? null
}

/** En firme y sin entregar: lo que hay que preparar. */
export const isOpenBooking = (b: Pick<Booking, "status">): boolean => b.status === "confirmed" || b.status === "preparing" || b.status === "ready"

export interface BookingDay {
  day: string
  late: boolean
  bookings: Booking[]
}

/** Los abiertos por día de entrega y hora; lo atrasado queda primero. */
export function bookingsByDay(list: Booking[], today: string): BookingDay[] {
  const days = new Map<string, Booking[]>()
  for (const b of list.filter(isOpenBooking)) days.set(b.dueDate, [...(days.get(b.dueDate) ?? []), b])
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, bookings]) => ({ day, late: day < today, bookings: bookings.sort((a, b) => (a.dueTime ?? "99").localeCompare(b.dueTime ?? "99") || a.number - b.number) }))
}

// ─── Cotizaciones y eventos (docs/447) ───────────────────────────────────────

export const isExpiredQuote = (b: Pick<Booking, "status" | "validUntil">, today: string): boolean => b.status === "quote" && !!b.validUntil && b.validUntil < today

/** Cambia las personas del evento; lo marcado «uno por persona» toma la misma cantidad. */
export function withGuests(b: Booking, guests: number | null): Booking {
  return { ...b, guests, items: guests ? b.items.map((i) => (i.perGuest ? { ...i, quantity: guests } : i)) : b.items }
}

/** Una copia como cotización nueva: sin pagos, sin entrega y sin fecha. */
export function duplicateBooking(b: Booking, o: { id: string; number: number; itemId: () => string; now?: Date }): Booking {
  const at = (o.now ?? new Date()).toISOString()
  const { rev: _rev, sale: _sale, cancelled: _cancelled, ...rest } = b
  return { ...rest, id: o.id, number: o.number, status: "quote", dueDate: "", validUntil: null, payments: [], items: b.items.map((i) => ({ ...i, id: o.itemId() })), createdAt: at, updatedAt: at }
}

/** Anticipo acordado para confirmar. 0 = no se pidió. */
export const depositAsked = (b: Pick<Booking, "depositPercent">, total: number): number => round2((total * Math.min(Math.max(b.depositPercent ?? 0, 0), 100)) / 100)

export interface BookingMargin {
  net: number
  fee: number
  packaging: number
  cost: number
  left: number
  /** Lo que no tiene costo: queda fuera de las dos partes (docs/305), nunca como costo cero. */
  missing: string[]
}

/** Lo que queda antes de entregar, con el costo de hoy y las mismas reglas de Finanzas. null = nada tiene costo. */
export function bookingMargin(b: Booking, o: { recipes: Recipe[]; menus: Menu[]; taxOf?: PosTaxOf; channel?: ChannelRule }): BookingMargin | null {
  const order = orderWithCurrentCosts(bookingAsOrder(b), o.recipes, o.menus)
  const { lines } = buildPosSale(order, { seats: null, payment: null, discount: b.discount, tip: 0 }, o.recipes, b.updatedAt, "estimate", new Date(), o.taxOf, o.channel)
  const out: BookingMargin = { net: 0, fee: 0, packaging: 0, cost: 0, left: 0, missing: [] }
  for (const l of lines) {
    if (!(l.theoreticalCost > 0)) {
      out.missing.push(l.rawDishName)
      continue
    }
    const { tax, commission } = lineTaxAndCommission(l, o.recipes, o.menus)
    out.net += l.revenue - tax
    out.fee += commission
    out.packaging += (o.channel?.packagingCost ?? 0) * l.quantity
    out.cost += l.theoreticalCost
  }
  if (!(out.cost > 0)) return null
  const left = out.net - out.fee - out.packaging - out.cost
  return { net: round2(out.net), fee: round2(out.fee), packaging: round2(out.packaging), cost: round2(out.cost), left: round2(left), missing: out.missing }
}

// ─── Montos ───────────────────────────────────────────────────────────────────

/** El encargo como cuenta del POS, para usar sus mismos cálculos. Un cargo a mano no lleva receta. */
export function bookingAsOrder(b: Booking): PosOrder {
  return {
    id: b.id, tableId: null, tableLabel: bookingLabel(b), areaName: null, channel: b.channel, guests: b.guests, waiter: null, openedAt: b.createdAt, status: "open", updatedAt: b.updatedAt,
    items: b.items.map((i) => ({
      id: i.id, sourceType: i.sourceType === "menu" ? "menu" : "recipe", refId: i.sourceType === "custom" ? "" : i.refId, name: i.name, seat: null,
      quantity: i.quantity, unitPrice: i.unitPrice, unitCost: 0, extras: [], note: i.note, status: "new", sentAt: null, readyAt: null,
    })),
  }
}

export function bookingTotals(b: Booking, taxOf?: PosTaxOf, tip = 0): PosReceipt {
  const r = buildPosReceipt(bookingAsOrder(b), { seats: null, payment: "cash", discount: b.discount, tip }, new Date(), taxOf)
  return { ...r, paid: false, payment: null }
}

/** Comprobante: antes de entregar, lo pagado y el saldo; después, el recibo de la venta. */
export function bookingReceipt(b: Booking, taxOf?: PosTaxOf, now = new Date()): PosReceipt {
  const r = bookingTotals(b, taxOf, b.sale?.tip ?? 0)
  const { paid, balance } = balanceOf(b, round2(r.total - r.tip))
  return {
    ...r,
    paid: !!b.sale,
    at: b.sale?.at ?? now.toISOString(),
    ...(b.sale ? { payments: b.sale.payments } : { booking: { due: [formatDate(b.dueDate), b.dueTime].filter(Boolean).join(" · "), phone: b.customer.phone || null, address: b.address, paid, balance } }),
  }
}

const signed = (p: BookingPayment) => (p.kind === "refund" ? -p.amount : p.amount)

/** Pagado (sin propina) y lo que falta. Negativo = el cliente pagó de más. */
export function balanceOf(b: Booking, total: number): { paid: number; balance: number } {
  const atDelivery = (b.sale?.payments ?? []).filter((p) => !p.deposit && p.method !== "credit").reduce((s, p) => s + p.amount - (p.tip ?? 0), 0)
  const paid = round2(b.payments.reduce((s, p) => s + signed(p), 0) + atDelivery)
  return { paid, balance: round2(total - paid) }
}

export type PaymentState = "pending" | "partial" | "paid" | "partly_refunded" | "refunded"

export function paymentState(b: Booking, total: number): PaymentState {
  const { paid, balance } = balanceOf(b, total)
  if (b.payments.some((p) => p.kind === "refund") && balance > 0) return paid > 0 ? "partly_refunded" : "refunded"
  return paid <= 0 && total > 0 ? "pending" : balance > 0 ? "partial" : "paid"
}

// ─── Dinero del día ───────────────────────────────────────────────────────────

export function dayMoneyOf(b: Booking, p: BookingPayment): DayMoney {
  return { id: p.id, bookingId: b.id, label: bookingLabel(b), kind: p.kind, method: p.method, amount: signed(p) }
}

/** Suma el movimiento al registro del día (o crea uno sin ventas). Repetirlo no lo duplica. */
export function mergeMoneyIntoDay(day: SalesImport | null, money: DayMoney, ctx: { id: string; businessId: string; isoDate: string; fileName: string; now?: Date }): SalesImport {
  if (day?.money?.some((m) => m.id === money.id)) return day
  const base: SalesImport = day ?? {
    id: ctx.id, businessId: ctx.businessId, fileName: ctx.fileName, importedAt: (ctx.now ?? new Date()).toISOString(), periodStart: ctx.isoDate, periodEnd: ctx.isoDate,
    totalRevenue: 0, totalTheoreticalCost: 0, lineCount: 0, unmatchedDishNames: [], lines: [], tickets: [], source: "manual",
  }
  return { ...base, money: [...(base.money ?? []), money] }
}

/** Movimientos desde `since` que no llegaron al registro de su día (se cortó la conexión). */
export function missingDayMoney(bookings: Booking[], imports: SalesImport[], since: string): { day: string; money: DayMoney }[] {
  const known = new Set(imports.flatMap((i) => (i.money ?? []).map((m) => m.id)))
  return bookings.flatMap((b) => b.payments.filter((p) => p.day >= since && !known.has(p.id)).map((p) => ({ day: p.day, money: dayMoneyOf(b, p) })))
}

// ─── Entregar ─────────────────────────────────────────────────────────────────

/** Anticipos netos por forma de pago. Lo devuelto por otra vía baja el resto, nunca deja un pago negativo. */
function netDeposits(payments: BookingPayment[]): TicketPayment[] {
  const by = new Map<PaymentMethod, number>()
  for (const p of payments) if (p.kind !== "collection") by.set(p.method, round2((by.get(p.method) ?? 0) + signed(p)))
  let owed = round2([...by.values()].filter((n) => n < 0).reduce((s, n) => s - n, 0))
  const out: TicketPayment[] = []
  for (const [method, amount] of by) {
    if (amount <= 0) continue
    const used = Math.min(owed, amount)
    owed = round2(owed - used)
    if (amount > used) out.push({ method, amount: round2(amount - used), deposit: true })
  }
  return out
}

export const depositsHeld = (b: Booking): number => round2(netDeposits(b.payments).reduce((s, p) => s + p.amount, 0))

/** Deja decidida la entrega (día, cuenta y pagos). Si ya lo estaba, no cambia nada. `payments` incluye la propina. */
export function deliverBooking(b: Booking, o: { total: number; tip: number; payments: { method: PaymentMethod; amount: number }[]; day: string; now?: Date }): Booking {
  if (b.sale) return b
  const at = (o.now ?? new Date()).toISOString()
  const deposits = netDeposits(b.payments)
  const now = o.payments.filter((p) => p.amount > 0)
  const credit = round2(o.total + o.tip - [...deposits, ...now].reduce((s, p) => s + p.amount, 0))
  const payments: TicketPayment[] = [...deposits, ...withTip(now, o.tip), ...(credit > 0 ? [{ method: "credit" as const, amount: credit }] : [])]
  return { ...b, sale: { ticketId: `booking-${b.id}`, day: o.day, at, tip: o.tip, payments }, updatedAt: at }
}

type Sale = { ticket: SalesTicket; lines: SalesImportLine[] }

/** La venta de un encargo entregado: la misma del POS, con el costo de hoy de cada plato. */
export function bookingSale(b: Booking, o: { recipes: Recipe[]; menus: Menu[]; taxOf?: PosTaxOf; channel?: ChannelRule }): Sale {
  if (!b.sale) throw new Error("booking-not-delivered")
  const { ticketId, day, at, tip, payments } = b.sale
  const order = orderWithCurrentCosts(bookingAsOrder(b), o.recipes, o.menus)
  const { ticket, lines } = buildPosSale(order, { seats: null, payment: null, payments, discount: b.discount, tip }, o.recipes, new Date(`${day}T00:00:00`).toISOString(), ticketId, new Date(at), o.taxOf, o.channel)
  return { ticket: { ...ticket, note: bookingLabel(b), bookingId: b.id }, lines }
}

// ─── Cancelar ─────────────────────────────────────────────────────────────────

export function cancelBooking(b: Booking, o: { refund: { id: string; method: PaymentMethod; amount: number } | null; day: string; now?: Date }): Booking {
  const at = (o.now ?? new Date()).toISOString()
  const payments: BookingPayment[] = o.refund && o.refund.amount > 0 ? [...b.payments, { ...o.refund, kind: "refund", day: o.day, at }] : b.payments
  const next = { ...b, payments, status: "cancelled" as const, updatedAt: at }
  return { ...next, cancelled: { at, day: o.day, kept: depositsHeld(next) } }
}

/** El anticipo que no se devolvió, como ingreso del día de la cancelación. null = no quedó nada. */
export function keptDepositSale(b: Booking, name: string): Sale | null {
  if (!b.cancelled || !(b.cancelled.kept > 0)) return null
  const { kept, day, at } = b.cancelled
  const order = { ...bookingAsOrder(b), items: [{ ...bookingAsOrder(b).items[0], id: `kept-${b.id}`, sourceType: "recipe" as const, refId: "", name, seat: null, quantity: 1, unitPrice: kept, unitCost: 0, extras: [], note: null, status: "new" as const, sentAt: null, readyAt: null }] }
  const { ticket, lines } = buildPosSale(order, { seats: null, payment: null, payments: netDeposits(b.payments), discount: 0, tip: 0 }, [], new Date(`${day}T00:00:00`).toISOString(), `booking-${b.id}-kept`, new Date(at))
  return { ticket: { ...ticket, guests: null, note: bookingLabel(b), bookingId: b.id }, lines }
}

// ─── Dos aparatos ─────────────────────────────────────────────────────────────

const byId = <T extends { id: string }>(a: T[], b: T[]): T[] => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))]

/** Junta mi cambio con el de otro aparato. Lo entregado o cancelado allá ya no se toca. */
export function mergeBooking(base: Booking | null, mine: Booking, theirs: Booking): Booking {
  if (theirs.sale || theirs.status === "cancelled") return theirs
  // Entregar o cancelar se decidió con los pagos de antes: se revisa de nuevo con los de ahora.
  if ((mine.sale && !base?.sale) || (mine.status === "cancelled" && base?.status !== "cancelled")) return theirs
  const out: Booking = { ...theirs }
  for (const key of Object.keys(mine) as (keyof Booking)[]) {
    if (key === "rev" || key === "payments" || key === "status") continue
    if (!base || JSON.stringify(mine[key]) !== JSON.stringify(base[key])) (out as unknown as Record<string, unknown>)[key] = mine[key]
  }
  out.payments = byId(theirs.payments, mine.payments)
  out.status = mine.status === "cancelled" || FLOW.indexOf(mine.status) > FLOW.indexOf(theirs.status) ? mine.status : theirs.status
  return out
}

// ─── Clientes ─────────────────────────────────────────────────────────────────

export function customerSummary(customerId: string, list: Booking[], totalOf: (b: Booking) => number): { bookings: number; sold: number; owes: number } {
  const mine = list.filter((b) => b.customerId === customerId && b.status !== "cancelled" && b.status !== "quote")
  const done = mine.filter((b) => b.status === "delivered")
  return {
    bookings: mine.length,
    sold: round2(done.reduce((s, b) => s + totalOf(b), 0)),
    owes: round2(done.reduce((s, b) => s + Math.max(0, balanceOf(b, totalOf(b)).balance), 0)),
  }
}

/** Primer día que se revisa al buscar dinero sin anotar. */
export function daysBefore(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() - n)
  return toIsoDate(d)
}
