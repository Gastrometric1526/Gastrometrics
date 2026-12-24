/**
 * Devolución desde Mi Plan (docs/457). GET: si la garantía de 14 días está disponible y el estado
 * de la última solicitud. POST { kind, reason }: crea la solicitud del último cobro de la cuenta de
 * la sesión (nunca de otra). El dueño la aprueba a mano en /admin.
 */
import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { createRefundRequest, refundStateFor } from "@/lib/services/refunds"
import { refundResolutionEnabled } from "@/lib/services/refund-reconciliation"
import { parseRefundKind } from "@/lib/refund-policy"

export const dynamic = "force-dynamic"

async function sessionUser() {
  const {
    data: { user },
  } = await getSupabaseServerClient().auth.getUser()
  return user
}

export async function GET() {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: "Debes iniciar sesión para continuar." }, { status: 401 })
  try {
    return NextResponse.json({...(await refundStateFor(user)),moneyEnabled:refundResolutionEnabled()})
  } catch (error) {
    console.error("[api/billing/refund-request] GET:", error)
    return NextResponse.json({ guaranteeAvailable: false, guaranteeUntil: null, hasCharge: false, request: null, ready: false })
  }
}

export async function POST(request: Request) {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: "Debes iniciar sesión para continuar." }, { status: 401 })
  const body = (await request.json().catch(() => ({}))) as { kind?: unknown; reason?: unknown }
  const kind = parseRefundKind(body.kind)
  if (!kind) return NextResponse.json({ error: "Motivo inválido." }, { status: 400 })
  const reason = typeof body.reason === "string" ? body.reason.trim() : ""
  try {
    const result = await createRefundRequest(user, kind, reason)
    if (!result.ok) return NextResponse.json({ error: result.reason }, { status: result.reason === "error" ? 500 : 409 })
    return NextResponse.json({ ok: true, eligible: result.row.eligible, status: result.row.status })
  } catch (error) {
    console.error("[api/billing/refund-request] POST:", error)
    return NextResponse.json({ error: "error" }, { status: 500 })
  }
}
