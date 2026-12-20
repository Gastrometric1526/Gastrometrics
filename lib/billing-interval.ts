/**
 * Cobro mensual o anual (docs/457, decisión del dueño): el año cuesta 10 meses (dos gratis,
 * 16.67 %). El precio de fundadora se aplica primero al mes y después se multiplica.
 */
export type BillingInterval = "month" | "year"

export const ANNUAL_MONTHS_CHARGED = 10

export function parseInterval(value: unknown): BillingInterval {
  return value === "year" ? "year" : "month"
}

/** Lo que se cobra en cada período a partir del precio mensual. */
export function periodChargeCents(monthlyCents: number, interval: BillingInterval): number {
  return interval === "year" ? monthlyCents * ANNUAL_MONTHS_CHARGED : monthlyCents
}

/** Lo que se ahorra al año pagando anual. */
export function annualSavingsCents(monthlyCents: number): number {
  return monthlyCents * (12 - ANNUAL_MONTHS_CHARGED)
}

/** Intervalo de un precio de Stripe (`price.recurring`). */
export function intervalOfPrice(recurring: { interval?: string | null } | null | undefined): BillingInterval {
  return parseInterval(recurring?.interval)
}
