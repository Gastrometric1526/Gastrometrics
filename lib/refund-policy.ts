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

/** A stored pending request must carry verified charge/policy fields and have no
 * prior resolution markers before any financial action. Legacy NULL fields are
 * unknown, not false; do not infer them from dates, status or old JSON shapes. */
export function hasVerifiedRefundContract(row: {
  account_id: unknown; kind: unknown; amount_cents: unknown; refundable_cents: unknown; currency: unknown;
  invoice_id: unknown; paid_at: unknown; first_payment: unknown; eligible: unknown;
  refunded_cents: unknown; credit_cents: unknown; stripe_refund_id: unknown;
  resolved_at: unknown; resolved_by: unknown; note: unknown;
}): boolean {
  const amount = row.amount_cents
  const refundable = row.refundable_cents
  return typeof row.account_id === "string" && row.account_id.length > 0
    && parseRefundKind(row.kind) !== null
    && typeof amount === "number" && Number.isSafeInteger(amount) && amount > 0
    && typeof refundable === "number" && Number.isSafeInteger(refundable) && refundable >= 0 && refundable <= amount
    && typeof row.currency === "string" && /^[a-z]{3}$/i.test(row.currency)
    && typeof row.invoice_id === "string" && row.invoice_id.length > 0
    && typeof row.paid_at === "string" && Number.isFinite(Date.parse(row.paid_at))
    && typeof row.first_payment === "boolean" && typeof row.eligible === "boolean"
    && row.refunded_cents === 0 && row.credit_cents === 0 && row.stripe_refund_id === null
    && row.resolved_at === null && row.resolved_by === null
    && (row.note === null || typeof row.note === "string")
}
