/**
 * Temporary fail-closed suspension of self-service content wipe. The account snapshot
 * is not yet a verified complete restore point: business-dependent access/invitation
 * and history rows can cascade, and concurrent writes can occur between snapshot and
 * deletion. Do not start a copy, claim a backup, or delete anything until the complete
 * backup/restore contract is implemented and verified.
 *
 * Distinct account-closure/privacy-request routes remain unchanged. The UI offers the
 * support/contact path for assisted content deletion without closing the account.
 */
import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"

export async function POST(request: Request) {
  const { data: { user } } = await getSupabaseServerClient().auth.getUser()
  if (!user) return NextResponse.json({ error: "Debes iniciar sesión para continuar." }, { status: 401 })
  const body = await request.json().catch(() => null)
  if (!user.email || typeof body?.confirmEmail !== "string" || body.confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json({ error: "El correo no coincide con tu cuenta." }, { status: 400 })
  }
  return NextResponse.json({
    error: "El borrado automático está temporalmente suspendido hasta verificar que el respaldo se pueda restaurar. Contacta con soporte para solicitar el borrado de tus datos sin cerrar la cuenta.",
    code: "wipe_restore_unverified",
    supportPath: "/contacto",
  }, { status: 503 })
}
