/**
 * Envío del correo personal de fin de mes gratis (docs/378; textos y reglas en
 * lib/founder-checkin.ts). Corre en la tarea diaria (app/api/cron/activation-emails), con tope.
 *
 * Quién lo recibe: plan con fecha de vencimiento y sin suscripción de Stripe, que termina en más
 * de 2 días y hasta 5 (lo normal: 5–4 días antes), de una cocina fundadora o de un invitado de referidos; una sola vez por
 * cuenta (`engagement_emails_sent`, tipo `founder_checkin`). No lo reciben: quien ya programó su
 * pago ni los correos de FOUNDER_CHECKIN_EXCLUDE.
 *
 * Va a todas las cuentas del rango, aunque no hayan marcado «Novedades y recordatorios» (pedido del
 * dueño, docs/378): esa casilla empieza sin marcar al registrarse, así que `false` casi siempre es
 * «nunca la marcó». Es un mensaje único sobre su propio plan, no un recordatorio.
 *
 * Interruptor: mientras FOUNDER_CHECKIN_EXCLUDE no exista en el entorno (puede ser «-» si no hay
 * a quién excluir), el paso no manda nada. Así el dueño revisa la lista antes del primer envío.
 */

import { hasFounderPrice } from "@/lib/services/founder-grant"
import { Resend } from "resend"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { sendWithRetry, EMAIL_BUDGET_ERROR } from "./send-email"
import { CONTACT_EMAIL } from "@/lib/site-links"
import { createHash } from "node:crypto"
import { emailFrom } from "./email-from"
import { buildUnsubscribeUrl } from "@/lib/email-unsubscribe"
import {
  CHECKIN_EMAIL_TYPE,
  checkinDue,
  checkinFrom,
  checkinKind,
  parseExcludeList,
  renderFounderCheckin,
  type CheckinKind,
} from "@/lib/founder-checkin"

const DAY_MS = 24 * 60 * 60 * 1000

export type CheckinSkip = "excluded" | "already_sent" | "scheduled_payment" | "no_email"

export interface CheckinEntry {
  name: string
  email: string
  kind: CheckinKind
  endsAt: string
  language: string
  /** Por qué no sale; sin motivo, sale (o saldría, en la prueba). */
  skip?: CheckinSkip
  /** Resend aceptó el mensaje (no confirma entrega al destinatario). */
  sent?: boolean
  audit?: "reserved" | "accepted" | "needs_review" | "held"
}

export interface CheckinRunResult {
  candidates: number
  sent: number
  entries: CheckinEntry[]
  skipped?: string
  audit?: { enabled: boolean; providerConfigured: boolean; replyTo: string; mode: "dry_run" | "live" }
}

function firstName(fullName: string | null | undefined): string {
  return (fullName || "").trim().split(/\s+/)[0] || ""
}

/** Stable key across SDK retries; hashed to avoid placing account identifiers at the provider. */
export function founderCheckinKey(accountId: string): string {
  return `founder-checkin/${createHash("sha256").update(accountId).digest("hex")}`
}

