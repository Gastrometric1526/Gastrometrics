/**
 * Las tareas programadas (vercel.json) y cuánto pueden tardar en volver a correr antes de
 * contarse como atrasadas (docs/195, docs/391). Lo usan /admin → Salud y el vigilante que cada
 * tarea corre sobre las demás (lib/services/cron-watch.ts).
 */
import type { CronRunInfo } from "@/lib/services/cron-runs"

export const CRON_JOBS = [
  { job: "activation-emails", schedule: "14:00 UTC", maxGapHours: 26, label: "Correos y procesos diarios" },
  { job: "keep-alive", schedule: "08:00 UTC", maxGapHours: 26, label: "Respaldos y conexión con la base" },
] as const

/** Pasos de «Correos y procesos diarios», con el nombre que se registra en «fail:…» y se reintenta suelto. */
export const DAILY_STEP_KEYS = ["signupDigest", "activation", "founderSeats", "founderPricing", "founderGrants", "planExpiry", "scheduledRenewals", "expiredDowngrades", "referrals", "supportAutoClose", "experienceSurvey", "deletionPurge", "recoveryPurge", "rateLimitPrune", "stripeEventsPrune", "founderCheckin", "engagement", "reengagement"] as const
export type DailyStepKey = (typeof DAILY_STEP_KEYS)[number]

export type CronJobDef = (typeof CRON_JOBS)[number]

/** Tareas que no corrieron dentro de su margen, o que nunca dejaron registro. */
export function overdueCronJobs(latest: Pick<CronRunInfo, "job" | "lastRunAt">[], now: number = Date.now()): CronJobDef[] {
  return CRON_JOBS.filter((def) => {
    const run = latest.find((r) => r.job === def.job)
    if (!run) return false
    if (!run.lastRunAt) return true
    return now - new Date(run.lastRunAt).getTime() > def.maxGapHours * 3_600_000
  })
}

/** `?steps=a,b` de un reintento: solo pasos conocidos, sin repetir. Vacío = corrida completa. */
export function parseRetrySteps(raw: string | null, known: readonly string[]): string[] | null {
  if (!raw || !raw.trim()) return null
  const wanted = raw.split(",").map((s) => s.trim()).filter((s) => known.includes(s))
  return wanted.length > 0 ? [...new Set(wanted)] : null
}

/**
 * Fallas que quedan después de un reintento: las de la corrida anterior que no se reintentaron,
 * más las reintentadas que volvieron a fallar.
 */
export function mergeRetryFailures(previous: string[], retried: string[], failedNow: string[]): string[] {
  return [...previous.filter((s) => !retried.includes(s)), ...failedNow.filter((s) => !previous.includes(s) || retried.includes(s))]
    .filter((s, i, all) => all.indexOf(s) === i)
    .sort((a, b) => order(previous, a) - order(previous, b))
}

function order(previous: string[], step: string): number {
  const i = previous.indexOf(step)
  return i === -1 ? Number.MAX_SAFE_INTEGER : i
}
