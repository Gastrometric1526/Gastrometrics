/**
 * /admin → Números → «Reembolsos y cancelaciones» (docs/457). GET: todas las solicitudes, lo más
 * reciente primero, con el total devuelto y acreditado. POST { id, action, amountCents?, note? }:
 * aprobar completa, parcial, crédito o rechazar. La ejecución monetaria está pausada; solo el dueño (o el código de
 * emergencia) la resuelve.
 */
import { NextResponse } from "next/server"
import { getAdminIdentity } from "@/lib/admin-auth"
import { canManageAccess } from "@/lib/admin/members"
import { listAdminMembers } from "@/lib/admin/members-server"
import { namesForEmails } from "@/lib/admin/admin-names"
import { listRefundRequests, resolveRefund, type RefundAction } from "@/lib/services/refunds"
import { refundResolutionEnabled } from "@/lib/services/refund-reconciliation"
import { refundSummary } from "@/lib/admin/refunds"

export const dynamic = "force-dynamic"

export async function GET() {
  const identity = await getAdminIdentity()
  if (!identity) return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 })
  try {
    const [{ ready, rows }, { members }] = await Promise.all([listRefundRequests(), listAdminMembers()])
    return NextResponse.json({ ok: true, ready, rows, summary: refundSummary(rows), canResolve: canManageAccess(identity, members), moneyEnabled: refundResolutionEnabled() })
  } catch (error) {
    console.error("[api/admin/refunds] GET:", error)
    return NextResponse.json({ ok: false, error: "No se pudo cargar." }, { status: 500 })
  }
}

const ACTIONS: RefundAction[] = ["full", "partial", "credit", "reject"]

export async function POST(request: Request) {
  const identity = await getAdminIdentity()
  if (!identity) return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 })
  const { members } = await listAdminMembers()
  if (!canManageAccess(identity, members)) return NextResponse.json({ ok: false, error: "Solo el dueño resuelve devoluciones." }, { status: 403 })
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; action?: unknown; amountCents?: unknown; note?: unknown }
  const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null
  const action = ACTIONS.includes(body.action as RefundAction) ? (body.action as RefundAction) : null
  if (!id || !action) return NextResponse.json({ ok: false, error: "Datos inválidos." }, { status: 400 })
  let by = "código de emergencia"
  if (identity.kind === "account") by = (await namesForEmails([identity.email])).get(identity.email.toLowerCase()) || identity.email
  const result = await resolveRefund(id, action, {
    amountCents: typeof body.amountCents === "number" ? body.amountCents : undefined,
    note: typeof body.note === "string" ? body.note : undefined,
    by,
  })
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error, ...(result.code ? { code: result.code } : {}) }, { status: result.status })
  return NextResponse.json({ ok: true, row: result.row })
}
