/**
 * /admin → Sistema → Salud: «Reintentar los pasos que fallaron» (docs/391). Vuelve a correr solo
 * esos pasos de «Correos y procesos diarios», con el mismo candado y las mismas reservas de cada
 * correo, así que nadie recibe un correo dos veces. Solo con sesión de /admin.
 */
import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { DAILY_STEP_KEYS, parseRetrySteps } from "@/lib/cron-jobs"

export const maxDuration = 300

export async function POST(request: Request) {
  if (!(await hasAdminSession())) return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 })
  const body = (await request.json().catch(() => ({}))) as { steps?: unknown }
  const raw = Array.isArray(body.steps) ? body.steps.filter((s): s is string => typeof s === "string").join(",") : ""
  const steps = parseRetrySteps(raw, DAILY_STEP_KEYS)
  if (!steps) return NextResponse.json({ ok: false, error: "Sin pasos para reintentar." }, { status: 400 })
  const secret = process.env.CRON_SECRET
  if (!secret) return NextResponse.json({ ok: false, error: "Falta CRON_SECRET." }, { status: 500 })

  const url = `${new URL(request.url).origin}/api/cron/activation-emails?${new URLSearchParams({ steps: steps.join(",") })}`
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${secret}` }, cache: "no-store" })
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; stillFailing?: string[]; skipped?: string }
    return NextResponse.json({ ok: res.ok && data.ok === true, stillFailing: data.stillFailing ?? null, skipped: data.skipped ?? null }, { status: res.status === 409 ? 409 : 200 })
  } catch (error) {
    console.error("[api/admin/cron-retry] No se pudo correr la tarea:", error)
    return NextResponse.json({ ok: false, error: "No se pudo correr la tarea." }, { status: 502 })
  }
}
