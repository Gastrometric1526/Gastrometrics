/**
 * El pulso de GastroMetrics para /admin (docs/451): una sola lectura con cuentas, actividad,
 * activación, salud, canales y conexión entre módulos. Filtros: country, plan, type, channel.
 * El cálculo es puro, en lib/admin/pulse.ts.
 */
import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { loadPulseInput } from "@/lib/admin/pulse-server"
import { computePulse, contactSuggestions, type PulseInput } from "@/lib/admin/pulse"

export const dynamic = "force-dynamic"

// El panel se actualiza cada 30 s y tres pantallas usan esta lectura: se guarda un minuto.
const CACHE_MS = 60_000
let cached: { at: number; input: PulseInput } | null = null

export async function GET(request: Request) {
  if (!(await hasAdminSession())) return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  const q = new URL(request.url).searchParams
  try {
    if (!cached || q.get("fresh") === "1" || Date.now() - cached.at > CACHE_MS) cached = { at: Date.now(), input: await loadPulseInput() }
    const pulse = computePulse(cached.input, {
      country: q.get("country") || undefined,
      plan: q.get("plan") || undefined,
      businessType: q.get("type") || undefined,
      channel: q.get("channel") || undefined,
    })
    return NextResponse.json({ ...pulse, contact: contactSuggestions(pulse.accounts) })
  } catch (error) {
    console.error("[api/admin/pulse]", error)
    return NextResponse.json({ error: "No se pudieron calcular las cifras." }, { status: 500 })
  }
}
