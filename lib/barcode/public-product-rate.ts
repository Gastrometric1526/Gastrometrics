import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { hashLimitKey } from "@/lib/durable-rate-limit"
import { checkRateLimit } from "@/lib/rate-limit"

/** Fail closed if the existing shared database quota is unavailable. The
 * conservative allowance is below OFF's documented 15 product requests/min/IP.
 * This is defense-in-depth, not a guarantee of upstream capacity. No user/code
 * is sent to OFF from this limiter; the existing table uses hashed keys. */
const quota = { maxAttempts: 8, windowMs: 60_000, lockoutMs: 60_000 }
export async function reservePublicLookup(userId: string): Promise<boolean> {
  const limits = [
    { key: `off-hint:account:${userId}`, maxAttempts: 5 },
    { key: "off-hint:global", maxAttempts: quota.maxAttempts },
  ]
  try {
    const db = getSupabaseAdminClient() as unknown as { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> }
    for (const limit of limits) {
      if (!checkRateLimit(limit.key, { ...quota, maxAttempts: limit.maxAttempts }).allowed) return false
      const { data, error } = await db.rpc("security_rate_limit", {
        p_key: hashLimitKey(limit.key), p_max: limit.maxAttempts,
        p_window_seconds: 60, p_lock_seconds: 60, p_count: true,
      })
      if (error || data !== 0) return false
    }
    return true
  } catch { return false }
}
