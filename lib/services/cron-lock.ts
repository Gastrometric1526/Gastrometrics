/**
 * Candado de una tarea programada (docs/391): dos corridas al mismo tiempo (la programada y una a
 * mano, o un reintento de Vercel) no procesan a las mismas personas. Sin migración: usa la tabla
 * `security_rate_limits` (0042) con la llave `cron-lock:<tarea>` y `locked_until` como vencimiento.
 * Si una corrida muere sin soltarlo, vence solo. Si la base falla, la corrida sigue: cada correo
 * ya se reserva uno por uno antes de mandarse.
 */
import { getSupabaseAdminClient } from "@/lib/supabase/admin"

export interface LockClient {
  /** Crea el candado; "exists" si ya hay una fila con esa llave. */
  insertLock(key: string, untilIso: string): Promise<"ok" | "exists">
  /** Toma el candado solo si ya venció (cambio condicional, atómico en la base). */
  takeExpiredLock(key: string, untilIso: string, nowIso: string): Promise<boolean>
  releaseLock(key: string, nowIso: string): Promise<void>
  /** Release only the lease held by this caller; optional for legacy test clients. */
  releaseOwnedLock?(key:string,untilIso:string,nowIso:string):Promise<void>
}

const keyOf = (job: string) => `cron-lock:${job}`

export async function claimCronLock(db: LockClient, job: string, ttlMs: number, now: number = Date.now()): Promise<boolean> {
  const until = new Date(now + ttlMs).toISOString()
  try {
    if ((await db.insertLock(keyOf(job), until)) === "ok") return true
    return await db.takeExpiredLock(keyOf(job), until, new Date(now).toISOString())
  } catch (error) {
    console.error(`[cron-lock] No se pudo tomar el candado de ${job}; la corrida sigue:`, error)
    return true
  }
}

export async function releaseCronLock(db: LockClient, job: string, now: number = Date.now()): Promise<void> {
  try {
    await db.releaseLock(keyOf(job), new Date(now).toISOString())
  } catch (error) {
    console.error(`[cron-lock] No se pudo soltar el candado de ${job} (vence solo):`, error)
  }
}

type Untyped = {
  from(table: string): {
    insert(row: Record<string, unknown>): Promise<{ error: { code?: string } | null }>
    update(row: Record<string, unknown>): {
      eq(col: string, v: string): { eq(col:string,v:string):Promise<{error:unknown}>; lt(col: string, v: string): { select(cols: string): Promise<{ data: unknown[] | null; error: unknown }> } } & Promise<{ error: unknown }>
    }
  }
}

/** La tabla real. */
export function supabaseLockClient(): LockClient {
  const admin = getSupabaseAdminClient() as unknown as Untyped
  const table = () => admin.from("security_rate_limits")
  return {
    async insertLock(key, untilIso) {
      const { error } = await table().insert({ key, count: 0, window_start: new Date().toISOString(), locked_until: untilIso })
      if (!error) return "ok"
      if (error.code === "23505") return "exists"
      throw error
    },
    async takeExpiredLock(key, untilIso, nowIso) {
      const { data, error } = await table().update({ locked_until: untilIso, window_start: nowIso }).eq("key", key).lt("locked_until", nowIso).select("key")
      if (error) throw error
      return (data?.length ?? 0) > 0
    },
    async releaseOwnedLock(key, untilIso, nowIso) {
      const {error}=await table().update({locked_until:nowIso}).eq("key",key).eq("locked_until",untilIso)
      if(error)throw error
    },
    async releaseLock(key, nowIso) {
      const { error } = await table().update({ locked_until: nowIso }).eq("key", key)
      if (error) throw error
    },
  }
}
