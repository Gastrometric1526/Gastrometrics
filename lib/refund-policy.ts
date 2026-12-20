/**
 * Política de devolución (docs/457, propuesta del dueño): garantía comercial de 14 días naturales
 * sobre el PRIMER pago de una suscripción (mensual o anual); renovación accidental hasta 72 horas,
 * sujeta a revisión; cobros duplicados o incorrectos y fallos graves se revisan siempre. Después
 * del plazo, cancelar no devuelve: conserva el acceso hasta el fin del período pagado. Los
 * períodos gratis (fundadoras, referidos, prueba de 14 días) no tienen cobro y no aplican. Esta
 * política no limita los derechos que la ley le dé a cada persona (eso lo decide el dueño en la
 * revisión). La aprobación es siempre manual, en /admin.
 */
export const GUARANTEE_DAYS = 14
export const ACCIDENTAL_RENEWAL_HOURS = 72

export type RefundKind = "guarantee" | "accidental_renewal" | "duplicate" | "service" | "other"
export const REFUND_KINDS: RefundKind[] = ["guarantee", "accidental_renewal", "duplicate", "service", "other"]

export type RefundStatus = "pending" | "refunded_full" | "refunded_partial" | "credited" | "rejected"

export interface RefundEligibility {
  eligible: boolean
  refundableCents: number
  /** El dueño decide (no basta con el plazo). */
  review: boolean
}

export function refundEligibility(input: { kind: RefundKind; firstPayment: boolean; paidAt: string; amountCents: number; now: number }): RefundEligibility {
  const no = { eligible: false, refundableCents: 0, review: false }
  if (!(input.amountCents > 0)) return no
  const elapsed = input.now - Date.parse(input.paidAt)
  if (!Number.isFinite(elapsed) || elapsed < 0) return { eligible: true, refundableCents: input.amountCents, review: true }
  switch (input.kind) {
    case "guarantee":
      return input.firstPayment && elapsed <= GUARANTEE_DAYS * 86_400_000 ? { eligible: true, refundableCents: input.amountCents, review: false } : no
    case "accidental_renewal":
      return !input.firstPayment && elapsed <= ACCIDENTAL_RENEWAL_HOURS * 3_600_000 ? { eligible: true, refundableCents: input.amountCents, review: true } : no
    default:
      return { eligible: true, refundableCents: input.amountCents, review: true }
  }
}

export function parseRefundKind(value: unknown): RefundKind | null {
  return REFUND_KINDS.includes(value as RefundKind) ? (value as RefundKind) : null
}
