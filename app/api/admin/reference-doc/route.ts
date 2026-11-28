/**
 * Documento de referencia completo (docs/364). Solo el dueño (o el código de emergencia):
 * - GET: los datos de la última versión y un enlace de descarga que vence en 2 minutos.
 * - POST { step: "start" }: un permiso para subir directo a Supabase Storage (el archivo pesa
 *   ~15 MB y Vercel no deja pasar más de 4.5 MB por una ruta).
 * - POST { step: "done", meta }: comprueba que el archivo llegó y guarda sus datos.
 * El espacio es privado: nadie lo ve sin pasar por aquí.
 */

import { NextResponse } from "next/server"
import { getAdminIdentity } from "@/lib/admin-auth"
import { listAdminMembers } from "@/lib/admin/members-server"
import { canManageAccess } from "@/lib/admin/members"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { REFERENCE_BUCKET, REFERENCE_FILE, REFERENCE_MAX_BYTES, REFERENCE_META, downloadName, sanitizeMeta, type ReferenceMeta } from "@/lib/admin/reference-doc"

export const dynamic = "force-dynamic"

async function ownerIdentity() {
  const identity = await getAdminIdentity()
  if (!identity) return { error: NextResponse.json({ error: "unauthorized" }, { status: 401 }) }
  const { members } = await listAdminMembers()
  if (!canManageAccess(identity, members)) return { error: NextResponse.json({ error: "only_owner" }, { status: 403 }) }
  return { email: identity.kind === "account" ? identity.email : null }
}

type Admin = ReturnType<typeof getSupabaseAdminClient>

async function ensureBucket(admin: Admin) {
  const { data } = await admin.storage.getBucket(REFERENCE_BUCKET)
  if (data) return
  const { error } = await admin.storage.createBucket(REFERENCE_BUCKET, { public: false, fileSizeLimit: REFERENCE_MAX_BYTES })
  if (error && !/already exists/i.test(error.message)) throw error
}

async function readMeta(admin: Admin): Promise<ReferenceMeta | null> {
  const { data } = await admin.storage.from(REFERENCE_BUCKET).download(REFERENCE_META)
  if (!data) return null
  try {
    return JSON.parse(await data.text()) as ReferenceMeta
  } catch {
    return null
  }
}

export async function GET() {
  const who = await ownerIdentity()
  if ("error" in who) return who.error
  try {
    const admin = getSupabaseAdminClient()
    await ensureBucket(admin)
    const meta = await readMeta(admin)
    if (!meta) return NextResponse.json({ meta: null, url: null })
    const { data, error } = await admin.storage.from(REFERENCE_BUCKET).createSignedUrl(REFERENCE_FILE, 120, { download: downloadName(meta) })
    if (error) throw error
    return NextResponse.json({ meta, url: data.signedUrl })
  } catch (error) {
    console.error("[api/admin/reference-doc] GET:", error)
    return NextResponse.json({ error: "No se pudo leer el documento." }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const who = await ownerIdentity()
  if ("error" in who) return who.error
  const body = (await request.json().catch(() => null)) as { step?: string; meta?: unknown } | null
  try {
    const admin = getSupabaseAdminClient()
    await ensureBucket(admin)
    if (body?.step === "start") {
      const { data, error } = await admin.storage.from(REFERENCE_BUCKET).createSignedUploadUrl(REFERENCE_FILE, { upsert: true })
      if (error) throw error
      return NextResponse.json({ bucket: REFERENCE_BUCKET, path: data.path, token: data.token })
    }
    if (body?.step === "done") {
      const meta = sanitizeMeta(body.meta, who.email, new Date())
      if (!meta) return NextResponse.json({ error: "invalid_meta" }, { status: 400 })
      // ¿Llegó de verdad el archivo?
      const { data: listed } = await admin.storage.from(REFERENCE_BUCKET).list("referencia")
      if (!listed?.some((f) => `referencia/${f.name}` === REFERENCE_FILE)) return NextResponse.json({ error: "file_missing" }, { status: 400 })
      const { error } = await admin.storage
        .from(REFERENCE_BUCKET)
        .upload(REFERENCE_META, new Blob([JSON.stringify(meta)], { type: "application/json" }), { upsert: true, contentType: "application/json" })
      if (error) throw error
      return NextResponse.json({ meta })
    }
    return NextResponse.json({ error: "invalid_step" }, { status: 400 })
  } catch (error) {
    console.error("[api/admin/reference-doc] POST:", error)
    return NextResponse.json({ error: "No se pudo guardar el documento." }, { status: 500 })
  }
}
