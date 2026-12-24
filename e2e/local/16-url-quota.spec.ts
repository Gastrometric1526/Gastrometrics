// SQL regression against the disposable local database; no external URLs or production data.
import { randomUUID } from "node:crypto"
import { test, expect } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"
import { isLocal, localEnv } from "./fixtures"

test.skip(!isLocal(), "Solo contra el Supabase local de Docker.")

test("URL reservations bind account, requester, month and URL; only current claim may commit", async () => {
  const env = localEnv()
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const key = randomUUID()
  const otherKey = randomUUID()
  const claim = randomUUID()
  const replacement = randomUUID()
  const owner = env.E2E_OWNER_ID
  const month = "2099-12"
  const args = { p_key: key, p_account: owner, p_requester: owner, p_month: month, p_fingerprint: "a".repeat(64), p_claim: claim, p_limit: 1 }
  const result = { source: "jsonld", recipes: [{ name: "test", text: "cached" }] }
  async function rpc(name: string, params: Record<string, unknown>) {
    const { data, error } = await db.rpc(name, params)
    expect(error).toBeNull()
    return data
  }
  try {
    expect(await rpc("url_import_reserve_v2", args)).toMatchObject({ ok: true, used: 0 })
    expect(await rpc("url_import_reserve_v2", { ...args, p_claim: replacement })).toMatchObject({ reason: "busy" })
    expect(await rpc("url_import_reserve_v2", { ...args, p_fingerprint: "b".repeat(64) })).toMatchObject({ reason: "conflict" })
    expect(await rpc("url_import_reserve_v2", { ...args, p_account: env.E2E_SECOND_ID })).toMatchObject({ reason: "conflict" })
    expect(await rpc("url_import_reserve_v2", { ...args, p_requester: env.E2E_SECOND_ID })).toMatchObject({ reason: "conflict" })
    expect(await rpc("url_import_reserve_v2", { ...args, p_month: "2099-11" })).toMatchObject({ reason: "conflict" })
    expect(await rpc("url_import_reserve_v2", { ...args, p_key: otherKey })).toMatchObject({ reason: "busy" })
    await rpc("url_import_release_v2", { p_key: key, p_account: owner, p_claim: claim })
    expect(await rpc("url_import_reserve_v2", { ...args, p_claim: replacement })).toMatchObject({ ok: true })
    expect(await rpc("url_import_commit_v2", { p_key: key, p_account: owner, p_claim: claim, p_result: result })).toBeNull()
    await rpc("url_import_release_v2", { p_key: key, p_account: owner, p_claim: claim })
    expect(await rpc("url_import_commit_v2", { p_key: key, p_account: owner, p_claim: replacement, p_result: result })).toBe(1)
    expect(await rpc("url_import_reserve_v2", args)).toMatchObject({ reason: "done", used: 1, result })
    expect(await rpc("url_import_reserve_v2", { ...args, p_key: otherKey })).toMatchObject({ reason: "limit", used: 1 })
    expect(await rpc("url_import_used", { p_account: owner, p_month: month })).toBe(1)
  } finally {
    const { error } = await db.from("url_import_reservations").delete().in("id", [key, otherKey])
    expect(error).toBeNull()
  }
})

test("legacy URL RPCs cannot reserve, commit or release v2 claims during rollout or rollback", async () => {
  const env = localEnv()
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, options)
  const unprivileged = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options)
  const key = randomUUID(), oldKey = randomUUID(), claim = randomUUID(), nextClaim = randomUUID()
  const owner = env.E2E_OWNER_ID, month = "2099-10"
  const v2 = { p_key: key, p_account: owner, p_requester: owner, p_month: month, p_fingerprint: "c".repeat(64), p_claim: claim, p_limit: 5 }
  const legacy = { p_key: key, p_account: owner, p_month: month, p_limit: 5 }
  const result = { source: "jsonld", recipes: [{ name: "synthetic", text: "cached" }] }
  async function rpc(name: string, params: Record<string, unknown>) {
    const { data, error } = await db.rpc(name, params)
    expect(error).toBeNull()
    return data
  }
  async function read() {
    const { data, error } = await db.from("url_import_reservations").select("account_id,month,status,claim_token,requester_id,request_fingerprint,cached_result").eq("id", key).single()
    expect(error).toBeNull()
    if (!data) throw new Error("Synthetic reservation not found")
    return data
  }
  try {
    expect(await rpc("url_import_reserve_v2", v2)).toMatchObject({ ok: true })
    const bound = await read()
    // Same owner and a different owner cannot probe or mutate the v2 reservation via v1.
    expect(await rpc("url_import_reserve", legacy)).toEqual({ ok: false, reason: "conflict" })
    expect(await rpc("url_import_reserve", { ...legacy, p_account: env.E2E_SECOND_ID })).toEqual({ ok: false, reason: "conflict" })
    expect(await rpc("url_import_commit", { p_key: key })).toBeNull()
    await rpc("url_import_release", { p_key: key })
    expect(await read()).toEqual(bound)
    // Even a released claim cannot be reassigned to a different account by a v1 instance.
    await rpc("url_import_release_v2", { p_key: key, p_account: owner, p_claim: claim })
    const released = await read()
    expect(released.status).toBe("released")
    expect(await rpc("url_import_reserve", { ...legacy, p_account: env.E2E_SECOND_ID })).toEqual({ ok: false, reason: "conflict" })
    expect(await read()).toEqual(released)
    // Only the new v2 claimant may commit, and the cached result stays protected afterward.
    expect(await rpc("url_import_reserve_v2", { ...v2, p_claim: nextClaim })).toMatchObject({ ok: true })
    expect(await rpc("url_import_commit_v2", { p_key: key, p_account: owner, p_claim: nextClaim, p_result: result })).toBe(1)
    const committed = await read()
    expect(await rpc("url_import_commit", { p_key: key })).toBeNull()
    await rpc("url_import_release", { p_key: key })
    expect(await rpc("url_import_reserve", legacy)).toEqual({ ok: false, reason: "conflict" })
    expect(await read()).toEqual(committed)
    expect(await rpc("url_import_reserve_v2", v2)).toMatchObject({ reason: "done", result })

    // Genuinely legacy (unbound) reservations still work, including same-account retry.
    const old = { ...legacy, p_key: oldKey }
    expect(await rpc("url_import_reserve", old)).toMatchObject({ ok: true })
    expect(await rpc("url_import_reserve", old)).toMatchObject({ ok: true })
    expect(await rpc("url_import_reserve", { ...old, p_account: env.E2E_SECOND_ID })).toEqual({ ok: false, reason: "conflict" })
    await rpc("url_import_release", { p_key: oldKey })
    expect(await rpc("url_import_reserve", old)).toMatchObject({ ok: true })
    expect(await rpc("url_import_commit", { p_key: oldKey })).toBe(2)
    expect(await rpc("url_import_reserve", old)).toMatchObject({ reason: "done" })
    expect(await rpc("url_import_used", { p_account: owner, p_month: month })).toBe(2)
    // Never grant the old mutation RPCs to unprivileged browser clients.
    expect((await unprivileged.rpc("url_import_commit", { p_key: key })).error).not.toBeNull()
    expect((await unprivileged.rpc("url_import_release", { p_key: key })).error).not.toBeNull()
    expect((await unprivileged.rpc("url_import_reserve", legacy)).error).not.toBeNull()
  } finally {
    const { error } = await db.from("url_import_reservations").delete().in("id", [key, oldKey])
    expect(error).toBeNull()
  }
})
