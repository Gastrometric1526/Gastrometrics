/**
 * Bienvenida antes del Dashboard (docs/404), medida en /admin → Números → Bienvenida (docs/408):
 * cuántas cuentas la vieron, la terminaron o la saltaron (y en qué paso), qué eligieron en cada
 * paso y cuántas tienen hoy ingredientes o recetas propias. Los eventos los escribe
 * POST /api/account/onboarding, uno por cuenta y tipo.
 */

import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { selectAll } from "@/lib/admin/select-all"
import { exampleNamesFor } from "@/lib/example-seed"
import { summarizeWelcome, WELCOME_EVENT_PREFIX } from "@/lib/welcome-metrics"

// Lee la sesión en cada llamada (docs/386): nunca se arma de antemano en el build.
export const dynamic = "force-dynamic"

const CHUNK = 200

export async function GET() {
  if (!(await hasAdminSession())) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  }
  try {
    const admin = getSupabaseAdminClient()
    const events = await selectAll<{ event_name: string; business_id: string | null }>((from, to) =>
      admin.from("product_events").select("id, event_name, business_id").like("event_name", `${WELCOME_EVENT_PREFIX}%`).order("id").range(from, to),
    )
    if (events.error) throw events.error
    const rows = events.data ?? []
    const ids = [...new Set(rows.map((r) => r.business_id).filter((id): id is string => !!id))]
    const withData = new Set<string>()
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK)
      const [ingredients, recipes] = await Promise.all([
        selectAll<{ owner_id: string }>((from, to) =>
          admin.from("ingredients").select("id, owner_id").in("owner_id", chunk).not("name", "in", exampleNamesFor("ingredients")).order("id").range(from, to),
        ),
        selectAll<{ owner_id: string }>((from, to) =>
          admin.from("recipes").select("id, owner_id").in("owner_id", chunk).not("name", "in", exampleNamesFor("recipes")).order("id").range(from, to),
        ),
      ])
      if (ingredients.error) throw ingredients.error
      if (recipes.error) throw recipes.error
      for (const r of [...(ingredients.data ?? []), ...(recipes.data ?? [])]) withData.add(r.owner_id)
    }
    return NextResponse.json({ summary: summarizeWelcome(rows, withData) })
  } catch (error) {
    console.error("[api/admin/welcome] Error:", error)
    return NextResponse.json({ error: "No se pudo cargar." }, { status: 500 })
  }
}
