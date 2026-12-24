import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"
import type { RefundRow } from "@/lib/services/refunds"
import { RefundRequestCard } from "./refund-request-card"
import { RefundsPanel } from "./admin/refunds-panel"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const es = translations.es as Record<string, string>
const { adminData, confirm, toast } = vi.hoisted(() => ({ adminData: vi.fn(), confirm: vi.fn(), toast: vi.fn() }))
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key: string) => es[key] ?? key }) }))
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }))
vi.mock("@/components/confirm-dialog", () => ({ useConfirmDialog: () => [confirm, null] }))
vi.mock("@/components/admin/account-link", () => ({ AccountLink: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }))
vi.mock("@/components/admin/ui", () => ({
  AdminCard: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  KpiCard: ({ label }: { label: string }) => <span>{label}</span>,
  KpiGrid: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LoadingBlock: () => <span>loading</span>, StatusPill: ({ label }: { label: string }) => <span>{label}</span>,
  formatMoney: (amount: number) => String(amount), useAdminData: adminData,
}))
const verified: RefundRow = { id: "verified", account_id: "account", email: "owner@example.test", plan_slug: "home-cook", billing_interval: "month", kind: "guarantee", reason: "Synthetic", invoice_id: "in_synthetic", payment_intent_id: "pi_synthetic", amount_cents: 1500, currency: "usd", paid_at: "2026-12-24T11:00:00Z", first_payment: true, eligible: true, refundable_cents: 1500, status: "pending", refunded_cents: 0, credit_cents: 0, stripe_refund_id: null, resolved_by: null, resolved_at: null, note: null, created_at: "2026-12-24T12:00:00Z" }
let node: HTMLDivElement, root: Root
beforeEach(() => { vi.clearAllMocks(); node = document.createElement("div"); document.body.appendChild(node); root = createRoot(node) })
afterEach(() => { act(() => root.unmount()); node.remove(); vi.unstubAllGlobals() })
describe("refund pause UI", () => {
  it("keeps request submission available and shows support/processing notice", async () => {
    const state = { ready: true, guaranteeAvailable: true, hasCharge: true, guaranteeUntil: "2099-12-31", request: null }
    const fetcher = vi.fn(async (_url: string, opts?: RequestInit) => new Response(JSON.stringify(opts?.method === "POST" ? { ok: true } : state), { status: 200 }))
    vi.stubGlobal("fetch", fetcher)
    await act(async () => root.render(<RefundRequestCard />))
    expect(node.textContent).toContain(es.refund_request_processing_paused)
    expect(node.querySelector('a[href="/contacto"]')).not.toBeNull()
    const guarantee = [...node.querySelectorAll('button')].find(button => button.textContent === es.refund_request_guarantee_button)!
    await act(async () => guarantee.click())
    const send = [...node.querySelectorAll('button')].find(button => button.textContent === es.refund_request_send)!
    await act(async () => send.click())
    expect(fetcher).toHaveBeenCalledWith("/api/billing/refund-request", expect.objectContaining({ method: "POST", body: expect.stringContaining("guarantee") }))
  })
  it("shows only verified non-monetary rejection; no refund/credit buttons or guessed legacy eligibility", async () => {
    const legacy = { ...verified, id: "legacy", paid_at: null, first_payment: null, eligible: null }
    adminData.mockReturnValue({ data: { ready: true, canResolve: true, rows: [verified, legacy], summary: { pending: 2, pendingCents: 3000, refundedCents: 0, creditedCents: 0, resolved: 0 } }, loading: false, reload: vi.fn() })
    await act(async () => root.render(<RefundsPanel />))
    expect(node.textContent).toContain(es.admin_refund_money_paused)
    const rows = [...node.querySelectorAll('[data-testid="refund-row"]')]
    expect(rows[0].querySelector("button")?.textContent).toBe(es.admin_refund_reject)
    expect(rows[1].querySelector("button")).toBeNull()
    expect(rows[1].textContent).toContain(es.admin_refund_legacy_review)
    const labels = [...node.querySelectorAll('button')].map(button => button.textContent)
    expect(labels).not.toContain(es.admin_refund_full)
    expect(labels).not.toContain(es.admin_refund_partial)
    expect(labels).not.toContain(es.admin_refund_credit)
  })
})
