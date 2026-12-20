/**
 * Reglas puras de cobros (docs/242), cubiertas por pruebas y comprobadas contra Stripe de
 * prueba con relojes de prueba.
 */

export const LIVE_SUBSCRIPTION_STATUSES = ["active", "trialing", "past_due"]

/**
 * ¿Checkout cobró de verdad? (docs/455). «paid», o «no_payment_required» cuando el saldo a favor
 * cubrió todo el primer cobro y la suscripción quedó activa. Una prueba gratis («trialing») no.
 */
export function checkoutPaid(paymentStatus: string | null | undefined, subscriptionStatus: string | null | undefined): boolean {
  if (paymentStatus === "paid") return true
  return paymentStatus === "no_payment_required" && subscriptionStatus === "active"
}

/**
 * ¿La factura de un pago programado quedó pagada? Se mira `total`, no `amount_paid`: si el
 * saldo a favor (meses ganados) cubre toda la factura, Stripe la marca pagada con
 * amount_paid 0 y total 2500. La factura de la prueba tiene total 0 y no cuenta.
 */
export function renewalInvoicePaid(invoice: { status?: string | null; total?: number | null }): boolean {
  return invoice.status === "paid" && (invoice.total ?? 0) > 0
}

/**
 * ¿Un evento de esta suscripción puede cambiar el plan de la cuenta? Stripe no garantiza el
 * orden: un evento viejo puede llegar después de una cancelación o de un pago nuevo. La de la
 * cuenta siempre manda; otra solo entra si sigue viva en Stripe (`status` es el estado leído
 * de Stripe en ese momento, no el que trae el evento).
 */
export function subscriptionEventApplies(input: {
  subscriptionId: string
  accountSubscriptionId: string | null | undefined
  status: string
}): boolean {
  return input.accountSubscriptionId === input.subscriptionId || LIVE_SUBSCRIPTION_STATUSES.includes(input.status)
}

/**
 * ¿Volver de Stripe Checkout (`/api/checkout/session`) puede aplicar el plan pagado? Solo si la
 * suscripción de ese pago sigue viva en Stripe (`liveStatus`, leído en ese momento) y la cuenta
 * no tiene otra suscripción guardada. Así un enlace viejo de «pago exitoso» que quedó en el
 * historial no devuelve un plan cancelado ni pisa otra suscripción (docs/375).
 */
export function checkoutReturnApplies(input: {
  sessionSubscriptionId: string | null
  accountSubscriptionId: string | null | undefined
  liveStatus: string | null
}): boolean {
  if (!input.sessionSubscriptionId || !input.liveStatus) return false
  if (!LIVE_SUBSCRIPTION_STATUSES.includes(input.liveStatus)) return false
  return !input.accountSubscriptionId || input.accountSubscriptionId === input.sessionSubscriptionId
}

/** Lo que una cuenta tiene de más para un plan. Solo informa: no se bloquea ni se borra nada. */
export function planExcess(input: { businesses: number; maxBusinesses: number; teamMembers: number; maxTeamMembers: number }) {
  return {
    businesses: input.businesses > input.maxBusinesses ? { count: input.businesses, max: input.maxBusinesses } : null,
    team: input.teamMembers > input.maxTeamMembers ? { count: input.teamMembers, max: input.maxTeamMembers } : null,
  }
}
