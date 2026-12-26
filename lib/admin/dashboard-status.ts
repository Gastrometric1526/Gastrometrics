import { CRON_JOBS } from "@/lib/cron-jobs"
import type { HealthResponse } from "@/components/admin/health-panel"
import type { RevenueSummary } from "@/lib/admin/revenue"

export type CheckCoverage = "loading" | "ready" | "unknown"
export type RevenueSnapshot = RevenueSummary & { configured?: boolean; mode?: "live" | "test"; checkedAt?: string }

/** Report only what the existing health endpoint actually verifies. Empty problems alone
 * cannot establish a healthy system when a provider or scheduled job was not checked. */
export function healthOverview(data: HealthResponse | null, error = false): "unknown" | "bad" | "ok" {
  if (error || !data || !Array.isArray(data.problems)) return "unknown"
  if (data.problems.length > 0) return "bad"
  if (!data.checks?.schema || !data.checks.crons || !data.checks.dailySteps || !data.checks.appEmails ||
      !data.database?.ok || !data.provider?.available || !data.provider.complete || !data.webhook || "error" in data.webhook ||
      !data.webhook.configured || !data.webhook.healthy || data.config?.stripeMode !== "live" ||
      !CRON_JOBS.every((job) => data.crons?.some((c) => c.job === job.job && c.ok === true && !c.late))) return "unknown"
  return "ok"
}

export function revenueAvailable(data: RevenueSnapshot | null, error = false): data is RevenueSnapshot {
  return !error && !!data && data.configured !== false && typeof data.currency === "string" &&
    Number.isFinite(data.mrr) && Number.isFinite(data.collected30d) &&
    Number.isFinite(data.activeSubscriptions) && Array.isArray(data.failed) && Array.isArray(data.scheduledCancellations)
}

export function alertCoverage(counts: CheckCoverage, health: ReturnType<typeof healthOverview>, revenue: boolean, loading: boolean): CheckCoverage {
  if (counts === "unknown" || (!loading && (!revenue || health === "unknown"))) return "unknown"
  if (counts === "loading" || loading) return "loading"
  return "ready"
}
