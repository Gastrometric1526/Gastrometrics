import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import es from "@/lib/i18n/locales/es"
import { TodoCard } from "./overview-panel"
import type { HealthResponse } from "./health-panel"
import type { CheckCoverage, RevenueSnapshot } from "@/lib/admin/dashboard-status"
import { CRON_JOBS } from "@/lib/cron-jobs"

vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key: keyof typeof es) => es[key] ?? key, language: "es" }) }))
const healthy = {
  checkedAt: "2026-12-25T18:00:00Z", problems: [], database: { ok: true }, config: { stripeMode: "live" },
  checks: { schema: true, crons: true, dailySteps: true, appEmails: true },
  provider: { available: true, complete: true }, webhook: { configured: true, healthy: true },
  crons: CRON_JOBS.map(c => ({ job: c.job, ok: true, late: false })),
} as unknown as HealthResponse
const zero = { mode: "live", currency: "usd", mrr: 0, collected30d: 0, activeSubscriptions: 0, failed: [], scheduledCancellations: [] } as unknown as RevenueSnapshot
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
const go = vi.fn()
function render(coverage: CheckCoverage, data: HealthResponse | null = healthy, revenue: RevenueSnapshot | null = zero, supportWaiting = 0, error = false) {
  act(() => root.render(<TodoCard feedbackCounts={{total:0,nuevo:0,bug:0}} supportWaiting={supportWaiting} recoveryPending={0} expiringSoon={0} legalPending={0}
    countCoverage={coverage} health={{data,error,loading:false,reload:vi.fn()}} revenue={{data:revenue,error:false,loading:false,reload:vi.fn()}} goTo={go} />))
}
beforeEach(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); go.mockClear()
})
afterEach(() => { act(() => root.unmount()); host.remove() })
describe("Admin actionable summary", () => {
  it("only shows all clear when every source was verified", () => {
    render("ready")
    expect(host.textContent).toContain(es.admin_todo_clear)
    render("unknown")
    expect(host.textContent).not.toContain(es.admin_todo_clear)
    expect(host.textContent).toContain(es.admin_todo_incomplete)
    render("ready", null)
    expect(host.textContent).not.toContain(es.admin_todo_clear)
    render("ready", { ...healthy, provider: { ...healthy.provider, complete: false } } as HealthResponse)
    expect(host.textContent).not.toContain(es.admin_todo_clear)
    render("ready", { ...healthy, checks: { ...healthy.checks, dailySteps: false } } as HealthResponse)
    expect(host.textContent).not.toContain(es.admin_todo_clear)
    render("ready", healthy, {...zero,mode:"test"})
    expect(host.textContent).not.toContain(es.admin_todo_clear)
    render("ready", healthy, zero, 0, true)
    expect(host.textContent).not.toContain(es.admin_todo_clear)
  })
  it("still exposes known pending items when another source is unavailable", () => {
    render("unknown", healthy, null, 2)
    expect(host.textContent).toContain(es.admin_todo_incomplete)
    const chat = [...host.querySelectorAll("button")].find(b => b.textContent?.includes(es.admin_todo_chat))!
    expect(chat).toBeTruthy()
    act(() => chat.click())
    expect(go).toHaveBeenCalledWith("buzon","chat")
  })
})
