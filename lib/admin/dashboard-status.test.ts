import { describe, expect, it } from "vitest"
import { alertCoverage, healthOverview, revenueAvailable, type RevenueSnapshot } from "./dashboard-status"
import type { HealthResponse } from "@/components/admin/health-panel"
import { CRON_JOBS } from "@/lib/cron-jobs"

function healthy(): HealthResponse {
  return {
    checkedAt: "2026-12-25T18:00:00Z",
    problems: [], config: { stripeMode: "live", items: [], siteUrl: null },
    checks: { schema: true, crons: true, dailySteps: true, appEmails: true }, migrations: [], database: { ok: true, ms: 14 },
    webhook: { configured: true, livemode: true, healthy: true, endpoints: [], checkedAt: "2026-12-25T18:00:00Z" },
    crons: CRON_JOBS.map((c) => ({ job: c.job, schedule: c.schedule, lastRunAt: "2026-12-25T15:00:00Z", ok: true, failedSteps: [], late: false })),
    appEmails: { total7d: 0, byType: [] },
    provider: { available: true, complete: true, sampled: 0, counts: {}, last24h: 0, problems: [] },
  }
}
describe("admin summary only reports verified status", () => {
  it("uses a good status only for complete health, never missing, stale or partial results", () => {
    const data = healthy()
    expect(healthOverview(data)).toBe("ok")
    expect(healthOverview(null)).toBe("unknown")
    expect(healthOverview({} as HealthResponse)).toBe("unknown")
    expect(healthOverview(data, true)).toBe("unknown")
    expect(healthOverview({ ...data, provider: { available: false, reason: "unavailable" } })).toBe("unknown")
    expect(healthOverview({ ...data, provider: { available: true, complete: false, sampled: 300, counts: {}, last24h: 300, problems: [] } })).toBe("unknown")
    expect(healthOverview({ ...data, checks: { schema: true, crons: false, dailySteps: true, appEmails: true } })).toBe("unknown")
    expect(healthOverview({ ...data, checks: { schema: true, crons: true, dailySteps: true, appEmails: false } })).toBe("unknown")
    expect(healthOverview({ ...data, crons: [] })).toBe("unknown")
    expect(healthOverview({ ...data, crons: [data.crons[0]] })).toBe("unknown")
    expect(healthOverview({ ...data, config: { ...data.config, stripeMode: "test" } })).toBe("unknown")
    expect(healthOverview({ ...data, webhook: { error: "failed" } })).toBe("unknown")
    expect(healthOverview({ ...data, problems: ["database"] })).toBe("bad")
  })
  it("does not mistake real zero revenue for unavailable revenue", () => {
    const summary = { currency: "usd", mrr: 0, collected30d: 0, activeSubscriptions: 0, failed: [], scheduledCancellations: [] } as unknown as RevenueSnapshot
    expect(revenueAvailable(summary)).toBe(true)
    expect(revenueAvailable(summary, true)).toBe(false)
    expect(revenueAvailable({ ...summary, configured: false })).toBe(false)
    expect(revenueAvailable({} as RevenueSnapshot)).toBe(false)
  })
  it("does not give all-clear until all monitored sources responded", () => {
    expect(alertCoverage("ready", "ok", true, false)).toBe("ready")
    expect(alertCoverage("loading", "ok", true, false)).toBe("loading")
    expect(alertCoverage("unknown", "ok", true, false)).toBe("unknown")
    expect(alertCoverage("ready", "unknown", true, false)).toBe("unknown")
    expect(alertCoverage("ready", "ok", false, false)).toBe("unknown")
    expect(alertCoverage("ready", "unknown", false, true)).toBe("loading")
  })
})
