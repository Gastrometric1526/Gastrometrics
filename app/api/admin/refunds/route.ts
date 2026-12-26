/**
 * /admin → Números → «Reembolsos y cancelaciones» (docs/457). GET: todas las solicitudes, lo más
 * reciente primero, con el total devuelto y acreditado. POST { id, action, amountCents?, note? }:
 * aprobar completa, parcial, crédito o rechazar. Solo una cuenta propietaria activa puede resolver;
 * la ejecución monetaria requiere la puerta de verificación.
 */
import { NextResponse } from "next/server"
import { getAdminIdentity, type AdminIdentity } from "@/lib/admin-auth"
import { getAdminMember } from "@/lib/admin/members-server"
import { listRefundRequests, resolveRefund, type RefundAction } from "@/lib/services/refunds"
import { refundResolutionEnabled } from "@/lib/services/refund-reconciliation"
import { refundSummary } from "@/lib/admin/refunds"

export const dynamic = "force-dynamic"

// A shared emergency code can still open the read-only panel, but cannot resolve a payment.
// Recheck the signed owner's current, active membership rather than trusting a client field.
async function activeOwner(identity: AdminIdentity | null): Promise<string | null> {
  if (identity?.kind !== "account") return null
  const {ready,member}=await getAdminMember(identity.email)
  return ready && member?.role === "owner" && member.status === "active" ? identity.email.toLowerCase() : null
}

export async function GET() {
  const identity = await getAdminIdentity()
  if (!identity) return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 })
  try {
    const [{ ready, rows }, owner] = await Promise.all([listRefundRequests(), activeOwner(identity)])
    return NextResponse.json({ ok: true, ready, rows, summary: refundSummary(rows), canResolve: Boolean(owner), moneyEnabled: refundResolutionEnabled() }, {headers:{"Cache-Control":"private, no-store"}})
  } catch (error) {
    console.error("[api/admin/refunds] GET:", error)
    return NextResponse.json({ ok: false, error: "No se pudo cargar." }, { status: 500 })
  }
}

const ACTIONS: RefundAction[] = ["full", "partial", "credit", "reject"]

export async function POST(request: Request) {
  const identity = await getAdminIdentity()
  if (!identity) return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 })
  const owner = await activeOwner(identity)
  if (!owner) return NextResponse.json({ ok: false, error: "Inicia sesión con una cuenta propietaria activa para resolver devoluciones." }, { status: 403 })
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ok:false,error:"Formato inválido."},{status:415})
  const parsed:unknown=await request.json().catch(()=>null)
  if (!parsed || typeof parsed!=="object" || Array.isArray(parsed)) return NextResponse.json({ok:false,error:"Datos inválidos."},{status:400})
  const body=parsed as { id?: unknown; action?: unknown; amountCents?: unknown; note?: unknown }
  const id = typeof body.id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.id) ? body.id : null
  const action = ACTIONS.includes(body.action as RefundAction) ? (body.action as RefundAction) : null
  if (!id || !action) return NextResponse.json({ ok: false, error: "Datos inválidos." }, { status: 400 })
  if (action !== "reject" && !refundResolutionEnabled()) return NextResponse.json({ok:false,error:"La ejecución monetaria está temporalmente suspendida.",code:"refund_money_resolution_paused"},{status:503})
  const result = await resolveRefund(id, action, {
    amountCents: typeof body.amountCents === "number" ? body.amountCents : undefined,
    note: typeof body.note === "string" ? body.note : undefined,
    by: owner,
  })
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error, ...(result.code ? { code: result.code } : {}) }, { status: result.status })
  return NextResponse.json({ ok: true, row: result.row })
}
