/**
 * Salud del sistema para /admin → Sistema (docs/195), SOLO LEYENDO:
 *  - configuración: qué variables están puestas (sí/no, nunca su valor) y si Stripe es real o de prueba;
 *  - migraciones recientes: si su tabla existe en la base (docs/377);
 *  - base de datos: responde y en cuánto tiempo;
 *  - webhook de Stripe: dirección y eventos (lib/services/stripe-webhook-health.ts, docs/176);
 *  - tareas programadas: última ejecución de cada una y pasos fallidos (lib/services/cron-runs.ts);
 *  - correos: estado de los últimos enviados según Resend (entregado, rebotado, fallido…) y los
 *    que la app registró en los últimos 7 días.
 * Respuesta guardada 2 minutos por instancia; ?fresh=1 la vuelve a pedir.
 */

import { NextResponse } from "next/server"
import { CRON_JOBS, DAILY_STEP_KEYS, overdueCronJobs } from "@/lib/cron-jobs"
import { emailProblemsNeedAttention } from "@/lib/admin/email-problems"
import { Resend } from "resend"
import { hasAdminSession } from "@/lib/admin-auth"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { checkStripeWebhook, type WebhookHealthResult } from "@/lib/services/stripe-webhook-health"
import { CRON_EVENT_PREFIX, cronStepHistory, latestCronRuns, type CronStepState } from "@/lib/services/cron-runs"
import { selectAll } from "@/lib/admin/select-all"
import { founderDeliveryAudit, type FounderDeliveryAudit } from "@/lib/services/founder-delivery-audit"
import { CONTACT_EMAIL } from "@/lib/site-links"

export const dynamic = "force-dynamic"

const TWO_MINUTES = 2 * 60 * 1000
const HOUR = 60 * 60 * 1000
// Tareas de vercel.json: ambas diarias; «atrasada» si pasaron más de 26 h.
// Tareas y su margen: lib/cron-jobs.ts (docs/391), lo mismo que usa el vigilante.
const JOBS = CRON_JOBS
// Migraciones recientes y una tabla que crea cada una (supabase/migrations/).
const MIGRATION_TABLES = [
  { id: "0042", table: "security_rate_limits" },
  { id: "0043", table: "stripe_events" },
  { id: "0049", table: "url_import_reservations" },
  { id: "0051", table: "products" },
]
const PROBLEM_EVENTS = new Set(["bounced", "failed", "complained", "suppressed", "delivery_delayed"])

let cache: { at: number; data: unknown } | null = null
let webhookCache: { at: number; result: WebhookHealthResult } | null = null

