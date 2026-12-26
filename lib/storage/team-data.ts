/**
 * Invitado sin «Ver costos» (docs/381): lee y guarda por /api/team/data en vez de ir directo a
 * la base. El servidor le entrega los datos sin costos y, al guardar, conserva los costos que
 * había y pone el de cada venta nueva.
 *
 * `usesTeamRoute(negocio)` pregunta una vez por negocio a la base (`member_sees_costs`). Para el
 * dueño, para quien ve costos y para el espacio principal es false: todo sigue igual. Si la
 * función todavía no existe (código subido antes de correr la migración 0044), también false.
 */

import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { onStorageReset } from "./supabase-cache"
import type { CostlessTable } from "@/lib/team-costs"

export interface TeamRouteRow {
  id: string
  business_id: string | null
  owner_id?: string
  data: Record<string, unknown>
  [column: string]: unknown
}

const decisions = new Map<string, Promise<boolean>>()
onStorageReset(() => decisions.clear())

/** A read must not accept an empty direct-RLS result after a failed route lookup.
 * Writes retain the old fallback, but no failed decision is cached. */
export function usesTeamRoute(businessId?: string | null, strictRead = false): Promise<boolean> {
  if (!businessId || businessId === "main") return Promise.resolve(false)
  let decision = decisions.get(businessId)
  if (!decision) {
    decision = (async () => {
      const supabase = getSupabaseBrowserClient() as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
      }
      const { data, error } = await supabase.rpc("member_sees_costs", { target_business_id: businessId })
      if (error) {
        // Pre-0044 compatibility only; a transient auth/network/RPC failure is
        // not evidence that the caller can read costs directly.
        const code = (error as { code?: string }).code
        if (code === "42883" || code === "PGRST202") return false
        throw error
      }
      if (typeof data !== "boolean") throw new Error("team-route-unconfirmed")
      return data === false
    })()
    const pending = decision
    decisions.set(businessId, pending)
    void pending.catch(() => {
      if (decisions.get(businessId) === pending) decisions.delete(businessId)
    })
  }
  return strictRead ? decision : decision.catch(() => false)
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/team/data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const json = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(json.error || `team-data ${res.status}`)
  return json
}

export async function teamRead(table: CostlessTable, businessId: string): Promise<TeamRouteRow[]> {
  return (await call<{ rows: TeamRouteRow[] }>({ op: "read", table, businessId })).rows ?? []
}

export async function teamUpsert(table: CostlessTable, businessId: string, rows: TeamRouteRow[]): Promise<void> {
  await call({ op: "upsert", table, businessId, rows })
}

export async function teamDelete(table: CostlessTable, businessId: string, ids: string[]): Promise<void> {
  await call({ op: "delete", table, businessId, ids })
}

/** Registro nuevo de ventas: false si ya existe uno con ese id. */
export async function teamInsertSale(businessId: string, row: TeamRouteRow): Promise<boolean> {
  return (await call<{ ok?: boolean }>({ op: "insert", table: "sales_imports", businessId, row })).ok === true
}

/** Cambia un registro de ventas solo si nadie lo guardó en el medio (docs/275). */
export async function teamUpdateSaleIfRev(businessId: string, row: TeamRouteRow, expectedRev: number | null): Promise<boolean> {
  return (await call<{ applied?: boolean }>({ op: "update_if_rev", table: "sales_imports", businessId, row, expectedRev })).applied === true
}
