/**
 * Correo personal de fin de mes gratis (pedido del dueño, docs/378): a las cocinas fundadoras y
 * a los invitados de «Regala un mes, gana un mes», cuando faltan entre 5 y 3 días para que
 * termine su mes gratis. Sin plantilla de marca: un correo sencillo, escrito como una persona,
 * firmado por el dueño, en el idioma de cada quien. Puro (cubierto por pruebas); el envío vive
 * en lib/services/founder-checkin.ts.
 */

import { FOUNDER_CHECKIN_COPY } from "./i18n/founder-checkin-copy"
import { normalizeEmailLang } from "./i18n/email-labels"

const DAY_MS = 24 * 60 * 60 * 1000

/** Lo que se ve como remitente; la dirección es la de siempre (`emailFrom()`). */
export const CHECKIN_SENDER_NAME = "José Daniel Romero · GastroMetrics"
export const CHECKIN_EMAIL_TYPE = "founder_checkin"
export const CHECKIN_SITE = "https://www.gastrometrics.org/"

/** Misma dirección que el resto de los correos; solo cambia el nombre que se ve. */
export function checkinFrom(from: string): string {
  const address = from.match(/<([^>]+)>/)?.[1] ?? from.trim()
  return `${CHECKIN_SENDER_NAME} <${address}>`
}

/**
 * Desde 5 días antes. Lo normal es que salga en la primera corrida (entre 5 y 4 días antes);
 * hasta 2 días antes alcanza a quien ya estaba en el rango cuando se publicó (pedido del dueño).
 * Una sola vez por cuenta: lo garantiza engagement_emails_sent.
 */
export function checkinDue(endsAtIso: string, now: number): boolean {
  const left = new Date(endsAtIso).getTime() - now
  return left > 2 * DAY_MS && left <= 5 * DAY_MS
}

export type CheckinKind = "founder" | "invitee"

export function checkinKind(appMetadata: Record<string, unknown>): CheckinKind | null {
  const grant = appMetadata.founder_grant as { seat?: string } | undefined
  // Revocada desde /admin (docs/396): conserva el plan, pero no se le escribe como fundadora.
  if (grant && grant.seat !== "revoked") return "founder"
  const referral = appMetadata.referral as { giftAt?: string } | undefined
  if (referral?.giftAt) return "invitee"
  return null
}

/** Correos que no lo reciben (variable de entorno, nunca en el código: el repositorio es público). */
export function parseExcludeList(raw: string | undefined): Set<string> {
  return new Set(
    (raw || "")
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  )
}

function esc(input: string): string {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

export function renderFounderCheckin(input: {
  lang: string
  firstName: string
  kind: CheckinKind
  inviterName?: string
  /** Ya aseguró el precio de fundadora (docs/454). */
  founderPrice?: boolean
  unsubscribeUrl: string
}): { subject: string; text: string; html: string } {
  const copy = FOUNDER_CHECKIN_COPY[normalizeEmailLang(input.lang)]
  const name = input.firstName.trim()
  const inviter = (input.inviterName || "").trim()
  const greeting = name ? copy.greetingName.replace("{name}", name) : copy.greetingNoName
  const freeMonth =
    input.kind === "founder" ? copy.freeMonthFounder : inviter ? copy.freeMonthInvitee.replace("{inviter}", inviter) : copy.freeMonthInviteeNoName

  const text = [
    greeting,
    ...copy.intro,
    [copy.questionsIntro, ...copy.questions.map((q) => `* ${q}`)].join("\n"),
    freeMonth,
    ...(input.kind === "founder" && input.founderPrice ? [copy.founderPrice] : []),
    ...copy.after,
    [copy.closing, "José Daniel Romero", copy.role, CHECKIN_SITE].join("\n"),
    `--\n${copy.unsubscribe} ${input.unsubscribeUrl}`,
  ].join("\n\n")

  // HTML mínimo, sin colores ni logo: que se vea como un correo escrito a mano.
  const p = (s: string) => `<p style="margin:0 0 14px">${esc(s)}</p>`
  const html = [
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#222;max-width:600px">`,
    p(greeting),
    ...copy.intro.map(p),
    p(copy.questionsIntro),
    `<ul style="margin:0 0 14px;padding-left:22px">${copy.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>`,
    p(freeMonth),
    ...(input.kind === "founder" && input.founderPrice ? [p(copy.founderPrice)] : []),
    ...copy.after.map(p),
    `<p style="margin:0 0 14px">${esc(copy.closing)}<br>José Daniel Romero<br>${esc(copy.role)}<br><a href="${CHECKIN_SITE}">${CHECKIN_SITE}</a></p>`,
    `<p style="margin:24px 0 0;font-size:12px;color:#888">${esc(copy.unsubscribe)} <a href="${esc(input.unsubscribeUrl)}" style="color:#888">${esc(input.unsubscribeUrl)}</a></p>`,
    `</div>`,
  ].join("")

  return { subject: copy.subject, text, html }
}
