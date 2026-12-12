/**
 * /admin → Personas → Fundadoras (docs/396). GET: la lista con el estado de cada una. POST
 * { accountId }: revoca a una fundadora (deja de contar entre las 100 y conserva su plan hasta
 * el fin de sus 30 días) y, al momento, le da el lugar a la siguiente cuenta en la fila.
 */
import { NextResponse } from "next/server"
import { getAdminIdentity } from "@/lib/admin-auth"
import { FOUNDER_PROGRAM } from "@/lib/founder-program"
import { listFounders, revokeFounder, runPendingFounderGrants } from "@/lib/services/founder-grant"
import { namesForEmails } from "@/lib/admin/admin-names"

export const dynamic = "force-dynamic"
export const maxDuration = 300

export async function GET() {
  if (!(await getAdminIdentity())) return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 })
  try {
    const founders = await listFounders()
    return NextResponse.json({ ok: true, founders, max: FOUNDER_PROGRAM.maxAccounts, minRecipes: FOUNDER_PROGRAM.minRecipesToKeepSeat })
  } catch (error) {
    console.error("[api/admin/founders] No se pudo armar la lista:", error)
    return NextResponse.json({ ok: false, error: "No se pudo cargar la lista." }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const identity = await getAdminIdentity()
  if (!identity) return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 })
  const body = (await request.json().catch(() => ({}))) as { accountId?: unknown }
  const accountId = typeof body.accountId === "string" ? body.accountId : ""
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) return NextResponse.json({ ok: false, error: "Cuenta inválida." }, { status: 400 })
  let by = "código de emergencia"
  if (identity.kind === "account") by = (await namesForEmails([identity.email])).get(identity.email.toLowerCase()) || identity.email
  const result = await revokeFounder(accountId, by)
  if (!result.ok) return NextResponse.json(result, { status: result.reason === "not_revocable" ? 409 : result.reason === "not_found" ? 404 : 500 })
  // El lugar pasa al momento a la siguiente cuenta (sin esperar la tarea diaria). Si falla, la
  // tarea diaria lo hace mañana: la revocación ya quedó guardada.
  let granted = 0
  try {
    granted = (await runPendingFounderGrants()).granted
  } catch (error) {
    console.error("[api/admin/founders] No se pudo dar el lugar a la siguiente cuenta:", error)
  }
  return NextResponse.json({ ok: true, granted })
}
