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
