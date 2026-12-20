/**
 * Seguimiento de cada cuenta (docs/451). GET: todo lo guardado; POST: guarda una cuenta.
 * Sin la migración 0052 responde `available: false` y el panel lo dice en vez de fallar.
 */
import { NextResponse } from "next/server"
import { getAdminIdentity } from "@/lib/admin-auth"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { selectAll } from "@/lib/admin/select-all"
import { isMissingTable } from "@/lib/supabase/missing-table"
import { parseCrmInput, type CrmEntry, type CrmStage } from "@/lib/admin/crm"

export const dynamic = "force-dynamic"

type Row = { account_id: string; stage: CrmStage; notes: string; next_at: string | null; updated_by: string | null; updated_at: string }
const toEntry = (r: Row): CrmEntry => ({ accountId: r.account_id, stage: r.stage, notes: r.notes, nextAt: r.next_at, updatedBy: r.updated_by, updatedAt: r.updated_at })

export async function GET() {
  if (!(await getAdminIdentity())) return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  const { data, error } = await selectAll<Row>((from, to) => getSupabaseAdminClient().from("admin_crm").select("*").order("account_id").range(from, to))
  if (error) {
    if (isMissingTable(error as never)) return NextResponse.json({ available: false, entries: [] })
    console.error("[api/admin/crm] GET", error)
    return NextResponse.json({ error: "No se pudo cargar el seguimiento." }, { status: 500 })
  }
  return NextResponse.json({ available: true, entries: (data ?? []).map(toEntry) })
}

export async function POST(request: Request) {
  const identity = await getAdminIdentity()
  if (!identity) return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  const input = parseCrmInput(await request.json().catch(() => null))
  if (!input) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 })
  const { data, error } = await getSupabaseAdminClient()
    .from("admin_crm")
    .upsert({
      account_id: input.accountId,
      stage: input.stage,
      notes: input.notes,
      next_at: input.nextAt,
      updated_by: identity.kind === "account" ? identity.email : null,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single()
  if (error) {
    if (isMissingTable(error)) return NextResponse.json({ error: "Falta la migración 0052.", available: false }, { status: 409 })
    console.error("[api/admin/crm] POST", error)
    return NextResponse.json({ error: "No se pudo guardar." }, { status: 500 })
  }
  return NextResponse.json({ entry: toEntry(data as Row) })
}
