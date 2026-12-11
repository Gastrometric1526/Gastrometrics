/**
 * De qué campaña vino cada cuenta (docs/383). Se lee de los `utm_*` del enlace de la primera
 * visita (o de `gclid`/`fbclid`, sin guardar el identificador), se guarda en el navegador 90
 * días y se copia a la cuenta al registrarse (`user_metadata.acquisition`). Sin etiquetas de
 * Google ni de Meta y sin mandar datos a nadie: solo lo lee /admin → Embudo por campaña.
 * Declarado en la Política de Privacidad, sección 2 (`privacidad_s2_campaign`).
 */

export const ACQUISITION_KEY = "gm_acq"
export const ACQUISITION_TTL_DAYS = 90
const DAY = 86_400_000

export type Acquisition = {
  source: string | null
  medium: string | null
  campaign: string | null
  content: string | null
  term: string | null
  landing: string | null
  at: string
}

/** Solo letras, números, espacio, punto, guion y guion bajo; nada que parezca un correo. */
function clean(v: unknown, max = 60): string | null {
  if (typeof v !== "string" || v.includes("@")) return null
  const out = v.toLowerCase().replace(/[^a-z0-9 ._-]/g, "").trim().slice(0, max)
  return out || null
}

function cleanPath(v: unknown): string | null {
  if (typeof v !== "string" || !v.startsWith("/")) return null
  return v.split(/[?#]/)[0].slice(0, 120) || null
}

export function parseAcquisition(search: string, pathname: string, now = new Date()): Acquisition | null {
  const p = new URLSearchParams(search)
  let source = clean(p.get("utm_source"))
  let medium = clean(p.get("utm_medium"))
  if (!source && p.get("gclid")) [source, medium] = ["google", medium ?? "cpc"]
  if (!source && p.get("fbclid")) [source, medium] = ["meta", medium ?? "paid_social"]
  const campaign = clean(p.get("utm_campaign"))
  if (!source && !campaign) return null
  return { source, medium, campaign, content: clean(p.get("utm_content")), term: clean(p.get("utm_term")), landing: cleanPath(pathname), at: now.toISOString() }
}

/** Lo que llega del navegador al servidor: se limpia campo por campo y sobra todo lo demás. */
export function sanitizeAcquisition(v: unknown): Acquisition | null {
  if (!v || typeof v !== "object") return null
  const o = v as Record<string, unknown>
  const at = typeof o.at === "string" && !Number.isNaN(Date.parse(o.at)) ? new Date(o.at).toISOString() : null
  if (!at) return null
  const a: Acquisition = { source: clean(o.source), medium: clean(o.medium), campaign: clean(o.campaign), content: clean(o.content), term: clean(o.term), landing: cleanPath(o.landing), at }
  return a.source || a.campaign ? a : null
}

/** La primera campaña gana mientras no venza; después, la nueva. */
export function pickStoredAcquisition(stored: Acquisition | null, next: Acquisition, now = new Date()): Acquisition {
  if (stored && now.getTime() - Date.parse(stored.at) <= ACQUISITION_TTL_DAYS * DAY) return stored
  return next
}

/** Solo a una cuenta de menos de un día que todavía no tenga campaña (entrar con Google). */
export function shouldAttachToAccount(account: { createdAt: string | null | undefined; existing: unknown }, now = new Date()): boolean {
  if (account.existing) return false
  const created = account.createdAt ? Date.parse(account.createdAt) : NaN
  return Number.isFinite(created) && now.getTime() - created < DAY
}

/** La campaña guardada solo cuenta 90 días: vencida, no llega al registro (docs/384). */
export function freshAcquisition(a: Acquisition | null, now = new Date()): Acquisition | null {
  if (!a) return null
  return now.getTime() - Date.parse(a.at) <= ACQUISITION_TTL_DAYS * DAY ? a : null
}

/** «fuente / campaña / anuncio»: cada utm_content por separado, para comparar anuncios (docs/384). */
export function campaignLabel(a: { source?: string | null; campaign?: string | null; content?: string | null } | null | undefined): string {
  if (!a || (!a.source && !a.campaign)) return "(sin campaña)"
  return [a.source, a.campaign, a.content].filter(Boolean).join(" / ")
}
