/**
 * /admin → Chat de soporte (docs/204; tablero, docs/368; historial, docs/369).
 * - Sin parámetros: lo del tablero (todas las abiertas y las resueltas de los últimos 7 días).
 * - `?history=<página>` (desde 0), con `&status=waiting|answered|closed` opcional: el historial
 *   completo de a 50, de la más reciente a la más antigua.
 */
import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { adminConversationHistory, adminListConversations, supportAvailable } from "@/lib/services/support"

export const dynamic = "force-dynamic"

const STATUSES = new Set(["waiting", "answered", "closed"])

export async function GET(request: Request) {
  if (!(await hasAdminSession())) return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  if (!(await supportAvailable())) return NextResponse.json({ available: false, conversations: [] })
  const params = new URL(request.url).searchParams
  try {
    if (params.has("history")) {
      const page = Number.parseInt(params.get("history") || "0", 10)
      const status = params.get("status")
      const result = await adminConversationHistory(Number.isFinite(page) ? page : 0, status && STATUSES.has(status) ? (status as "waiting" | "answered" | "closed") : undefined)
      return NextResponse.json({ available: true, ...result })
    }
    return NextResponse.json({ available: true, conversations: await adminListConversations() })
  } catch (e) {
    console.error("[admin/support] GET", e)
    return NextResponse.json({ error: "No se pudo cargar el chat." }, { status: 500 })
  }
}
