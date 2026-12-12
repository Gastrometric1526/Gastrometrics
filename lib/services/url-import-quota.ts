/**
 * Conteo de recetas importadas desde un enlace (docs/398, migración 0049). Solo del servidor.
 *
 * - La cuenta que paga: quien importa dentro de un negocio ajeno del que es invitado gasta del
 *   plan del dueño de ese negocio; en lo suyo, del propio.
 * - Si la migración no está corrida o la base falla, la reserva vuelve «unavailable» y la ruta
 *   deja importar sin cuota (nunca se bloquea a nadie por una tabla que falta).
 */
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { ownerTeamAccess } from "@/lib/team-owner-access"

interface UntypedRpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>
}

const rpc = async (fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }> => {
  try {
    const admin = getSupabaseAdminClient() as unknown as UntypedRpcClient
    return await admin.rpc(fn, args)
  } catch (error) {
    return { data: null, error }
  }
}

export type BillingAccount = { accountId: string; planSlug: string }

/** Cuenta que paga y su plan vigente (un plan vencido cuenta como Foodie). */
export async function billingAccountFor(userId: string, businessId: string | null | undefined): Promise<BillingAccount> {
  const admin = getSupabaseAdminClient()
  let accountId = userId
  if (businessId && businessId !== "main") {
    const [{ data: business }, { data: member }] = await Promise.all([
      admin.from("businesses").select("owner_id").eq("id", businessId).maybeSingle(),
      admin.from("business_members").select("user_id").eq("business_id", businessId).eq("user_id", userId).maybeSingle(),
    ])
    const ownerId = (business as { owner_id?: string } | null)?.owner_id
    if (ownerId && ownerId !== userId && member) accountId = ownerId
  }
  const { data: row } = await admin.from("account_plans").select("plan_slug, plan_expires_at").eq("account_id", accountId).maybeSingle()
  return { accountId, planSlug: ownerTeamAccess(row as { plan_slug?: string; plan_expires_at?: string } | null).planSlug }
}

export type ReserveState = "ok" | "limit" | "busy" | "done" | "unavailable"

export async function reserveUrlImport(input: { key: string; accountId: string; month: string; limit: number | null }): Promise<{ state: ReserveState; used: number | null }> {
  const { data, error } = await rpc("url_import_reserve", { p_key: input.key, p_account: input.accountId, p_month: input.month, p_limit: input.limit })
  if (error || !data || typeof data !== "object") return { state: "unavailable", used: null }
  const r = data as { ok?: boolean; used?: number; reason?: string | null }
  const used = typeof r.used === "number" ? r.used : null
  if (r.ok) return { state: "ok", used }
  if (r.reason === "limit" || r.reason === "busy" || r.reason === "done") return { state: r.reason, used }
  return { state: "unavailable", used }
}

/** Confirma la lectura: ahora cuenta. Devuelve las usadas del mes (null si no se pudo). */
export async function commitUrlImport(key: string): Promise<number | null> {
  const { data, error } = await rpc("url_import_commit", { p_key: key })
  return error || typeof data !== "number" ? null : data
}

export async function releaseUrlImport(key: string): Promise<void> {
  await rpc("url_import_release", { p_key: key })
}

/** Usadas del mes (null si la migración no está o falla). */
export async function urlImportsUsed(accountId: string, month: string): Promise<number | null> {
  const { data, error } = await rpc("url_import_used", { p_account: accountId, p_month: month })
  return error || typeof data !== "number" ? null : data
}
