import { beforeEach, describe, expect, it, vi } from "vitest"

/** Avisos de Stripe fuera de orden (docs/242). Sin red: Stripe y la base están simulados. */
const state = vi.hoisted(() => ({
  row: { account_id: "acc", plan_slug: "sous-chef", stripe_subscription_id: "sub_new" as string | null },
  event: null as any,
  liveStatus: "active",
  livePlan: null as string | null,
  upserts: [] as any[],
  upsertError: null as null | { message: string },
  readErrorFor: null as string | null,
  planMissing: false,
  eventIds: new Set<string>(),
  eventId: null as string | null,
}))

vi.mock("@/lib/stripe/client", () => ({
  getStripeClient: () => ({
    webhooks: { constructEvent: () => state.event },
    subscriptions: {
      retrieve: async (id: string) => ({ id, status: state.liveStatus, cancel_at_period_end: false, items: { data: [] }, metadata: state.livePlan ? { planSlug: state.livePlan } : {} }),
    },
  }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({
    from: () => {
      let column = ""
      const query: any = {
        select: (c: string) => { column = c; return query },
        eq: () => query,
        maybeSingle: async () => state.readErrorFor === column
          ? { data: null, error: { code: "08006", message: "base temporalmente caída" } }
          : { data: state.planMissing ? null : state.row, error: null },
        insert: async (row: { id: string }) => {
          if (state.eventIds.has(row.id)) return { error: { code: "23505" } }
          state.eventIds.add(row.id)
          return { error: null }
        },
        delete: () => ({ eq: async (_c: string, id: string) => (state.eventIds.delete(id), { error: null }) }),
        upsert: async (value: any) => {
          state.upserts.push(value)
          return { error: state.upsertError }
        },
      }
      return query
    },
  }),
}))
vi.mock("@/lib/services/notify-billing", () => ({
  sendPlanChangedEmail: vi.fn(),
  sendSubscriptionCancelledEmail: vi.fn(),
  sendOwnerBillingNotification: vi.fn(),
}))
vi.mock("@/lib/services/payment-notice", () => ({ confirmPayment: vi.fn() }))
vi.mock("@/lib/services/plan-change-notice", () => ({ recordPlanChangeNotice: vi.fn(), logPlanHistory: vi.fn() }))
vi.mock("@/lib/services/scheduled-renewal", () => ({
  cancelScheduledRenewal: vi.fn(),
  getScheduledRenewal: vi.fn(async () => null),
  saveScheduledRenewal: vi.fn(),
  verifyScheduledRenewal: vi.fn(),
}))

import { POST } from "./route"

const send = (type: string, object: unknown) => {
  state.event = { id: state.eventId ?? `evt_${Math.random()}`, type, data: { object } }
  return POST(new Request("http://localhost/api/webhooks/stripe", { method: "POST", headers: { "stripe-signature": "x" }, body: "{}" }))
}

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = "test"
  state.row = { account_id: "acc", plan_slug: "sous-chef", stripe_subscription_id: "sub_new" }
  state.liveStatus = "active"
  state.livePlan = null
  state.upserts = []
  state.upsertError = null
  state.readErrorFor = null
  state.planMissing = false
  state.eventIds = new Set()
  state.eventId = null
})

describe("aviso repetido (docs/377, D)", () => {
  it("el mismo aviso entregado dos veces se procesa una sola vez", async () => {
    state.eventId = "evt_same"
    await send("customer.subscription.deleted", { id: "sub_new", customer: "cus", metadata: {} })
    const second = await send("customer.subscription.deleted", { id: "sub_new", customer: "cus", metadata: {} })
    expect(state.upserts).toHaveLength(1)
    expect(await second.json()).toMatchObject({ received: true, duplicate: true })
  })

  it("si el proceso falla, el reintento de Stripe sí se procesa", async () => {
    state.eventId = "evt_retry"
    state.upsertError = { message: "caído" }
    const first = await send("customer.subscription.deleted", { id: "sub_new", customer: "cus", metadata: {} })
    expect(first.status).toBe(500)
    state.upsertError = null
    const retry = await send("customer.subscription.deleted", { id: "sub_new", customer: "cus", metadata: {} })
    expect(retry.status).toBe(200)
    expect(state.upserts.at(-1)).toMatchObject({ plan_slug: "foodie" })
  })
})

