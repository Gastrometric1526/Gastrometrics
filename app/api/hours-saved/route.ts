/**
 * Promedio público de horas ahorradas por semana (docs/372), para la portada. Solo el agregado
 * de la última respuesta de cada persona a la pregunta corta `hours_saved`; ningún dato de nadie.
 * `avgPerWeek` es null hasta que respondan PUBLIC_MIN_ANSWERS personas (lib/hours-saved.ts).
 */

import { NextResponse } from "next/server"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { summarizeHoursSaved } from "@/lib/hours-saved"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const { data, error } = await getSupabaseAdminClient()
      .from("activity_log")
      .select("user_id, metadata, created_at")
      .eq("module", "encuesta")
      .eq("metadata->>question", "hours_saved")
      .limit(5000)
    if (error) throw error
    const summary = summarizeHoursSaved(
      (data ?? []).map((r) => ({ userId: r.user_id, answer: String((r.metadata as Record<string, unknown> | null)?.answer ?? ""), at: r.created_at })),
    )
    return NextResponse.json(
      { answers: summary.answers, avgPerWeek: summary.publicAvgPerWeek },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
    )
  } catch {
    // Sin cifra, la portada no muestra nada.
    return NextResponse.json({ answers: 0, avgPerWeek: null })
  }
}