export async function runFounderCheckins(options: { dryRun?: boolean; now?: number } = {}): Promise<CheckinRunResult> {
  const result: CheckinRunResult = { candidates: 0, sent: 0, entries: [] }
  const enabled = process.env.FOUNDER_CHECKIN_EXCLUDE !== undefined
  result.audit = { enabled, providerConfigured: Boolean(process.env.RESEND_API_KEY), replyTo: CONTACT_EMAIL, mode: options.dryRun ? "dry_run" : "live" }
  if (!options.dryRun) {
    if (!enabled) return { ...result, skipped: "FOUNDER_CHECKIN_EXCLUDE no configurada (apagado)" }
    if (!process.env.RESEND_API_KEY) return { ...result, skipped: "RESEND_API_KEY no configurada" }
  }
  const exclude = parseExcludeList(process.env.FOUNDER_CHECKIN_EXCLUDE)
  const admin = getSupabaseAdminClient()
  const now = options.now ?? Date.now()

  const { data: plans, error } = await admin
    .from("account_plans")
    .select("account_id, plan_slug, plan_expires_at")
    .is("stripe_subscription_id", null)
    .neq("plan_slug", "foodie")
    .gt("plan_expires_at", new Date(now + 2 * DAY_MS).toISOString())
    .lte("plan_expires_at", new Date(now + 5 * DAY_MS).toISOString())
  if (error) throw error
  const due = ((plans || []) as { account_id: string; plan_expires_at: string }[]).filter((p) => checkinDue(p.plan_expires_at, now))
  if (due.length === 0) return result

  const ids = due.map((p) => p.account_id)
  const [{ data: sentRows, error: sentError }, { data: profiles }] = await Promise.all([
    admin.from("engagement_emails_sent").select("account_id").eq("email_type", CHECKIN_EMAIL_TYPE).in("account_id", ids),
    admin.from("profiles").select("id, full_name, preferred_language").in("id", ids),
  ])
  if (sentError) throw sentError
  const alreadySent = new Set(((sentRows || []) as { account_id: string }[]).map((r) => r.account_id))
  const profileBy = new Map(
    ((profiles || []) as { id: string; full_name: string | null; preferred_language: string | null }[]).map((p) => [p.id, p]),
  )

  const resend = !options.dryRun && process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null

  for (const plan of due) {
    try {
      const { data: userData } = await admin.auth.admin.getUserById(plan.account_id)
      const user = userData?.user
      if (!user) continue
      const meta = (user.app_metadata || {}) as Record<string, unknown>
      const kind = checkinKind(meta)
      if (!kind) continue
      result.candidates++
      const profile = profileBy.get(plan.account_id)
      const email = (user.email || "").toLowerCase()
      const entry: CheckinEntry = {
        name: (profile?.full_name || "").trim(),
        email,
        kind,
        endsAt: plan.plan_expires_at,
        language: profile?.preferred_language || "es",
      }
      if (!email) entry.skip = "no_email"
      else if (exclude.has(email)) entry.skip = "excluded"
      else if (alreadySent.has(plan.account_id)) entry.skip = "already_sent"
      // Ya programó su pago (docs/165): la pregunta de si seguirá ya está contestada.
      else if (meta.scheduled_plan) entry.skip = "scheduled_payment"
      result.entries.push(entry)
      if (entry.skip || !resend) continue

      let inviterName = ""
      if (kind === "invitee") {
        const by = (meta.referral as { by?: string } | undefined)?.by
        if (by) {
          const { data: inviter } = await admin.from("profiles").select("full_name").eq("id", by).maybeSingle()
          inviterName = firstName((inviter as { full_name?: string | null } | null)?.full_name)
        }
      }

      // Reserva antes de mandar: el índice único de 0067 impide dos corridas concurrentes.
      // Si falla ambiguamente, conserva la marca (revisión manual); no duplica el envío.
      // Sin la migración la reserva falla, así que no sale nada.
      const { data: claimed, error: claimError } = await admin
        .from("engagement_emails_sent")
        .insert({ account_id: plan.account_id, email_type: CHECKIN_EMAIL_TYPE, ref: plan.plan_expires_at.slice(0, 10), delivery_status: "reserved", delivery_updated_at: new Date().toISOString() } as never)
        .select("id")
        .single()
      if (claimError || !claimed) {
        console.error("[founder-checkin] No se pudo reservar el envío:", claimError)
        continue
      }
      entry.audit = "reserved"
      const claimId = (claimed as { id: number }).id
      const unsubscribeUrl = buildUnsubscribeUrl(plan.account_id)
      // Ya creó sus 5 recetas: se le dice su precio de fundadora (docs/454).
      const founderPrice = kind === "founder" ? await hasFounderPrice(plan.account_id, meta).catch(() => false) : false
      const { subject, text, html } = renderFounderCheckin({
        lang: entry.language,
        firstName: firstName(entry.name),
        kind,
        inviterName,
        founderPrice,
        unsubscribeUrl,
      })
      const { error: sendError, data: provider } = await sendWithRetry(
        resend,
        {
          from: checkinFrom(emailFrom()),
          to: [email],
          replyTo: CONTACT_EMAIL,
          subject,
          text,
          html,
          headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        },
        "correo personal de fin de mes gratis",
        { idempotencyKey: founderCheckinKey(plan.account_id) },
      )
      if (String(sendError?.name) === EMAIL_BUDGET_ERROR) {
        // El límite local garantiza que no hubo una llamada al proveedor.
        const { error } = await admin.from("engagement_emails_sent").delete().eq("id", claimId)
        if (error) console.error("[founder-checkin] No se liberó reserva retenida")
        entry.audit = "held"
        continue
      }
      if (sendError || !provider?.id) {
        entry.audit = "needs_review"
        // Solo código de error, nunca contenido ni datos del destinatario.
        const { error } = await admin.from("engagement_emails_sent").update({
          delivery_status: "needs_review", delivery_error_code: sendError?.name || "missing_provider_id", delivery_updated_at: new Date().toISOString()
        } as never).eq("id", claimId)
        if (error) console.error("[founder-checkin] No se actualizó auditoría; reserva conservada")
        continue
      }
      entry.audit = "accepted"
      entry.sent = true
      result.sent++
      const { error } = await admin.from("engagement_emails_sent").update({
        delivery_status: "accepted", provider_email_id: provider.id, delivery_updated_at: new Date().toISOString()
      } as never).eq("id", claimId)
      // No borres la reserva si Resend ya aceptó pero la BD se cayó.
      if (error) console.error("[founder-checkin] Resend aceptó; no se actualizó auditoría, reserva conservada")
    } catch (err) {
      console.error(`[founder-checkin] Error con la cuenta ${plan.account_id}:`, err)
    }
  }
  return result
}
