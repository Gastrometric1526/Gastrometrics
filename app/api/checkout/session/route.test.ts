import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Volver de Stripe Checkout (docs/375): el enlace de «pago exitoso» solo aplica el plan si la
 * suscripción de ese pago sigue viva en Stripe y no hay otra suscripción en la cuenta. Sin
 * red: Stripe y la base están simulados.
 */
const state = vi.hoisted(() => ({
  session: null as any,
  liveStatus: "active",
  row: null as null | { stripe_subscription_id: string | null },
  upserts: [] as any[],
}))

vi.mock("@/lib/stripe/client", () => ({
  isStripeConfigured: () => true,
  getStripeClient: () => ({
    checkout: { sessions: { retrieve: async () => state.session } },
    subscriptions: { retrieve: async (id: string) => ({ id, status: state.liveStatus }) },
  }),
}))
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: "acc" } } }) } }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({
    from: () => {
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: state.row, error: null }),
        upsert: async (value: any) => {
          state.upserts.push(value)
          return { error: null }
        },
      }
      return query
    },
  }),
}))
vi.mock("@/lib/services/scheduled-renewal", () => ({ saveScheduledRenewal: vi.fn(), cancelScheduledRenewal: vi.fn() }))

import { GET } from "./route"

const open = () => GET(new Request("http://localhost/api/checkout/session?session_id=cs_1"))

beforeEach(() => {
  state.session = {
    status: "complete",
    payment_status: "paid",
    customer: "cus_1",
    subscription: "sub_paid",
    metadata: { accountId: "acc", planSlug: "sous-chef" },
  }
  state.liveStatus = "active"
  state.row = { stripe_subscription_id: "sub_paid" }
  state.upserts = []
})

describe("volver de Stripe Checkout", () => {
  it("con la suscripción viva aplica el plan pagado", async () => {
    const res = await open()
    expect((await res.json()).planSlug).toBe("sous-chef")
    expect(state.upserts.map((u) => u.plan_slug)).toEqual(["sous-chef"])
  })

  it("un enlace viejo de una suscripción ya cancelada no devuelve el plan", async () => {
    state.liveStatus = "canceled"
    state.row = { stripe_subscription_id: null }
    const res = await open()
    expect((await res.json()).planSlug).toBeNull()
    expect(state.upserts).toEqual([])
  })

  it("un enlace viejo no pisa otra suscripción que la cuenta tiene ahora", async () => {
    state.row = { stripe_subscription_id: "sub_otra" }
    const res = await open()
    expect((await res.json()).planSlug).toBeNull()
    expect(state.upserts).toEqual([])
  })
})
