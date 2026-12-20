/**
 * /admin → Chat de soporte (docs/204; tablero, docs/368; historial, docs/369).
 * - Sin parámetros: lo del tablero (todas las abiertas y las resueltas de los últimos 7 días).
 * - `?history=<página>` (desde 0), con `&status=waiting|answered|closed` opcional: el historial
 *   completo de a 50, de la más reciente a la más antigua.
 * - `?history=all`: todas, para el informe (docs/451).
 * - `?id=<conversación>`: una sola, para abrirla desde la ficha de una cuenta (docs/370).
 */
import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { adminConversationById, adminConversationHistory, adminListConversations, supportAvailable } from "@/lib/services/support"

export const dynamic = "force-dynamic"

const STATUSES = new Set(["waiting", "answered", "closed"])

export async function GET(request: Request) {
  if (!(await hasAdminSession())) return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  if (!(await supportAvailable())) return NextResponse.json({ available: false, conversations: [] })
  const params = new URL(request.url).searchParams
  try {
    const id = params.get("id")
    if (id) {
      const conversation = await adminConversationById(id)
      return conversation ? NextResponse.json({ available: true, conversation }) : NextResponse.json({ error: "No existe." }, { status: 404 })
    }
    // Todo el historial, para el informe de /admin (docs/451): antes solo traía el tablero.
    if (params.get("history") === "all") {
      const conversations: Awaited<ReturnType<typeof adminConversationHistory>>["conversations"] = []
      for (let page = 0; ; page++) {
        const part = await adminConversationHistory(page)
        conversations.push(...part.conversations)
        if (!part.hasMore) break
      }
      return NextResponse.json({ available: true, conversations })
    }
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
