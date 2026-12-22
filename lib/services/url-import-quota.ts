/**
 * Cuota mensual de recetas importadas desde un enlace. Solo del servidor.
 * La cuenta pagadora es el dueño si la membresía, el permiso y el negocio están activos.
 * Una caída de base o una migración ausente nunca convierte una cuenta limitada en ilimitada.
 */
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { getSupabaseServerClient } from "@/lib/supabase/server"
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

/** Lee y valida los permisos con la sesión real; servicio admin solo para identificar al dueño y su plan. */
export async function billingAccountFor(userId: string, businessId: string | null | undefined): Promise<BillingAccount | null> {
  const admin = getSupabaseAdminClient()
  let accountId = userId
  if (businessId && businessId !== "main") {
    const { data: business, error } = await admin.from("businesses").select("owner_id").eq("id", businessId).maybeSingle()
    if (error) throw error
    const ownerId = business?.owner_id
    if (!ownerId) return null
    const asUser = getSupabaseServerClient() as unknown as UntypedRpcClient
    const args = { target_business_id: businessId }
    const yes = async (name: string, extra: Record<string, unknown> = {}) => {
      const result = await asUser.rpc(name, { ...args, ...extra })
      if (result.error) throw result.error
      return result.data === true
    }
    if (ownerId === userId) {
      if (await yes("business_is_locked")) return null
    } else {
      // is_business_member incluye asiento vigente, plan de Equipo y negocio no bloqueado.
      if (!(await yes("is_business_member")) || !(await yes("has_feature_access", { feature_key: "recipes" }))) return null
    }
    accountId = ownerId
  }
  const { data: row, error } = await admin.from("account_plans").select("plan_slug, plan_expires_at").eq("account_id", accountId).maybeSingle()
  if (error) throw error
  return { accountId, planSlug: ownerTeamAccess(row).planSlug }
}

export type ReserveState = "ok" | "limit" | "busy" | "done" | "conflict" | "unavailable"
export type ImportClaim = { key: string; accountId: string; requesterId: string; month: string; fingerprint: string; claimId: string }

export async function reserveUrlImport(input: ImportClaim & { limit: number | null }): Promise<{
  state: ReserveState; used: number | null; result?: Record<string, unknown>
}> {
  const { data, error } = await rpc("url_import_reserve_v2", {
    p_key: input.key,
    p_account: input.accountId,
    p_requester: input.requesterId,
    p_month: input.month,
    p_fingerprint: input.fingerprint,
    p_claim: input.claimId,
    p_limit: input.limit,
  })
  if (error || !data || typeof data !== "object") return { state: "unavailable", used: null }
  const r = data as { ok?: boolean; used?: number; reason?: string | null; result?: Record<string, unknown> }
  const used = typeof r.used === "number" ? r.used : null
  if (r.ok) return { state: "ok", used }
  if (r.reason === "done") return { state: "done", used, result: r.result }
  if (r.reason === "limit" || r.reason === "busy" || r.reason === "conflict") return { state: r.reason, used }
  return { state: "unavailable", used }
}

const claimArgs = (claim: ImportClaim) => ({ p_key: claim.key, p_account: claim.accountId, p_claim: claim.claimId })

/** Confirma la lectura y su respuesta de reintento en una sola transacción. */
export async function commitUrlImport(claim: ImportClaim, result: Record<string, unknown>): Promise<number | null> {
  const { data, error } = await rpc("url_import_commit_v2", { ...claimArgs(claim), p_result: result })
  return error || typeof data !== "number" ? null : data
}

export async function releaseUrlImport(claim: ImportClaim): Promise<void> {
  await rpc("url_import_release_v2", claimArgs(claim))
}

/** Usadas del mes (null si la base no está disponible). */
export async function urlImportsUsed(accountId: string, month: string): Promise<number | null> {
  const { data, error } = await rpc("url_import_used", { p_account: accountId, p_month: month })
  return error || typeof data !== "number" ? null : data
}
