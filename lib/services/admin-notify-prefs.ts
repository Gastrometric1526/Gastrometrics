/**
 * Leer y guardar qué avisos le llegan al dueño (docs/365). Servidor solamente. Nunca lanza al
 * leer: si algo falla, todo queda encendido (mejor un aviso de más que perder uno).
 */

import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { isTopicOn, sanitizePrefs, type AdminTopic, type NotifyChannel, type NotifyPrefs } from "@/lib/admin/notify-topics"

const BUCKET = "admin-push"
const FILE = "prefs.json"
// Cada aviso lee las preferencias; dentro de la misma función se reusan unos segundos.
const CACHE_MS = 15_000
let cache: { at: number; prefs: NotifyPrefs | null } | null = null

export async function readNotifyPrefs(): Promise<NotifyPrefs | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.prefs
  let prefs: NotifyPrefs | null = null
  try {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const { data } = await getSupabaseAdminClient().storage.from(BUCKET).download(FILE)
      if (data) prefs = sanitizePrefs(JSON.parse(await data.text()))
    }
  } catch (error) {
    console.error("[admin-notify-prefs] No se pudieron leer:", error)
  }
  cache = { at: Date.now(), prefs }
  return prefs
}

export async function writeNotifyPrefs(input: unknown): Promise<NotifyPrefs> {
  const prefs = sanitizePrefs(input)
  const admin = getSupabaseAdminClient()
  const { error: bucketError } = await admin.storage.getBucket(BUCKET)
  if (bucketError) {
    const { error } = await admin.storage.createBucket(BUCKET, { public: false })
    if (error && !/already exists/i.test(error.message)) throw error
  }
  const body = new Blob([JSON.stringify(prefs)], { type: "application/json" })
  const { error } = await admin.storage.from(BUCKET).upload(FILE, body, { upsert: true, contentType: "application/json" })
  if (error) throw error
  cache = { at: Date.now(), prefs }
  return prefs
}

/** ¿Este aviso está encendido? Sin tema, siempre. */
export async function notifyAllowed(topic: AdminTopic | undefined, channel: NotifyChannel): Promise<boolean> {
  if (!topic) return true
  return isTopicOn(await readNotifyPrefs(), topic, channel)
}
