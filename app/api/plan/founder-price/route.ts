/**
 * ¿La cuenta de la sesión paga precio de fundadora? (decisión del dueño, docs/454). Solo para
 * mostrarlo en los planes: el cobro lo decide /api/checkout con la misma función.
 */

import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { hasFounderPrice } from "@/lib/services/founder-grant"

export const dynamic = "force-dynamic"

export async function GET() {
  const {
    data: { user },
  } = await getSupabaseServerClient().auth.getUser()
  if (!user) return NextResponse.json({ eligible: false })
  try {
    return NextResponse.json({ eligible: await hasFounderPrice(user.id, user.app_metadata) })
  } catch {
    return NextResponse.json({ eligible: false })
  }
}
