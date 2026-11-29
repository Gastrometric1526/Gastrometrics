/**
 * Envía un correo de notificación al dueño del proyecto cuando alguien manda
 * un mensaje desde /contacto (sugerencia, queja o reporte de bug). El mensaje
 * en sí ya queda guardado de forma durable en localStorage/panel admin (ver
 * lib/storage/feedback.ts) sin importar si este correo llega o no — esto es
 * solo una notificación en tiempo real para no tener que revisar /admin
 * manualmente.
 *
 * Usa Resend (resend.com) porque tiene un plan gratuito suficiente para una
 * beta (100 correos/día) y una API de una sola llamada, sin servidor SMTP
 * propio que mantener. Si RESEND_API_KEY no está configurada todavía, esto
 * no lanza — simplemente no envía nada (mismo patrón que lib/stripe/client.ts
 * con isStripeConfigured()).
 */

import { Resend } from "resend"
import { sendAdminPush } from "./admin-push"
import { notifyAllowed } from "./admin-notify-prefs"
import { withEmailTracking } from "@/lib/email-tracking"
import { sendWithRetry } from "./send-email"
import { renderEmailTemplate, escapeHtml, escapeHtmlWithLineBreaks } from "./email-templates"
import { getEmailLabels, normalizeEmailLang, EMAIL_LABELS } from "@/lib/i18n/email-labels"
import { formatDate } from "@/lib/date-format"
import { adminAccountUrl } from "@/lib/admin/open-account"

export function isFeedbackNotifyConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.FEEDBACK_NOTIFY_TO)
}

// Tipo interno de feedback (sugerencia/queja/bug) — clave estable en la base de datos,
// nunca traducida; su etiqueta visible sí sale del diccionario de docs/58.
const FEEDBACK_TYPE_KEYS = {
  sugerencia: "feedback_type_sugerencia",
  queja: "feedback_type_queja",
  bug: "feedback_type_bug",
  experiencia: "feedback_type_experiencia",
} as const

const FEEDBACK_REPLY_TITLE_KEYS = {
  sugerencia: "feedback_reply_title_sugerencia",
  queja: "feedback_reply_title_queja",
  bug: "feedback_reply_title_bug",
  experiencia: "feedback_reply_title_experiencia",
} as const

/**
 * Le avisa a la PERSONA que mandó el mensaje por /contacto que el dueño del
 * proyecto ya respondió — llamado desde app/api/admin/feedback/[id]/route.ts al
 * guardar una respuesta desde /admin. Solo se llama si esa persona dejó su correo
 * (userEmail es opcional en /contacto); si no lo dejó, no hay a quién avisarle y la
 * respuesta queda solo visible en /admin.
 */
export async function sendFeedbackReplyEmail(input: {
  toEmail: string
  toName?: string
  type: string
  ticketId: string
  createdAt: string
  originalMessage: string
  reply: string
  preferredLanguage?: string
  // "chat" = respuesta del chat de soporte (docs/229): textos propios y el botón abre el
  // chat en la app para seguir el caso (no «responde este correo», que no llega al chat).
  source?: "form" | "chat"
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) return
  const chat = input.source === "chat"

  const resend = new Resend(process.env.RESEND_API_KEY)
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
  const language = normalizeEmailLang(input.preferredLanguage)
  const labels = getEmailLabels(language)
  const typeKey = FEEDBACK_TYPE_KEYS[input.type as keyof typeof FEEDBACK_TYPE_KEYS]
  const typeLabel = typeKey ? labels[typeKey] : input.type
  const replyTitleKey = FEEDBACK_REPLY_TITLE_KEYS[input.type as keyof typeof FEEDBACK_REPLY_TITLE_KEYS]

  const html = renderEmailTemplate("02-respuesta-feedback.html", {
    htmlLang: language,
    title: chat ? labels.e02c_title : labels.e02_title,
    preheader: chat ? labels.e02c_preheader : labels.e02_preheader,
    receivedPrefix: labels.e02_received_prefix,
    intro: chat ? labels.e02c_intro : labels.e02_intro,
    originalLabel: chat ? labels.e02c_original_label : labels.e02_original_label,
    cta: chat ? labels.e02c_cta : labels.e02_cta,
    footnote: chat ? labels.e02c_footnote : labels.e02_footnote,
    footerAddress: labels.footer_address,
    footer2: chat ? labels.e02c_footer2 : labels.e02_footer2,
    typeLabel: escapeHtml(chat ? labels.e02c_reply_title : typeLabel),
    ticketId: escapeHtml(input.ticketId),
    receivedAt: escapeHtml(
      formatDate(input.createdAt, { timeZone: "America/Tegucigalpa" }),
    ),
    replyTitle: escapeHtml(chat ? labels.e02c_reply_title : replyTitleKey ? labels[replyTitleKey] : "—"),
    reply: escapeHtmlWithLineBreaks(input.reply),
    originalMessage: escapeHtmlWithLineBreaks(input.originalMessage),
    // Medido como «volvió desde un correo» (docs/210).
    appUrl: withEmailTracking(`${siteUrl}/dashboard${chat ? "?soporte=chat" : ""}`, "support_reply"),
  })

  const { error } = await sendWithRetry(resend, {
    from: process.env.FEEDBACK_NOTIFY_FROM || "GastroMetrics <onboarding@resend.dev>",
    to: [input.toEmail],
    subject: chat ? labels.e02c_subject : labels.e02_subject,
    html,
  })
  // El SDK de Resend no lanza en errores de la API — los devuelve en `error` sin lanzar.
  // Lanzar acá a propósito para que el caller (app/api/admin/feedback/[id]/route.ts) lo
  // capture y reporte emailSent: false, en vez de asumir éxito silenciosamente.
  if (error) throw error
}