describe("avisos de Stripe fuera de orden", () => {
  it("cancelar otra suscripción no deja la cuenta en Foodie", async () => {
    await send("customer.subscription.deleted", { id: "sub_old", customer: "cus", metadata: {} })
    expect(state.upserts).toEqual([])
  })

  it("cancelar la suscripción de la cuenta sí termina el plan", async () => {
    await send("customer.subscription.deleted", { id: "sub_new", customer: "cus", metadata: {} })
    expect(state.upserts[0]).toMatchObject({ plan_slug: "foodie", stripe_subscription_id: null })
  })

  it("un aviso «activa» que llega después de cancelar no devuelve el plan", async () => {
    state.row = { account_id: "acc", plan_slug: "foodie", stripe_subscription_id: null }
    state.liveStatus = "canceled"
    await send("customer.subscription.updated", { id: "sub_old", customer: "cus", status: "active", metadata: { planSlug: "sous-chef", accountId: "acc" } })
    expect(state.upserts).toEqual([])
  })

  it("con la suscripción de la cuenta manda el estado de ahora, no el del aviso", async () => {
    state.liveStatus = "canceled"
    await send("customer.subscription.updated", { id: "sub_new", customer: "cus", status: "active", metadata: { planSlug: "sous-chef", accountId: "acc" } })
    expect(state.upserts[0]).toMatchObject({ plan_slug: "foodie" })
  })

  it("un pago que llega tarde no revive una suscripción terminada", async () => {
    state.liveStatus = "canceled"
    await send("checkout.session.completed", {
      id: "cs",
      payment_status: "paid",
      subscription: "sub_old",
      customer: "cus",
      metadata: { planSlug: "sous-chef", accountId: "acc" },
    })
    expect(state.upserts).toEqual([])
  })
})

// docs/375: si la base falla al guardar el plan, Stripe tiene que volver a intentar.
describe("si falla guardar el plan", () => {
  it("responde con error para que Stripe reintente el aviso", async () => {
    state.upsertError = { message: "base pausada" }
    const res = await send("checkout.session.completed", {
      id: "cs",
      payment_status: "paid",
      subscription: "sub_new",
      customer: "cus",
      metadata: { planSlug: "chef-ejecutivo", accountId: "acc" },
    })
    expect(res.status).toBe(500)
  })

  it("con la base bien, responde 200", async () => {
    const res = await send("checkout.session.completed", {
      id: "cs",
      payment_status: "paid",
      subscription: "sub_new",
      customer: "cus",
      metadata: { planSlug: "chef-ejecutivo", accountId: "acc" },
    })
    expect(res.status).toBe(200)
  })
})

describe("plan del aviso viejo (docs/386)", () => {
  it("un aviso atrasado con el plan anterior no devuelve la cuenta a ese plan: manda el plan de ahora en Stripe", async () => {
    state.livePlan = "chef-ejecutivo"
    await send("customer.subscription.updated", { id: "sub_new", customer: "cus", status: "active", metadata: { planSlug: "home-cook", accountId: "acc" } })
    expect(state.upserts.at(-1)?.plan_slug).toBe("chef-ejecutivo")
  })
})

describe("fallo leyendo el plan o identificando la cuenta", () => {
  it.each(["account_id", "stripe_subscription_id", "plan_slug"])("si falla la lectura de %s, no confirma la baja y el mismo evento se reintenta", async (column) => {
    state.eventId = "evt_read_retry"
    state.readErrorFor = column
    const event = { id: "sub_new", customer: "cus", metadata: {} }
    expect((await send("customer.subscription.deleted", event)).status).toBe(500)
    expect(state.upserts).toHaveLength(0)
    expect(state.eventIds.has("evt_read_retry")).toBe(false)
    state.readErrorFor = null
    const retry = await send("customer.subscription.deleted", event)
    expect(retry.status).toBe(200)
    expect(state.upserts).toHaveLength(1)
    expect(state.upserts[0]).toMatchObject({ plan_slug: "foodie", stripe_subscription_id: null })
  })

  it("una cuenta no encontrada de verdad no se confunde con error de consulta", async () => {
    state.planMissing = true
    expect((await send("customer.subscription.deleted", { id: "sub_new", customer: "cus", metadata: {} })).status).toBe(200)
    expect(state.upserts).toHaveLength(0)
  })

  it("un fallo leyendo el estado de cancelación de una actualización también se reintenta", async () => {
    state.eventId = "evt_update_retry"
    state.readErrorFor = "cancel_at_period_end"
    const event = { id: "sub_new", customer: "cus", status: "active", metadata: { planSlug: "sous-chef", accountId: "acc" } }
    expect((await send("customer.subscription.updated", event)).status).toBe(500)
    expect(state.upserts).toHaveLength(0)
    state.readErrorFor = null
    expect((await send("customer.subscription.updated", event)).status).toBe(200)
    expect(state.upserts).toHaveLength(1)
  })
})
