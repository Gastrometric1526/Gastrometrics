/**
 * Horas ahorradas según lo que contestan las personas (docs/372). La pregunta corta
 * `hours_saved` (lib/feedback/ask-rules.ts) se responde con un rango; aquí se pasa a horas.
 * Nada de cifras de otras empresas: la portada solo muestra el promedio de respuestas reales,
 * y solo con PUBLIC_MIN_ANSWERS personas o más.
 */

export type HoursSavedAnswer = "none" | "1_2" | "3_5" | "6_10" | "gt10"

/** Valor medio de cada rango, en horas por semana («más de 10» cuenta como 12). */
export const HOURS_MIDPOINT: Record<HoursSavedAnswer, number> = { none: 0, "1_2": 1.5, "3_5": 4, "6_10": 8, gt10: 12 }

/** Respuestas (personas) necesarias para mostrar el promedio en el sitio público. */
export const PUBLIC_MIN_ANSWERS = 10

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

function midpointOf(answer: string): number | null {
  return Object.prototype.hasOwnProperty.call(HOURS_MIDPOINT, answer) ? HOURS_MIDPOINT[answer as HoursSavedAnswer] : null
}

/**
 * Horas acumuladas desde que creó la cuenta: valor medio × semanas completas, redondeado.
 * `null` si no respondió algo con horas («nada aún» o una respuesta desconocida).
 */
export function accumulatedHoursSaved(answer: string, accountCreatedAt: Date, now: Date): number | null {
  const perWeek = midpointOf(answer)
  if (!perWeek) return null
  const weeks = Math.max(0, Math.floor((now.getTime() - accountCreatedAt.getTime()) / WEEK_MS))
  return Math.round(perWeek * weeks)
}

export interface HoursSavedSummary {
  /** Personas con una respuesta válida (la última de cada una). */
  answers: number
  /** Promedio por semana, con un decimal; null sin respuestas. */
  avgPerWeek: number | null
  /** El mismo promedio, solo si llega a PUBLIC_MIN_ANSWERS personas. */
  publicAvgPerWeek: number | null
}

export interface HoursSavedRow {
  userId: string
  answer: string
  at: string
}

/** La última respuesta válida de cada persona. */
function latestAnswers(rows: HoursSavedRow[]): Map<string, string> {
  const latest = new Map<string, { answer: string; at: number }>()
  for (const r of rows) {
    if (midpointOf(r.answer) === null) continue
    const at = new Date(r.at).getTime()
    const prev = latest.get(r.userId)
    if (!prev || at >= prev.at) latest.set(r.userId, { answer: r.answer, at })
  }
  return new Map([...latest].map(([id, v]) => [id, v.answer]))
}

/** Horas acumuladas de todas las personas (para /admin), con la fecha de creación de cada cuenta. */
export function totalAccumulatedHours(rows: HoursSavedRow[], createdAtById: Map<string, string>, now: Date): number {
  let total = 0
  for (const [id, answer] of latestAnswers(rows)) {
    const created = createdAtById.get(id)
    if (!created) continue
    total += accumulatedHoursSaved(answer, new Date(created), now) ?? 0
  }
  return total
}

export function summarizeHoursSaved(rows: HoursSavedRow[]): HoursSavedSummary {
  const values = [...latestAnswers(rows).values()].map((a) => midpointOf(a) as number)
  if (!values.length) return { answers: 0, avgPerWeek: null, publicAvgPerWeek: null }
  const avg = Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10
  return { answers: values.length, avgPerWeek: avg, publicAvgPerWeek: values.length >= PUBLIC_MIN_ANSWERS ? avg : null }
}

/** Lo que la portada puede publicar: nada (ni cuántas personas respondieron) hasta PUBLIC_MIN_ANSWERS. */
export function publicHoursSaved(summary: HoursSavedSummary): { answers: number; avgPerWeek: number | null } {
  if (summary.publicAvgPerWeek === null) return { answers: 0, avgPerWeek: null }
  return { answers: summary.answers, avgPerWeek: summary.publicAvgPerWeek }
}
