/**
 * Prueba de 14 días después del primer resultado (docs/457): GET dice si la cuenta de la sesión
 * puede pedirla y de qué plan; POST la aplica (sin tarjeta, una sola vez).
 */
import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { firstResultTrialFor, grantFirstResultTrial } from "@/lib/services/first-result-trial"

export const dynamic = "force-dynamic"

async function sessionUser() {
  const {
    data: { user },
  } = await getSupabaseServerClient().auth.getUser()
  return user
}

export async function GET() {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ eligible: false })
  try {
    const d = await firstResultTrialFor(user)
    return NextResponse.json(d.eligible ? { eligible: true, planSlug: d.planSlug } : { eligible: false })
  } catch {
    return NextResponse.json({ eligible: false })
  }
}

export async function POST() {
  const user = await sessionUser()
  if (!user) return NextResponse.json({ error: "Debes iniciar sesión para continuar." }, { status: 401 })
  try {
    const d = await grantFirstResultTrial(user)
    if (!d.eligible) return NextResponse.json({ error: "Esta prueba ya no está disponible para tu cuenta." }, { status: 409 })
    return NextResponse.json({ planSlug: d.planSlug, expiresAt: d.expiresAt })
  } catch (error) {
    console.error("[api/plan/trial]", error)
    return NextResponse.json({ error: "No se pudo activar la prueba." }, { status: 500 })
  }
}
