/**
 * Respuestas a las preguntas cortas (docs/173), para /admin → Reseñas. Solo con sesión de admin.
 * Vienen de activity_log (módulo «encuesta»): por pregunta, cuántas veces se eligió cada
 * opción, el promedio de las escalas y las respuestas de texto más recientes.
 *
 * Desde docs/213 también cada respuesta suelta (`answers`, las 2000 más recientes; desde docs/453 todas, para agrupar por país, plan y tipo) con el correo
 * de quien respondió, para /admin → Buzón → Encuestas.
 */

import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { summarizeSurveyAnswers, type SurveyAnswerRow } from "@/lib/feedback/survey-summary"
import { summarizeHoursSaved, totalAccumulatedHours } from "@/lib/hours-saved"

export const dynamic = "force-dynamic"

export async function GET() {
  if (!(await hasAdminSession())) return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  const { data, error } = await getSupabaseAdminClient()
    .from("activity_log")
    .select("user_id, user_name, metadata, created_at")
    .eq("module", "encuesta")
    .order("created_at", { ascending: false })
    .limit(2000)
  if (error) return NextResponse.json({ error: "No se pudo leer." }, { status: 500 })
  const rows: SurveyAnswerRow[] = (data ?? []).map((r) => {
    const m = (r.metadata || {}) as Record<string, unknown>
    return {
      userId: r.user_id,
      userName: r.user_name,
      question: String(m.question || ""),
      answer: (m.answer as string | null) ?? null,
      detail: (m.detail as string | null) ?? null,
      at: r.created_at,
    }
  })
  const admin = getSupabaseAdminClient()
  const emailById = new Map<string, string>()
  const createdAtById = new Map<string, string>()
  if (rows.length) {
    for (let page = 1; ; page++) {
      const { data: users, error: usersError } = await admin.auth.admin.listUsers({ page, perPage: 200 })
      if (usersError) break
      for (const u of users.users) {
        if (u.email) emailById.set(u.id, u.email)
        if (u.created_at) createdAtById.set(u.id, u.created_at)
      }
      if (users.users.length < 200) break
    }
  }
  const answers = rows.map((r) => ({ ...r, email: emailById.get(r.userId) ?? null }))
  // Horas ahorradas (docs/372): última respuesta de cada persona a «hours_saved».
  const hoursRows = rows.filter((r) => r.question === "hours_saved").map((r) => ({ userId: r.userId, answer: r.answer ?? "", at: r.at }))
  const hours = summarizeHoursSaved(hoursRows)
  const hoursSaved = { answers: hours.answers, avgPerWeek: hours.avgPerWeek, totalHours: totalAccumulatedHours(hoursRows, createdAtById, new Date()) }
  return NextResponse.json({ summary: summarizeSurveyAnswers(rows), answers, total: rows.length, hoursSaved })
}
