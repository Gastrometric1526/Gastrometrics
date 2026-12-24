import { beforeEach, describe, expect, it, vi } from "vitest"
import type { User } from "@supabase/supabase-js"
const mocks = vi.hoisted(() => ({ from: vi.fn(), stripe: vi.fn(), configured: vi.fn(), refund: vi.fn(), credit: vi.fn(), cancel: vi.fn(), invoices: vi.fn(), payments: vi.fn(), notify: vi.fn() }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdminClient: () => ({ from: mocks.from }) }))
vi.mock("@/lib/stripe/client", () => ({ getStripeClient: mocks.stripe, isStripeConfigured: mocks.configured }))
vi.mock("@/lib/services/notify-owner", () => ({ sendOwnerNotification: mocks.notify }))
vi.mock("@/lib/admin/open-account", () => ({ adminAccountUrl: vi.fn(() => "https://example.invalid/admin") }))
import { createRefundRequest, refundStateFor, resolveRefund, listRefundRequests, type RefundRow, type RefundAction } from "./refunds"

const verified: RefundRow = {
  id: "synthetic-request", account_id: "synthetic-account", email: "owner@example.test", plan_slug: "home-cook", billing_interval: "month", kind: "guarantee", reason: "Synthetic",
  invoice_id: "in_synthetic", payment_intent_id: "pi_synthetic", amount_cents: 1500, currency: "usd", paid_at: "2026-12-24T11:00:00Z", first_payment: true, eligible: true, refundable_cents: 1500,
  status: "pending", refunded_cents: 0, credit_cents: 0, stripe_refund_id: null, resolved_by: null, resolved_at: null, note: null, created_at: "2026-12-24T12:00:00Z",
}
const user = { id: verified.account_id, email: verified.email } as User
function setup({ row = verified as RefundRow | null, error = null as null | { code: string; message: string }, saved = { ...verified, status: "rejected" } as RefundRow | null } = {}) {
  const select = vi.fn(), eq = vi.fn(), is = vi.fn(), update = vi.fn(), insert = vi.fn(), limit = vi.fn()
  const query: any = {
    select: (...args: unknown[]) => { select(...args); return query },
    eq: (...args: unknown[]) => { eq(...args); return query },
    is: (...args: unknown[]) => { is(...args); return query },
    order: () => query,
    limit: (...args: unknown[]) => { limit(...args); return query },
    maybeSingle: async () => ({ data: row, error }),
    then: (f: (result: unknown) => unknown) => Promise.resolve({ data: [], error }).then(f),
  }
  const mutation: any = {
    eq: (...args: unknown[]) => { eq(...args); return mutation },
    is: (...args: unknown[]) => { is(...args); return mutation },
    select: (...args: unknown[]) => { select(...args); return mutation },
    maybeSingle: async () => ({ data: saved, error: null }),
    single: async () => ({ data: verified, error: null }),
  }
  query.update = (patch: unknown) => { update(patch); return mutation }
  query.insert = (patch: unknown) => { insert(patch); return mutation }
  const plan = { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { plan_slug: "home-cook", stripe_customer_id: "cus_synthetic" }, error: null }) }) }) }
  mocks.from.mockImplementation(table => table === "account_plans" ? plan : query)
  return { select, eq, is, update, insert, limit }
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.configured.mockReturnValue(true)
  mocks.stripe.mockReturnValue({ refunds: { create: mocks.refund }, customers: { createBalanceTransaction: mocks.credit }, subscriptions: { cancel: mocks.cancel }, invoices: { list: mocks.invoices }, invoicePayments: { list: mocks.payments } })
  mocks.notify.mockResolvedValue(undefined)
})
const noMoney = () => {
  expect(mocks.refund).not.toHaveBeenCalled()
  expect(mocks.credit).not.toHaveBeenCalled()
  expect(mocks.cancel).not.toHaveBeenCalled()
}
describe("refund resolution fail-closed", () => {
  it.each(["full", "partial", "credit"] as RefundAction[])("pauses %s even on a complete verified new request", async action => {
    const spy = setup()
    const result = await resolveRefund(verified.id, action, { by: "owner", amountCents: 100 })
    expect(result).toMatchObject({ ok: false, status: 503, code: "refund_money_resolution_paused" })
    expect(spy.select.mock.calls[0][0]).toContain("note")
    expect(spy.select.mock.calls[0][0]).toContain("first_payment")
    expect(spy.update).not.toHaveBeenCalled()
    expect(mocks.stripe).not.toHaveBeenCalled()
    noMoney()
  })
  it("missing legacy schema fails preflight before moving money or changing records", async () => {
    const spy = setup({ error: { code: "42703", message: "column refund_requests.note does not exist" } })
    expect(await resolveRefund(verified.id, "full", { by: "owner" })).toMatchObject({ ok: false, status: 503 })
    expect(await createRefundRequest(user, "guarantee", "test")).toMatchObject({ ok: false, reason: "not_ready" })
    expect(await listRefundRequests()).toEqual({ ready: false, rows: [] })
    expect((await refundStateFor(user)).ready).toBe(false)
    expect(spy.update).not.toHaveBeenCalled()
    expect(spy.insert).not.toHaveBeenCalled()
    expect(mocks.stripe).not.toHaveBeenCalled()
    noMoney()
  })
  it("legacy unknowns and rows with resolution markers cannot be rejected as verified", async () => {
    for (const row of [{ ...verified, paid_at: null, first_payment: null, eligible: null }, { ...verified, refunded_cents: 200 }, { ...verified, stripe_refund_id: "re_old" }]) {
      const spy = setup({ row })
      expect(await resolveRefund(row.id, "reject", { by: "owner" })).toMatchObject({ ok: false, status: 409, code: "refund_review_unverified" })
      expect(spy.update).not.toHaveBeenCalled()
    }
    noMoney()
  })
  it("verified pending rejection only changes non-monetary review fields with CAS", async () => {
    const spy = setup()
    expect(await resolveRefund(verified.id, "reject", { by: "owner", note: "Reviewed" })).toMatchObject({ ok: true, row: { status: "rejected" } })
    expect(spy.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: "rejected", resolved_by: "owner", note: "Reviewed" }))
    expect(spy.update.mock.calls[0][0]).not.toHaveProperty("refunded_cents")
    expect(spy.eq).toHaveBeenCalledWith("status", "pending")
    expect(spy.eq).toHaveBeenCalledWith("credit_cents", 0)
    expect(spy.is).toHaveBeenCalledWith("stripe_refund_id", null)
    expect(mocks.stripe).not.toHaveBeenCalled()
    noMoney()
  })
  it("concurrent changed row cannot be reported rejected", async () => {
    setup({ saved: null })
    expect(await resolveRefund(verified.id, "reject", { by: "owner" })).toMatchObject({ ok: false, status: 409 })
    noMoney()
  })
  it("new verified request can still be submitted from actual charge metadata without money movement", async () => {
    const spy = setup()
    mocks.invoices.mockResolvedValue({ data: [{ id: "in_synthetic", total: 1500, amount_paid: 1500, currency: "usd", created: Date.parse(verified.paid_at!) / 1000, status_transitions: { paid_at: Date.parse(verified.paid_at!) / 1000 }, lines: { data: [{ price: { recurring: { interval: "month" } } }] } }], has_more: false })
    mocks.payments.mockResolvedValue({ data: [{ payment: { payment_intent: "pi_synthetic" } }] })
    expect(await createRefundRequest(user, "guarantee", "test", Date.parse(verified.created_at))).toMatchObject({ ok: true })
    expect(spy.insert).toHaveBeenCalledWith(expect.objectContaining({ email: user.email, billing_interval: "month", paid_at: verified.paid_at!.replace("Z", ".000Z"), first_payment: true, eligible: true, refundable_cents: 1500 }))
    expect(mocks.notify).toHaveBeenCalled()
    noMoney()
  })
  it("customer state preflight never leaks the private admin note or policy fields", async () => {
    setup({ row: { ...verified, note: "private admin note" } })
    mocks.configured.mockReturnValue(false)
    const state = await refundStateFor(user)
    expect(state.ready).toBe(true)
    expect(state.request).toMatchObject({ id: verified.id, status: "pending" })
    expect(state.request).not.toHaveProperty("note")
    expect(state.request).not.toHaveProperty("email")
    expect(state.request).not.toHaveProperty("first_payment")
    noMoney()
  })
})
