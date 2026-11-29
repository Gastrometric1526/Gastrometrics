/**
 * Qué avisos le llegan al dueño (docs/365).
 * GET: las preferencias (todo encendido si nunca se guardaron) y si quien pregunta puede cambiarlas.
 * PUT { prefs }: las guarda. Solo el dueño (o el código de emergencia): los correos van a él.
 */

import { NextResponse } from "next/server"
import { getAdminIdentity } from "@/lib/admin-auth"
import { listAdminMembers } from "@/lib/admin/members-server"
import { canManageAccess } from "@/lib/admin/members"
import { defaultPrefs } from "@/lib/admin/notify-topics"
import { readNotifyPrefs, writeNotifyPrefs } from "@/lib/services/admin-notify-prefs"

export const dynamic = "force-dynamic"

async function access() {
  const identity = await getAdminIdentity()
  if (!identity) return { status: 401 as const }
  const { members } = await listAdminMembers()
  return { status: 200 as const, canEdit: canManageAccess(identity, members) }
}

export async function GET() {
  const who = await access()
  if (who.status === 401) return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  const prefs = (await readNotifyPrefs()) ?? defaultPrefs()
  return NextResponse.json({ prefs, canEdit: who.canEdit })
}

export async function PUT(request: Request) {
  const who = await access()
  if (who.status === 401) return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  if (!who.canEdit) return NextResponse.json({ error: "only_owner" }, { status: 403 })
  const body = await request.json().catch(() => null)
  try {
    const prefs = await writeNotifyPrefs(body?.prefs)
    return NextResponse.json({ prefs })
  } catch (error) {
    console.error("[api/admin/notify-prefs] No se pudieron guardar:", error)
    return NextResponse.json({ error: "save_failed" }, { status: 500 })
  }
}