export async function GET(request: Request) {
  if (!(await hasAdminSession())) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  }
  const fresh = new URL(request.url).searchParams.get("fresh") === "1"
  if (!fresh && cache && Date.now() - cache.at < TWO_MINUTES) return NextResponse.json(cache.data)

  const admin = getSupabaseAdminClient()
  const now = Date.now()

  const config = {
    stripeMode: (process.env.STRIPE_SECRET_KEY || "").startsWith("sk_live") ? "live" : process.env.STRIPE_SECRET_KEY ? "test" : "missing",
    items: [
      { key: "STRIPE_SECRET_KEY", set: Boolean(process.env.STRIPE_SECRET_KEY) },
      { key: "STRIPE_WEBHOOK_SECRET", set: Boolean(process.env.STRIPE_WEBHOOK_SECRET) },
      { key: "RESEND_API_KEY", set: Boolean(process.env.RESEND_API_KEY) },
      { key: "FEEDBACK_NOTIFY_TO", set: Boolean(process.env.FEEDBACK_NOTIFY_TO) },
      { key: "FEEDBACK_NOTIFY_FROM", set: Boolean(process.env.FEEDBACK_NOTIFY_FROM) },
      { key: "ADMIN_PASSCODE", set: Boolean(process.env.ADMIN_PASSCODE) },
      { key: "CRON_SECRET", set: Boolean(process.env.CRON_SECRET) },
      { key: "SUPABASE_SERVICE_ROLE_KEY", set: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) },
      { key: "UNSUBSCRIBE_SECRET", set: Boolean(process.env.UNSUBSCRIBE_SECRET) },
      { key: "NEXT_PUBLIC_SITE_URL", set: Boolean(process.env.NEXT_PUBLIC_SITE_URL) },
    ],
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL || null,
  }

  // Base de datos
  let database: { ok: boolean; ms: number | null } = { ok: false, ms: null }
  try {
    const t0 = Date.now()
    const { error } = await admin.from("account_plans").select("account_id", { head: true, count: "exact" }).limit(1)
    database = { ok: !error, ms: Date.now() - t0 }
  } catch {
    database = { ok: false, ms: null }
  }

  // Migraciones que el dueño corre a mano (docs/377): si su tabla existe. Consulta GET normal:
  // con `head: true`, PostgREST contesta 404 sin cuerpo a una tabla que no existe y
  // supabase-js lo toma como «sin filas», así que toda migración salía como corrida.
  const migrations = await Promise.all(
    MIGRATION_TABLES.map(async (m) => {
      try {
        const { error } = await admin.from(m.table as "account_plans").select("*").limit(1)
        // El código del error (nunca datos) dice por qué no se ve: tabla que no existe, permisos…
        return { ...m, ok: !error, code: error ? String(error.code || error.message || "error").slice(0, 80) : null }
      } catch (error) {
        return { ...m, ok: false, code: error instanceof Error ? error.message.slice(0, 80) : "error" }
      }
    }),
  )

  // Webhook de Stripe (como mucho una consulta cada 10 minutos)
  let webhook: (WebhookHealthResult & { checkedAt: string }) | { error: string } = { error: "" }
  try {
    if (!webhookCache || now - webhookCache.at > 10 * 60 * 1000 || fresh) webhookCache = { at: now, result: await checkStripeWebhook() }
    webhook = { ...webhookCache.result, checkedAt: new Date(webhookCache.at).toISOString() }
  } catch (error) {
    console.error("[api/admin/health] webhook:", error)
    webhook = { error: "No se pudo revisar el webhook." }
  }

  // Tareas programadas
  let crons: { job: string; schedule: string; lastRunAt: string | null; ok: boolean | null; failedSteps: string[]; late: boolean }[] = []
  try {
    const { data } = await admin
      .from("product_events")
      .select("event_name, created_at")
      .like("event_name", `${CRON_EVENT_PREFIX}%`)
      .order("created_at", { ascending: false })
      .limit(100)
    const latest = latestCronRuns((data ?? []) as { event_name: string; created_at: string }[], JOBS.map((j) => j.job))
    crons = latest.map((r) => {
      const def = JOBS.find((j) => j.job === r.job)!
      // Sin ningún registro también cuenta como atrasada (docs/391).
      return { ...r, schedule: def.schedule, late: overdueCronJobs([r], now).length > 0 }
    })
  } catch (error) {
    console.error("[api/admin/health] crons:", error)
  }

  // Cada paso de «Correos y procesos diarios»: último día bueno y desde cuándo falla (docs/396).
  let dailySteps: CronStepState[] = []
  try {
    const { data } = await admin
      .from("product_events")
      .select("event_name, created_at")
      .like("event_name", `${CRON_EVENT_PREFIX}activation-emails:%`)
      .order("created_at", { ascending: false })
      .limit(120)
    dailySteps = cronStepHistory((data ?? []) as { event_name: string; created_at: string }[], "activation-emails", DAILY_STEP_KEYS)
  } catch (error) {
    console.error("[api/admin/health] pasos de la tarea diaria:", error)
  }

  // Correos que registró la app (últimos 7 días)
  const since7d = new Date(now - 7 * 24 * HOUR).toISOString()
  const [activationSent, reengagementSent] = await Promise.all([
    selectAll<{ email_type: string; sent_at: string }>((from, to) =>
      admin.from("activation_emails_sent").select("email_type, sent_at").gte("sent_at", since7d).order("id").range(from, to),
    ),
    selectAll<{ email_type: string; sent_at: string }>((from, to) =>
      admin.from("reengagement_emails_sent").select("email_type, sent_at").gte("sent_at", since7d).order("sent_at").range(from, to),
    ),
  ])
  const appEmails = [...(activationSent.data ?? []), ...(reengagementSent.data ?? [])]
  const appEmailsByType = new Map<string, number>()
  for (const r of appEmails) appEmailsByType.set(r.email_type, (appEmailsByType.get(r.email_type) || 0) + 1)

  // Estado de los últimos correos en Resend. Una llave «solo enviar» no puede listar: se avisa.
  let founderProviderSample: { id: string; last_event: string }[] | null = null
  let provider:
    | { available: true; sampled: number; counts: Record<string, number>; last24h: number; problems: { to: string; subject: string; at: string; status: string }[] }
    | { available: false; reason: string } = { available: false, reason: "missing" }
  if (process.env.RESEND_API_KEY) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY)
      const rows: { id: string; to: string[] | string; subject: string; created_at: string; last_event: string }[] = []
      let listError: string | null = null
      let after: string | undefined
      for (let page = 0; page < 3; page++) {
        const res = await resend.emails.list(after ? { limit: 100, after } : { limit: 100 })
        if (res.error || !res.data) {
          listError = String(res.error?.message || "error")
          break
        }
        const pageRows = res.data.data as unknown as typeof rows
        rows.push(...pageRows)
        if (!res.data.has_more || pageRows.length === 0) break
        after = pageRows[pageRows.length - 1].id
      }
      if (listError && rows.length === 0) {
        provider = { available: false, reason: /restricted|permission|not allowed|sending/i.test(listError) ? "restricted_key" : "error" }
      } else {
        founderProviderSample = rows.map(({ id, last_event }) => ({ id, last_event }))
        const counts: Record<string, number> = {}
        for (const r of rows) counts[r.last_event] = (counts[r.last_event] || 0) + 1
        provider = {
          available: true,
          sampled: rows.length,
          counts,
          last24h: rows.filter((r) => now - new Date(r.created_at).getTime() < 24 * HOUR).length,
          problems: rows
            .filter((r) => PROBLEM_EVENTS.has(r.last_event))
            .slice(0, 25)
            .map((r) => ({ to: Array.isArray(r.to) ? r.to.join(", ") : r.to, subject: r.subject, at: r.created_at, status: r.last_event })),
        }
      }
    } catch (error) {
      console.error("[api/admin/health] resend:", error)
      provider = { available: false, reason: "error" }
    }
  }

  const founderDelivery: FounderDeliveryAudit = await founderDeliveryAudit(founderProviderSample).catch(() => ({ available: false, reason: "audit_unavailable", replyTo: CONTACT_EMAIL }))
  const problems: string[] = []
  if (!database.ok) problems.push("database")
  if ("healthy" in webhook && webhook.configured && !webhook.healthy) problems.push("webhook")
  if ("error" in webhook && webhook.error) problems.push("webhook")
  for (const c of crons) if (c.ok === false || c.late) problems.push(`cron:${c.job}`)
  if (provider.available && emailProblemsNeedAttention(provider.problems, now)) problems.push("emails")
  for (const i of config.items) if (!i.set) problems.push(`config:${i.key}`)
  for (const m of migrations) if (!m.ok) problems.push(`migration:${m.id}`)

  const data = {
    checkedAt: new Date(now).toISOString(),
    problems,
    config,
    migrations,
    database,
    webhook,
    crons,
    dailySteps,
    appEmails: { total7d: appEmails.length, byType: [...appEmailsByType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count) },
    provider,
    founderDelivery,
  }
  cache = { at: now, data }
  return NextResponse.json(data)
}
