/**
 * Cuota de importar recetas desde un enlace (docs/398). Puro: los topes viven en lib/plans.ts;
 * el conteo y la reserva atómica, en la base (migración 0049, `lib/services/url-import-quota.ts`).
 */
import { URL_IMPORT_MONTHLY_LIMIT } from "@/lib/plans"

export { URL_IMPORT_MONTHLY_LIMIT }

/** Tope del mes para un plan (null = sin límite). Un plan desconocido cuenta como Foodie. */
export function urlImportLimitFor(planSlug: string | null | undefined): number | null {
  const slug = planSlug && planSlug in URL_IMPORT_MONTHLY_LIMIT ? planSlug : "foodie"
  return URL_IMPORT_MONTHLY_LIMIT[slug]
}

/** Mes calendario en UTC, «AAAA-MM». */
export function quotaMonth(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7)
}

/** Cuándo vuelve a empezar la cuota (primer día del mes siguiente, UTC). */
export function nextMonthStart(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString()
}
