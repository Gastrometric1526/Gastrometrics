import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { supportRecoveryEnabled, recoveryRpc } from "@/lib/services/workspace-recovery"

export const maxDuration = 60
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
const paused = () => json({error:"El borrado automático está temporalmente suspendido.",code:"wipe_restore_unverified",supportPath:"/contacto"},503)
async function session() {
  const {data:{user}} = await getSupabaseServerClient().auth.getUser()
  return user
}

export async function GET() {
  const user = await session()
  if (!user) return json({error:"No autorizado."},401)
  if (!supportRecoveryEnabled()) return json({enabled:false})
  try {
    const status = await recoveryRpc("workspace_settings_recovery_status",{p_account:user.id}) as Record<string,unknown> | null
    if (!status || typeof status.canWipe !== "boolean" || typeof status.pending !== "boolean" ||
      (status.canWipe && status.pending) || (status.expiresAt !== null &&
        (!status.pending || typeof status.expiresAt !== "string" || !Number.isFinite(Date.parse(status.expiresAt))))) return json({enabled:false})
    return json({enabled:true,canWipe:status.canWipe,pending:status.pending,expiresAt:status.expiresAt})
  } catch {
    return json({enabled:false})
  }
}

export async function POST(request:Request) {
  const user=await session()
  if (!user) return json({error:"Debes iniciar sesión para continuar."},401)
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return json({error:"Formato inválido."},415)
  const body=await request.json().catch(()=>null)
  if (body?.action !== "wipe") return json({error:"La restauración solo se gestiona por soporte.",code:"support_restore_only",supportPath:"/contacto"},400)
  if (!user.email || typeof body.confirmEmail!=="string" || body.confirmEmail.length>254 ||
      body.confirmEmail.trim().toLowerCase()!==user.email.toLowerCase()) return json({error:"El correo no coincide con tu cuenta."},400)
  if (!supportRecoveryEnabled()) return paused()
  try {
    const id=await recoveryRpc("workspace_wipe_from_settings_verified",{p_account:user.id,p_confirm_email:user.email})
    if (typeof id!=="string") throw new Error("wipe_unverified")
    return json({ok:true})
  } catch {
    return json({error:"No se pudo confirmar la operación. Revisa el estado antes de reintentar.",code:"recovery_unconfirmed"},409)
  }
}
