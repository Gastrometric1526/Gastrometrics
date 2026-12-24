// SQL integration regression: only users who can already read bookings receive their label.
import { randomUUID } from "node:crypto"
import { test, expect } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"
import { isLocal, localEnv } from "./fixtures"

test.skip(!isLocal(), "Solo contra el Supabase local de Docker.")

test("Production booking preserves authorized label and protects kitchen-only customer data", async () => {
  const env = localEnv()
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, options)
  const owner = createClient(url, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options)
  const kitchen = createClient(url, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options)
  const id = randomUUID()
  const memberId = randomUUID()
  const bookingId = randomUUID()
  const rowId = `${id}::booking::${bookingId}`
  const password = `Test-${randomUUID()}-1`
  const ownerEmail = `booking-owner-${id}@gastrometrics.test`
  const kitchenEmail = `booking-kitchen-${id}@gastrometrics.test`
  let ownerId: string | undefined
  let kitchenId: string | undefined
  try {
    const createdOwner = await admin.auth.admin.createUser({ email: ownerEmail, password, email_confirm: true })
    expect(createdOwner.error).toBeNull()
    ownerId = createdOwner.data.user!.id
    const createdKitchen = await admin.auth.admin.createUser({ email: kitchenEmail, password, email_confirm: true })
    expect(createdKitchen.error).toBeNull()
    kitchenId = createdKitchen.data.user!.id
    expect((await admin.from("account_plans").upsert({ account_id: ownerId, plan_slug: "chef-ejecutivo" })).error).toBeNull()
    expect((await admin.from("businesses").insert({ id, owner_id: ownerId, name: "Booking E2E" })).error).toBeNull()
    expect((await admin.from("business_members").insert({ business_id: id, user_id: kitchenId })).error).toBeNull()
    expect((await admin.from("team_members").insert({
      id: memberId, owner_id: ownerId, email: kitchenEmail, invited_user_id: kitchenId, status: "activo",
      scope: id, allowed_features: ["pos", "parts_v1", "pos.kitchen"],
    })).error).toBeNull()
    expect((await admin.from("pos_data").insert({ id: rowId, business_id: id, owner_id: ownerId, kind: "config",
      data: { number: 42, status: "preparing", kind: "order", customer: { name: "Private booking", phone: "5551234", email: "private@example.test", taxId: "secret" }, items: [{ id: "dish", name: "Cake", quantity: 2, unitPrice: 150 }], payments: [{ amount: 300 }], rev: 1 },
    })).error).toBeNull()
    expect((await owner.auth.signInWithPassword({ email: ownerEmail, password })).error).toBeNull()
    expect((await kitchen.auth.signInWithPassword({ email: kitchenEmail, password })).error).toBeNull()

    const own = await owner.rpc("pos_bookings_for_production", { p_business: id })
    expect(own.error).toBeNull()
    expect(own.data).toMatchObject([{ id: bookingId, number: 42, customer: { name: "Private booking", phone: "", email: "", taxId: "" } }])
    const restricted = await kitchen.rpc("pos_bookings_for_production", { p_business: id })
    expect(restricted.error).toBeNull()
    expect(restricted.data).toMatchObject([{ id: bookingId, number: 42, status: "preparing", customer: { name: "", phone: "", email: "", taxId: "" }, items: [{ name: "Cake", quantity: 2, unitPrice: 0 }], payments: [] }])
    const direct = await kitchen.from("pos_data").select("id,data").eq("id", rowId)
    expect(direct.error).toBeNull()
    expect(direct.data).toEqual([])

    // A user with booking read permission may see the name, but the production view
    // remains free of contact and payment data.
    expect((await admin.from("team_members").update({ allowed_features: ["pos", "parts_v1", "pos.kitchen", "pos.orders"] }).eq("id", memberId)).error).toBeNull()
    const permitted = await kitchen.rpc("pos_bookings_for_production", { p_business: id })
    expect(permitted.error).toBeNull()
    expect(permitted.data).toMatchObject([{ customer: { name: "Private booking", phone: "", email: "", taxId: "" }, payments: [] }])
  } finally {
    await admin.from("team_members").delete().eq("id", memberId)
    await admin.from("businesses").delete().eq("id", id)
    if (kitchenId) await admin.auth.admin.deleteUser(kitchenId)
    if (ownerId) await admin.auth.admin.deleteUser(ownerId)
  }
})

test("unverified content wipe RPC remains disabled for the service role", async () => {
  const env = localEnv()
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const nonce = randomUUID()
  const user = await admin.auth.admin.createUser({ email: `wipe-guard-${nonce}@gastrometrics.test`, password: `Test-${nonce}-1`, email_confirm: true })
  expect(user.error).toBeNull()
  const account = user.data.user!.id
  try {
    expect((await admin.from("businesses").insert({ id: nonce, owner_id: account, name: "Synthetic retained business" })).error).toBeNull()
    const result = await admin.rpc("wipe_account_content", { p_account: account })
    expect(result.error).not.toBeNull()
    const business = await admin.from("businesses").select("id").eq("id", nonce).single()
    expect(business.error).toBeNull()
    expect(business.data?.id).toBe(nonce)
  } finally {
    await admin.from("businesses").delete().eq("id", nonce)
    await admin.auth.admin.deleteUser(account)
  }
})
