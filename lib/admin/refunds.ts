/** Resumen de «Reembolsos y cancelaciones» en /admin (docs/457). */
export interface RefundSummary {
  pending: number
  pendingCents: number
  /** Devuelto de verdad a tarjetas (Stripe no devuelve su comisión). */
  refundedCents: number
  /** Dado como saldo a favor en la próxima factura. */
  creditedCents: number
  resolved: number
}

export function refundSummary(rows: { status: string; amount_cents: number; refunded_cents: number; credit_cents: number }[]): RefundSummary {
  const s: RefundSummary = { pending: 0, pendingCents: 0, refundedCents: 0, creditedCents: 0, resolved: 0 }
  for (const r of rows) {
    if (r.status === "pending") {
      s.pending++
      s.pendingCents += r.amount_cents || 0
      continue
    }
    s.resolved++
    s.refundedCents += r.refunded_cents || 0
    s.creditedCents += r.credit_cents || 0
  }
  return s
}
