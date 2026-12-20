/**
 * Cómo se pagó una cuenta cuando no fue de una sola forma (docs/445): pago mixto, anticipos
 * recibidos otro día y lo que quedó por cobrar. Puro.
 *
 * - `payments` suma el total de la cuenta con su propina.
 * - Un pago con `deposit` es dinero que entró antes: forma parte de la venta, pero la caja lo
 *   cuenta el día en que entró (`SalesImport.money`), nunca dos veces.
 * - «credit» = se entregó y falta cobrarlo.
 * - Una cuenta sin `payments` se lee como siempre (`payment`).
 */
import type { PaymentMethod, SalesTicket, TicketPayment } from "@/types/sales-import"

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export type SplitMethod = PaymentMethod | "credit" | "none"

export interface MethodPart {
  method: SplitMethod
  /** Venta cobrada así (sin la propina). */
  sales: number
  tip: number
  deposit?: boolean
}

/** Venta y propina de una cuenta por forma de pago. `sales` = la venta de sus líneas. */
export function methodSplit(ticket: Pick<SalesTicket, "payment" | "payments" | "tip">, sales: number): MethodPart[] {
  if (!ticket.payments?.length) return [{ method: ticket.payment ?? "none", sales: round2(sales), tip: round2(ticket.tip || 0) }]
  return ticket.payments.map((p) => ({ method: p.method, sales: round2(p.amount - (p.tip ?? 0)), tip: round2(p.tip ?? 0), ...(p.deposit ? { deposit: true } : {}) }))
}

const TIP_ORDER = ["card", "transfer", "cash", "other"]

/** Anota en qué pago va la propina: primero la tarjeta, que es donde suele cobrarse. */
export function withTip(payments: TicketPayment[], tip: number): TicketPayment[] {
  let left = round2(Math.max(tip, 0))
  const tips = new Map<TicketPayment, number>()
  const order = payments.filter((p) => !p.deposit && p.method !== "credit").sort((a, b) => TIP_ORDER.indexOf(a.method) - TIP_ORDER.indexOf(b.method))
  for (const p of order) {
    const part = Math.min(left, p.amount)
    if (part > 0) tips.set(p, round2(part))
    left = round2(left - part)
  }
  return payments.map((p) => (tips.has(p) ? { ...p, tip: tips.get(p) } : p))
}

/** La forma de pago de mayor monto, para las pantallas que muestran una sola. */
export function mainMethod(payments: TicketPayment[]): PaymentMethod | null {
  const paid = payments.filter((p): p is TicketPayment & { method: PaymentMethod } => p.method !== "credit" && p.amount > 0)
  return paid.sort((a, b) => b.amount - a.amount)[0]?.method ?? null
}

export const paidTotal = (payments: Pick<TicketPayment, "amount">[]): number => round2(payments.reduce((s, p) => s + p.amount, 0))

/**
 * Los mismos pagos cuando el total de la cuenta cambió (se corrigió en Ventas): la diferencia
 * va al último pago del día. Los anticipos no se tocan, porque ese dinero ya entró.
 */
export function rebalancePayments(payments: TicketPayment[], total: number): TicketPayment[] {
  let diff = round2(total - paidTotal(payments))
  if (diff === 0) return payments
  const out = payments.map((p) => ({ ...p }))
  for (let i = out.length - 1; i >= 0 && diff !== 0; i--) {
    if (out[i].deposit) continue
    const next = Math.max(0, round2(out[i].amount + diff))
    diff = round2(diff - (next - out[i].amount))
    out[i].amount = next
    if (out[i].tip && out[i].tip! > next) out[i].tip = next
  }
  if (diff > 0) out.push({ method: "credit", amount: diff })
  return out.filter((p) => p.amount > 0)
}

/** Lo elegido en pantalla: una sola forma, o un monto por cada una. */
export interface PaymentChoice {
  split: boolean
  method: PaymentMethod
  amounts: Partial<Record<PaymentMethod, number>>
}

export const ONE_PAYMENT: PaymentChoice = { split: false, method: "cash", amounts: {} }

/** Pagos que salen de lo elegido y cuánto falta (negativo = sobra) para llegar al total. */
export function paymentsFrom(choice: PaymentChoice, total: number): { payments: { method: PaymentMethod; amount: number }[]; missing: number } {
  if (!choice.split) return { payments: total > 0 ? [{ method: choice.method, amount: round2(total) }] : [], missing: 0 }
  const payments = (["cash", "card", "transfer", "other"] as const).map((method) => ({ method, amount: round2(choice.amounts[method] ?? 0) })).filter((p) => p.amount > 0)
  return { payments, missing: round2(total - paidTotal(payments)) }
}
