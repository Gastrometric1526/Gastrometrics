/**
 * Horas ahorradas de la persona con sesión (docs/372), para Mi Plan → «Tu plan»: su última
 * respuesta a `hours_saved`, el valor medio por semana y lo acumulado desde que creó su cuenta.
 */

import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { HOURS_MIDPOINT, accumulatedHoursSaved, type HoursSavedAnswer } from "@/lib/hours-saved"

export const dynamic = "force-dynamic"

export async function GET() {
  const {
    data: { user },
  } = await getSupabaseServerClient().auth.getUser()
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 })

  const { data } = await getSupabaseAdminClient()
    .from("activity_log")
    .select("metadata, created_at")
    .eq("module", "encuesta")
    .eq("user_id", user.id)
    .eq("metadata->>question", "hours_saved")
    .order("created_at", { ascending: false })
    .limit(1)
  const answer = String((data?.[0]?.metadata as Record<string, unknown> | null)?.answer ?? "") || null
  const since = user.created_at ?? null
  const hours = answer && since ? accumulatedHoursSaved(answer, new Date(since), new Date()) : null
  const perWeek = answer && answer in HOURS_MIDPOINT ? HOURS_MIDPOINT[answer as HoursSavedAnswer] : null
  return NextResponse.json({ answer, perWeek, hours, since })
}
