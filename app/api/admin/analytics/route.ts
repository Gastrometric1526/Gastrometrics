/**
 * Analíticas propias de tráfico para /admin (ver docs/67) — mismo patrón que el resto
 * de rutas admin (hasAdminSession + getSupabaseAdminClient, bypassa RLS).
 *
 * Trae los page_views de los últimos 30 días (tope razonable a esta escala, mismo
 * criterio ya aceptado en docs/63 para las otras rutas admin) y agrega en memoria —
 * el total histórico se pide aparte con count/head para no tener que traer todas las
 * filas de siempre solo para contarlas.
 */

import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { selectAll } from "@/lib/admin/select-all"
import { isInternalProductEvent } from "@/lib/services/cron-runs"

// Lee la sesión en cada llamada (docs/386): nunca se arma de antemano en el build.
export const dynamic = "force-dynamic"

export async function GET() {
  if (!(await hasAdminSession())) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  }

  try {
    const admin = getSupabaseAdminClient()
    const now = Date.now()
    const since30d = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString()
    const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString()

    const [{ count: totalAllTime }, last30dRows, eventRows, profileRows] = await Promise.all([
      admin.from("page_views").select("id", { count: "exact", head: true }),
      selectAll<{ path: string; created_at: string; language: string | null }>((from, to) =>
        admin.from("page_views").select("path, created_at, language").gte("created_at", since30d).order("id").range(from, to),
      ),
      // Eventos de embudo (ver supabase/migrations/0029_product_events.sql) — no falla
      // toda la ruta si la tabla todavía no existe (migración sin correr): se pide
      // aparte y se ignora el error acá, no en el Promise.all de arriba.
      selectAll<{ event_name: string }>((from, to) =>
        admin.from("product_events").select("event_name").gte("created_at", since30d).order("id").range(from, to),
      ),
      // Perfil de negocios — pedido explícito del dueño del proyecto: ver en /admin
      // qué contestó la gente en el cuestionario del registro (paso 3 de
      // app/signup/page.tsx: tipo/tamaño de negocio, experiencia) y de dónde son
      // (nationality). Todas las cuentas reales tienen esto (obligatorio en el
      // registro desde el principio), así que se trae completo, no solo 30 días —
      // es la composición actual de la base, no una tendencia reciente.
      selectAll<{ business_type: string | null; business_size: string | null; industry_experience: string | null; nationality: string | null }>((from, to) =>
        admin.from("profiles").select("business_type, business_size, industry_experience, nationality").order("id").range(from, to),
      ),
    ])

    const rows = last30dRows.data ?? []
    const total30d = rows.length
    const total7d = rows.filter((r) => r.created_at >= since7d).length

    const pathCounts = new Map<string, number>()
    const languageCounts = new Map<string, number>()
    const dayCounts = new Map<string, number>()
    for (const row of rows) {
      pathCounts.set(row.path, (pathCounts.get(row.path) || 0) + 1)
      const lang = row.language || "?"
      languageCounts.set(lang, (languageCounts.get(lang) || 0) + 1)
      const day = row.created_at.slice(0, 10)
      dayCounts.set(day, (dayCounts.get(day) || 0) + 1)
    }

    const topPaths = [...pathCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([path, count]) => ({ path, count }))

    const languageBreakdown = [...languageCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([language, count]) => ({ language, count }))

    const viewsByDay = [...dayCounts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([day, count]) => ({ day, count }))

    // eventRows.error !== null cuando la migración 0029 todavía no se corrió en el SQL
    // Editor (tabla inexistente) — se degrada a "sin eventos" en vez de romper toda la
    // respuesta, mismo criterio que el resto de esta ruta.
    const eventCounts = new Map<string, number>()
    for (const row of eventRows.data ?? []) {
      // Sin los eventos internos (tareas programadas, reseñas publicadas, archivo del buzón).
      if (isInternalProductEvent(row.event_name)) continue
      eventCounts.set(row.event_name, (eventCounts.get(row.event_name) || 0) + 1)
    }
    const productEvents = [...eventCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([event, count]) => ({ event, count }))

    function countBy(rows: { value: string | null }[]): { value: string; count: number }[] {
      const counts = new Map<string, number>()
      for (const row of rows) {
        const key = row.value?.trim() || "—"
        counts.set(key, (counts.get(key) || 0) + 1)
      }
      return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }))
    }

    const profiles = profileRows.data ?? []
    const businessProfile = {
      types: countBy(profiles.map((p) => ({ value: p.business_type }))),
      sizes: countBy(profiles.map((p) => ({ value: p.business_size }))),
      experience: countBy(profiles.map((p) => ({ value: p.industry_experience }))),
      countries: countBy(profiles.map((p) => ({ value: p.nationality }))),
    }

    return NextResponse.json({
      totalAllTime: totalAllTime || 0,
      total30d,
      total7d,
      topPaths,
      languageBreakdown,
      viewsByDay,
      productEvents,
      businessProfile,
    })
  } catch (error) {
    console.error("[api/admin/analytics] Error calculando analíticas:", error)
    return NextResponse.json({ error: "No se pudieron calcular las analíticas." }, { status: 500 })
  }
}