export async function sendFeedbackNotification(input: {
  type: string
  message: string
  userName?: string
  userEmail?: string
  page?: string
}): Promise<void> {
  await sendAdminPush({ title: `Mensaje nuevo: ${input.type}`, body: `${input.userName || input.userEmail || "Anónimo"}: ${input.message}`, url: input.userEmail ? adminAccountUrl({ email: input.userEmail }, { tab: "buzon" }) : "/admin?tab=buzon", topic: "messages" })
  if (!(await notifyAllowed("messages", "email"))) return
  if (!isFeedbackNotifyConfigured()) return

  const resend = new Resend(process.env.RESEND_API_KEY)
  // Este correo siempre va al dueño del proyecto (FEEDBACK_NOTIFY_TO, ver
  // isFeedbackNotifyConfigured), nunca a quien mandó el feedback — a propósito siempre
  // en español, sin importar el idioma de quien escribió el mensaje (docs/58 solo
  // traduce lo que ve el usuario final, no las notificaciones internas del dueño).
  const typeKey = FEEDBACK_TYPE_KEYS[input.type as keyof typeof FEEDBACK_TYPE_KEYS]
  const typeLabel = typeKey ? EMAIL_LABELS.es[typeKey] : input.type
  const fromWho = input.userName || input.userEmail ? `${input.userName || "Anónimo"} (${input.userEmail || "sin correo"})` : "Anónimo"

  const { error } = await sendWithRetry(resend, {
    // "from" debe ser un remitente en un dominio verificado en Resend — con la cuenta
    // gratis sin dominio propio verificado, Resend solo permite "onboarding@resend.dev"
    // como remitente (funciona igual para recibir, solo se ve distinto en el "De:").
    // Con gastrometrics.org ya verificado (ver docs/53), FEEDBACK_NOTIFY_FROM usa un
    // remitente propio.
    from: process.env.FEEDBACK_NOTIFY_FROM || "GastroMetrics <onboarding@resend.dev>",
    to: [process.env.FEEDBACK_NOTIFY_TO as string],
    subject: `[GastroMetrics] Nuevo mensaje: ${typeLabel}`,
    html: `
      <p><strong>Tipo:</strong> ${typeLabel}</p>
      <p><strong>De:</strong> ${fromWho}</p>
      ${input.page ? `<p><strong>Página:</strong> ${input.page}</p>` : ""}
      <p><strong>Mensaje:</strong></p>
      <p>${input.message.replace(/\n/g, "<br/>")}</p>
      <hr/>
      <p style="color:#888;font-size:12px">Revisa y responde desde el panel /admin.</p>
    `,
  })
  // El SDK de Resend no lanza en errores de la API — los devuelve en `error` sin lanzar
  // (bug real encontrado probando esta misma función, ver docs/53). Se loguea en vez de
  // lanzar porque esta notificación es best-effort — no debe romper /api/feedback/submit.
  if (error) {
    console.error("[notify-feedback] Resend rechazó la notificación:", error)
  }
}
