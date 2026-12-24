import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { recoveryEnabled, recoveryRpc } from "@/lib/services/workspace-recovery"

export const maxDuration = 60
const paused = () => NextResponse.json({error:"El borrado automático está temporalmente suspendido.",code:"wipe_restore_unverified",supportPath:"/contacto"},{status:503})
async function session() {
  const {data:{user}} = await getSupabaseServerClient().auth.getUser()
  return user
}

export async function GET() {
  const user = await session()
  if (!user) return NextResponse.json({error:"No autorizado."},{status:401})
  if (!recoveryEnabled()) return NextResponse.json({enabled:false})
  try {
    return NextResponse.json({enabled:true,recovery:await recoveryRpc("workspace_recovery_status",{p_account:user.id})})
  } catch {
    return NextResponse.json({enabled:false})
  }
}

export async function POST(request:Request) {
  const user=await session()
  if (!user) return NextResponse.json({error:"Debes iniciar sesión para continuar."},{status:401})
  const body=await request.json().catch(()=>null)
  if (!user.email || typeof body?.confirmEmail!=="string" || body.confirmEmail.trim().toLowerCase()!==user.email.toLowerCase()) return NextResponse.json({error:"El correo no coincide con tu cuenta."},{status:400})
  if (!recoveryEnabled()) return paused()
  try {
    if (body.action==="restore") {
      if (typeof body.recoveryId!=="string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.recoveryId)) return NextResponse.json({error:"Invalid recovery"},{status:400})
      const restored=await recoveryRpc("workspace_restore_verified",{p_account:user.id,p_recovery:body.recoveryId})
      if (restored!==true) throw new Error("restore_unverified")
      return NextResponse.json({ok:true})
    }
    const id=await recoveryRpc("workspace_wipe_verified",{p_account:user.id})
    if (typeof id!=="string") throw new Error("wipe_unverified")
    return NextResponse.json({ok:true,recoveryId:id})
  } catch {
    return NextResponse.json({error:"No se pudo confirmar la operación. Revisa el estado antes de reintentar.",code:"recovery_unconfirmed"},{status:409})
  }
}
