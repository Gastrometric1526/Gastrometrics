/**
 * Lecturas y escrituras de un invitado sin «Ver costos» (docs/381). La lógica vive en
 * lib/services/team-data.ts; aquí solo se arma quién llama (con su propia sesión, por las
 * funciones de la base) y la base sin políticas (service role) para leer y guardar.
 */

import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { handleTeamData, type TeamDataRequest, type TeamRow } from "@/lib/services/team-data"
// lib/menus.ts no: arrastra la caché del navegador (hooks de React) al servidor.
import { menuForCost } from "@/lib/menu-cost"
import { isMissingTable } from "@/lib/supabase/missing-table"
import { selectAllById, selectByIds } from "@/lib/supabase/select-all-by-id"

export const dynamic = "force-dynamic"

type AnyClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>; from: (t: string) => any }

export async function POST(request: Request) {
  const userClient = getSupabaseServerClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return NextResponse.json({ error: "Debes iniciar sesión." }, { status: 401 })

  let body: TeamDataRequest
  try {
    body = (await request.json()) as TeamDataRequest
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 })
  }

  const asUser = userClient as unknown as AnyClient
  const rpcTrue = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await asUser.rpc(fn, args)
    if (error) throw error
    return data === true
  }
  const db = getSupabaseAdminClient() as unknown as AnyClient
  const check = <T,>(res: { data: T; error: unknown }): T => {
    if (res.error) throw res.error
    return res.data
  }

  try {
    const result = await handleTeamData(
      body,
      user.id,
      {
        isMember: (b) => rpcTrue("is_business_member", { target_business_id: b }),
        seesCosts: (b) => rpcTrue("member_sees_costs", { target_business_id: b }),
        hasFeature: (b, f) => rpcTrue("has_feature_access", { target_business_id: b, feature_key: f }),
      },
      {
        select: async (table, b) => {
          try {
            return await selectAllById<TeamRow>(() => db.from(table).select("*").eq(table === "businesses" ? "id" : "business_id", b))
          } catch (error) {
            // Productos (docs/438): sin la migración 0051 todavía no hay tabla, y no hay productos.
            if (table === "products" && isMissingTable(error)) return []
            throw error
          }
        },
        byIds: async (table, ids) => selectByIds<TeamRow>(ids, (chunk) => db.from(table).select("*").in("id", chunk)),
        upsert: async (table, rows) => {
          check(await db.from(table).upsert(rows))
        },
        insert: async (table, row) => {
          const { error } = await db.from(table).insert(row)
          if ((error as { code?: string } | null)?.code === "23505") return false
          if (error) throw error
          return true
        },
        updateIfRev: async (table, id, data, expectedRev) => {
          let q = db.from(table).update({ data }).eq("id", id)
          q = expectedRev == null ? q.is("data->>posRev", null) : q.eq("data->>posRev", String(expectedRev))
          const rows = check(await q.select("id")) as unknown[] | null
          return !!rows?.length
        },
        remove: async (table, ids) => {
          check(await db.from(table).delete().in("id", ids))
        },
      },
      async (b) => {
        const rows = await selectAllById<TeamRow>(() => db.from("menus").select("*").eq("business_id", b))
        return rows.map((r) => menuForCost({ ...r.data, id: r.id, name: r.name as string }))
      },
    )
    return NextResponse.json(result.body, { status: result.status })
  } catch (error) {
    console.error("[api/team/data] Error:", error)
    return NextResponse.json({ error: "server_error" }, { status: 500 })
  }
}
