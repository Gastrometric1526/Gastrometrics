import { beforeEach, describe, expect, it, vi } from "vitest"

/** Cambio entre planes pagos (docs/76, docs/236, docs/386). Sin red: Stripe y la base simulados. */
const state = vi.hoisted(() => ({
  updateError: null as null | { type?: string; code?: string },
  retrieveError: null as null | { code?: string },
  liveStatus: "active",
  updates: [] as any[],
  sessions: 0,
  appMetadata: {} as Record<string, unknown>,
}))

vi.mock("@/lib/stripe/client", () => ({
  isStripeConfigured: () => true,
  getOrCreateSubscriptionProductId: async () => "prod_1",
  getStripeClient: () => ({
    subscriptions: {
      retrieve: async (id: string) => {
        if (state.retrieveError) throw state.retrieveError
        return { id, status: state.liveStatus, items: { data: [{ id: "si_1" }] } }
      },
      update: async (_id: string, params: any) => {
        state.updates.push(params)
        if (state.updateError && params.items) throw state.updateError
        return { id: "sub_1", pending_update: null }
      },
    },
    checkout: { sessions: { create: async () => (state.sessions++, { url: "https://checkout" }) } },
    invoices: { voidInvoice: async () => ({}) },
  }),
}))
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: "acc", email: "a@b.test", app_metadata: state.appMetadata } } }) } }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({
    from: () => {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: { stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1", plan_expires_at: null } }),
        insert: () => ({ then: () => undefined }),
      }
      return q
    },
  }),
}))
vi.mock("@/lib/stripe/checkout-customer", () => ({ checkoutCustomerParams: async () => ({}) }))

import { POST } from "./route"

const call = () => POST(new Request("http://localhost/api/checkout", { method: "POST", body: JSON.stringify({ planSlug: "chef-ejecutivo" }) }))

beforeEach(() => {
  state.updateError = null
  state.retrieveError = null
  state.liveStatus = "active"
  state.updates = []
  state.sessions = 0
  state.appMetadata = {}
})

describe("cambio entre planes pagos (docs/386)", () => {
  it("un error de Stripe que no es de tarjeta no abre una segunda suscripción", async () => {
    state.updateError = { type: "StripeInvalidRequestError" }
    const res = await call()
    expect(state.sessions).toBe(0)
    expect(res.status).toBe(500)
  })
  it("si la suscripción guardada ya no existe en Stripe, sí abre un pago nuevo", async () => {
    state.retrieveError = { code: "resource_missing" }
    await call()
    expect(state.sessions).toBe(1)
  })
  it("el cobro del cambio va solo con lo que admite pending_if_incomplete; el plan se marca después", async () => {
    const res = await call()
    expect(await res.json()).toEqual({ updatedInPlace: true })
    expect(state.updates[0].payment_behavior).toBe("pending_if_incomplete")
    expect(state.updates[0].metadata).toBeUndefined()
    expect(state.updates[0].cancel_at_period_end).toBeUndefined()
    expect(state.updates[1]).toEqual({ metadata: { planSlug: "chef-ejecutivo", accountId: "acc", billingInterval: "month" }, cancel_at_period_end: false })
  })
})

describe("precio de fundadora (docs/454)", () => {
  it("quien conservó su lugar paga 79.92 por Chef Ejecutivo; nadie más", async () => {
    await call()
    expect(state.updates[0].items[0].price_data.unit_amount).toBe(12000)
    state.updates = []
    state.appMetadata = { founder_grant: { at: "2026-11-01T00:00:00Z", seat: "kept" } }
    await call()
    expect(state.updates[0].items[0].price_data.unit_amount).toBe(7992)
    state.updates = []
    state.appMetadata = { founder_grant: { at: "2026-11-01T00:00:00Z", seat: "released" } }
    await call()
    expect(state.updates[0].items[0].price_data.unit_amount).toBe(12000)
  })
})

describe("precio de fundadora sin poder contar recetas (docs/454)", () => {
  it("una fundadora en su mes, con la base caída, paga el precio de lista y el pago no se cae", async () => {
    state.appMetadata = { founder_grant: { at: "2026-12-10T00:00:00Z" } }
    const res = await call()
    expect(res.status).toBe(200)
    expect(state.updates[0].items[0].price_data.unit_amount).toBe(12000)
  })
})

describe("cobro anual (docs/457)", () => {
  it("el cambio a anual cobra 10 meses con intervalo de un año", async () => {
    await POST(new Request("http://localhost/api/checkout", { method: "POST", body: JSON.stringify({ planSlug: "chef-ejecutivo", interval: "year" }) }))
    const priceData = state.updates[0].items[0].price_data
    expect(priceData.unit_amount).toBe(120000)
    expect(priceData.recurring).toEqual({ interval: "year" })
    expect(state.updates[1].metadata.billingInterval).toBe("year")
  })
})
