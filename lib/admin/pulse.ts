/**
 * El pulso de GastroMetrics (pedido del dueño, docs/451): las definiciones ÚNICAS de cuenta,
 * actividad y activación, y con ellas las cifras de «Hoy», la salud de cada cuenta, los canales
 * y la conexión entre módulos. Puro, probado en pulse.test.ts; los datos los junta
 * `lib/admin/pulse-server.ts` de una sola vez, para que todas las cifras salgan de lo mismo.
 *
 * - Cuenta: correo confirmado (docs/201). Las pendientes se cuentan aparte.
 * - Externa: no es del equipo de GastroMetrics ni de prueba.
 * - Visita: abrió una pantalla. Interacción: usó algo sin cambiar datos (PDF, foto, manual).
 *   Trabajo: creó, cambió, importó, recibió o borró datos de su cocina. «Activa» = trabajó.
 * - Activada: tiene una receta propia con costo mayor que 0.
 */

import { getPlanBySlug, type FeatureKey } from "@/lib/plans"
import { hondurasDay } from "@/lib/admin/account-insights"

const DAY = 86_400_000

export type ActivityLevel = "visit" | "interaction" | "work"

/** Filas que escribe el sistema, no la persona. */
const SYSTEM_MODULES = new Set(["plan", "encuesta"])
const SYSTEM_ACTIONS = new Set(["price_raised", "margin_up", "nudge_shown"])
const VISIT_ACTIONS = new Set(["entered", "read", "nudge_opened"])
const INTERACTION_ACTIONS = new Set(["exported", "downloaded"])

/** Qué tanto dice una fila del registro de actividad; null = no la hizo la persona. */
export function activityLevel(module: string, action: string): ActivityLevel | null {
  if (SYSTEM_MODULES.has(module) || SYSTEM_ACTIONS.has(action)) return null
  if (VISIT_ACTIONS.has(action)) return "visit"
  if (INTERACTION_ACTIONS.has(action) || module === "ocr" || module === "manual" || module === "pdf") return "interaction"
  return "work"
}

export interface PulseEvent {
  userId: string
  module: string
  action: string
  at: string
}

/** Módulos de la cadena, en el orden en que la información pasa de uno al otro. */
export const CHAIN = ["ingredients", "recipes", "menus", "mep", "orders", "inventory", "sales", "reports"] as const
export type ChainStep = (typeof CHAIN)[number]

/** Función del plan que abre cada módulo; sin función = está en todos los planes. */
export const CHAIN_FEATURE: Partial<Record<ChainStep, FeatureKey>> = {
  menus: "menus",
  mep: "menus",
  orders: "purchase_orders_manual",
  inventory: "inventory",
  sales: "manual_sales",
  reports: "stats_panorama",
}

export interface PulseAccount {
  id: string
  email: string
  name: string | null
  createdAt: string
  /** Equipo de GastroMetrics o cuenta de prueba: fuera de las cifras. */
  internal: boolean
  country: string | null
  businessType: string | null
  plan: string
  planExpiresAt: string | null
  paying: boolean
  channel: Channel
  ingredients: number
  recipes: number
  firstIngredientAt: string | null
  firstCostAt: string | null
  /** Última nota que dio a la app, de 0 a 10. */
  rating: number | null
  /** Módulos donde tiene datos guardados. */
  has: ChainStep[]
}

// ─── canales ────────────────────────────────────────────────────────────────

export const CHANNELS = ["chatgpt", "gemini", "perplexity", "claude", "copilot", "google_ads", "google", "meta_ads", "instagram", "facebook", "reddit", "youtube", "email", "referral", "other", "unknown"] as const
export type Channel = (typeof CHANNELS)[number]
export const AI_CHANNELS: Channel[] = ["chatgpt", "gemini", "perplexity", "claude", "copilot"]

/** Agrupa la fuente guardada al registrarse. «unknown» = entró directo o antes de medirlo. */
export function channelOf(a: { source?: string | null; medium?: string | null; campaign?: string | null } | null | undefined, referred = false): Channel {
  if (referred) return "referral"
  const s = (a?.source ?? "").toLowerCase()
  if (!s) return a?.campaign ? "other" : "unknown"
  const paid = /cpc|ppc|paid|ads?$/.test((a?.medium ?? "").toLowerCase())
  if (/chatgpt|openai/.test(s)) return "chatgpt"
  if (/gemini|bard/.test(s)) return "gemini"
  if (/perplexity/.test(s)) return "perplexity"
  if (/claude|anthropic/.test(s)) return "claude"
  if (/copilot/.test(s)) return "copilot"
  if (/instagram|^ig$/.test(s)) return paid ? "meta_ads" : "instagram"
  if (/facebook|^fb$|^meta$/.test(s)) return paid ? "meta_ads" : "facebook"
  if (/google/.test(s)) return paid ? "google_ads" : "google"
  if (/reddit/.test(s)) return "reddit"
  if (/youtube|youtu\.be/.test(s)) return "youtube"
  if (/mail|newsletter|gastrometrics/.test(s)) return "email"
  return "other"
}

// ─── salud de cada cuenta ───────────────────────────────────────────────────

export const HEALTH = ["recurring", "operating", "activated", "onboarding", "explorer", "at_risk", "inactive"] as const
export type Health = (typeof HEALTH)[number]

export interface AccountPulse {
  id: string
  email: string
  name: string | null
  createdAt: string
  country: string | null
  businessType: string | null
  plan: string
  planExpiresAt: string | null
  paying: boolean
  channel: Channel
  ingredients: number
  recipes: number
  health: Health
  /** Recurrente y con nota de 8 o más: candidata a testimonio. */
  ambassador: boolean
  /** Días distintos con trabajo en los últimos 30. */
  workDays30: number
  lastWorkAt: string | null
  lastSeenAt: string | null
  firstCostAt: string | null
}

interface Usage {
  workDays: Set<string>
  workDays30: Set<string>
  workWeeks30: Set<number>
  lastWork: number
  lastSeen: number
}

/**
 * Las reglas, en orden. «En riesgo» pide haber trabajado al menos 3 días: quien nunca empezó no
 * está en riesgo, está sin empezar.
 */
export function healthOf(a: Pick<PulseAccount, "createdAt" | "firstCostAt" | "firstIngredientAt">, u: Usage, now: number): Health {
  const since = (ms: number) => (ms ? (now - ms) / DAY : Infinity)
  const worked = since(u.lastWork)
  if (u.workDays.size >= 3 && worked > 14 && worked <= 60) return "at_risk"
  if (worked <= 14 && u.workDays30.size >= 4 && u.workWeeks30.size >= 2) return "recurring"
  if (worked <= 14 && a.firstCostAt && u.workDays30.size >= 2) return "operating"
  const seen = Math.min(since(u.lastSeen), since(Date.parse(a.createdAt)))
  if (seen > 30) return "inactive"
  if (a.firstCostAt) return "activated"
  if (a.firstIngredientAt || u.workDays.size > 0) return "onboarding"
  return "explorer"
}

// ─── resumen ────────────────────────────────────────────────────────────────

export interface Metric {
  value: number
  /** El mismo dato en el período anterior; null si no se puede saber. */
  previous: number | null
  /** Cuentas detrás de la cifra. */
  ids: string[]
}

export interface PulseFilters {
  country?: string
  plan?: string
  businessType?: string
  channel?: string
}

export interface PulseInput {
  accounts: PulseAccount[]
  /** Cuentas registradas que no confirmaron su correo (sin las internas). */
  unconfirmed: number
  events: PulseEvent[]
  now?: number
}

export interface ChannelRow {
  channel: Channel
  signed: number
  activated: number
  recurring: number
  paying: number
  /** Horas (mediana) del registro a la primera receta con costo. */
  medianHours: number | null
}

export interface ChainRow {
  step: ChainStep
  /** Cuentas cuyo plan incluye el módulo. */
  withAccess: number
  /** De ellas, cuántas tienen algo guardado ahí. */
  using: number
  /** De quienes usan el paso anterior y tienen acceso a este, cuántas lo usan. */
  fromPrevious: { of: number; moved: number } | null
}

export interface Pulse {
  registered: number
  unconfirmed: number
  confirmed: number
  internal: number
  /** Cuentas externas que pasan los filtros. */
  external: number
  newAccounts: Metric
  worked: Metric
  workedSeveralDays: Metric
  activatedNew: Metric
  paying: Metric
  promoEnding: Metric
  levels: { visit: number; interaction: number; work: number }
  weekly: { weekStart: string; signups: number; worked: number }[]
  health: { state: Health; ids: string[] }[]
  channels: ChannelRow[]
  chain: ChainRow[]
  accounts: AccountPulse[]
  options: { countries: string[]; plans: string[]; businessTypes: string[]; channels: Channel[] }
}

function medianOf(values: number[]): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Lunes (AAAA-MM-DD) de la semana de un día. */
function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10)
}

const uniq = <T extends string>(values: (T | null | undefined)[]): T[] => [...new Set(values.filter((v): v is T => !!v))].sort()

export function computePulse(input: PulseInput, filters: PulseFilters = {}): Pulse {
  const now = input.now ?? Date.now()
  const all = input.accounts.filter((a) => !a.internal)
  const accounts = all.filter(
    (a) =>
      (!filters.country || a.country === filters.country) &&
      (!filters.plan || a.plan === filters.plan) &&
      (!filters.businessType || a.businessType === filters.businessType) &&
      (!filters.channel || a.channel === filters.channel),
  )
  const ids = new Set(accounts.map((a) => a.id))

  const usage = new Map<string, Usage>()
  const prevWorkDays = new Map<string, Set<string>>()
  const levelUsers = { visit: new Set<string>(), interaction: new Set<string>(), work: new Set<string>() }
  const workedByWeek = new Map<string, Set<string>>()
  for (const e of input.events) {
    if (!ids.has(e.userId)) continue
    const level = activityLevel(e.module, e.action)
    if (!level) continue
    const at = Date.parse(e.at)
    if (!Number.isFinite(at) || at > now) continue
    let u = usage.get(e.userId)
    if (!u) usage.set(e.userId, (u = { workDays: new Set(), workDays30: new Set(), workWeeks30: new Set(), lastWork: 0, lastSeen: 0 }))
    u.lastSeen = Math.max(u.lastSeen, at)
    const age = now - at
    if (age <= 30 * DAY) levelUsers[level].add(e.userId)
    if (level !== "work") continue
    const day = hondurasDay(e.at)
    u.workDays.add(day)
    u.lastWork = Math.max(u.lastWork, at)
    if (age <= 30 * DAY) {
      u.workDays30.add(day)
      u.workWeeks30.add(Math.floor(age / (7 * DAY)))
    } else if (age <= 60 * DAY) {
      const prev = prevWorkDays.get(e.userId) ?? prevWorkDays.set(e.userId, new Set()).get(e.userId)!
      prev.add(day)
    }
    const week = mondayOf(day)
    const users = workedByWeek.get(week) ?? workedByWeek.set(week, new Set()).get(week)!
    users.add(e.userId)
  }

  const none: Usage = { workDays: new Set(), workDays30: new Set(), workWeeks30: new Set(), lastWork: 0, lastSeen: 0 }
  const rows: AccountPulse[] = accounts.map((a) => {
    const u = usage.get(a.id) ?? none
    const health = healthOf(a, u, now)
    return {
      id: a.id,
      email: a.email,
      name: a.name,
      createdAt: a.createdAt,
      country: a.country,
      businessType: a.businessType,
      plan: a.plan,
      planExpiresAt: a.planExpiresAt,
      paying: a.paying,
      channel: a.channel,
      ingredients: a.ingredients,
      recipes: a.recipes,
      health,
      ambassador: health === "recurring" && (a.rating ?? 0) >= 8,
      workDays30: u.workDays30.size,
      lastWorkAt: u.lastWork ? new Date(u.lastWork).toISOString() : null,
      lastSeenAt: u.lastSeen ? new Date(u.lastSeen).toISOString() : null,
      firstCostAt: a.firstCostAt,
    }
  })

  const between = (iso: string | null, from: number, to: number) => {
    if (!iso) return false
    const age = (now - Date.parse(iso)) / DAY
    return age >= from && age < to
  }
  const metric = (current: string[], previous: number | null): Metric => ({ value: current.length, previous, ids: current })
  const pick = (f: (a: PulseAccount) => boolean) => accounts.filter(f).map((a) => a.id)

  const thisMonday = mondayOf(hondurasDay(new Date(now).toISOString()))
  const weekly = Array.from({ length: 12 }, (_, i) => {
    const weekStart = new Date(Date.parse(`${thisMonday}T00:00:00Z`) - (11 - i) * 7 * DAY).toISOString().slice(0, 10)
    return {
      weekStart,
      signups: accounts.filter((a) => mondayOf(hondurasDay(a.createdAt)) === weekStart).length,
      worked: workedByWeek.get(weekStart)?.size ?? 0,
    }
  })

  const healthById = new Map(rows.map((r) => [r.id, r.health]))
  const channels: ChannelRow[] = CHANNELS.map((channel) => {
    const group = accounts.filter((a) => a.channel === channel)
    return {
      channel,
      signed: group.length,
      activated: group.filter((a) => a.firstCostAt).length,
      recurring: group.filter((a) => healthById.get(a.id) === "recurring").length,
      paying: group.filter((a) => a.paying).length,
      medianHours: medianOf(group.filter((a) => a.firstCostAt).map((a) => Math.max(0, Date.parse(a.firstCostAt!) - Date.parse(a.createdAt)) / 3_600_000)),
    }
  })
    .filter((c) => c.signed > 0)
    .sort((a, b) => Number(a.channel === "unknown") - Number(b.channel === "unknown") || b.signed - a.signed)

  const canUse = (a: PulseAccount, step: ChainStep) => {
    const feature = CHAIN_FEATURE[step]
    // Quien ya tiene datos ahí cuenta aunque su plan haya bajado.
    return !feature || getPlanBySlug(a.plan).unlockedFeatures.includes(feature) || a.has.includes(step)
  }
  const chain: ChainRow[] = CHAIN.map((step, i) => {
    const access = accounts.filter((a) => canUse(a, step))
    const from = i ? access.filter((a) => a.has.includes(CHAIN[i - 1])) : []
    return {
      step,
      withAccess: access.length,
      using: access.filter((a) => a.has.includes(step)).length,
      fromPrevious: i ? { of: from.length, moved: from.filter((a) => a.has.includes(step)).length } : null,
    }
  })

  const confirmedAll = input.accounts.length
  return {
    registered: confirmedAll + input.unconfirmed,
    unconfirmed: input.unconfirmed,
    confirmed: confirmedAll,
    internal: confirmedAll - all.length,
    external: accounts.length,
    newAccounts: metric(pick((a) => between(a.createdAt, 0, 30)), pick((a) => between(a.createdAt, 30, 60)).length),
    worked: metric(rows.filter((r) => r.workDays30 >= 1).map((r) => r.id), prevWorkDays.size),
    workedSeveralDays: metric(rows.filter((r) => r.workDays30 >= 2).map((r) => r.id), [...prevWorkDays.values()].filter((d) => d.size >= 2).length),
    activatedNew: metric(pick((a) => between(a.firstCostAt, 0, 30)), pick((a) => between(a.firstCostAt, 30, 60)).length),
    paying: metric(pick((a) => a.paying), null),
    promoEnding: metric(
      pick((a) => {
        if (a.paying || a.plan === "foodie" || !a.planExpiresAt) return false
        const left = (Date.parse(a.planExpiresAt) - now) / DAY
        return left >= 0 && left <= 14
      }),
      null,
    ),
    levels: { visit: new Set([...levelUsers.visit, ...levelUsers.interaction, ...levelUsers.work]).size, interaction: new Set([...levelUsers.interaction, ...levelUsers.work]).size, work: levelUsers.work.size },
    weekly,
    health: HEALTH.map((state) => ({ state, ids: rows.filter((r) => r.health === state).map((r) => r.id) })),
    channels,
    chain,
    accounts: rows,
    options: {
      countries: uniq(all.map((a) => a.country)),
      plans: uniq(all.map((a) => a.plan)),
      businessTypes: uniq(all.map((a) => a.businessType)),
      channels: uniq(all.map((a) => a.channel)),
    },
  }
}

// ─── a quién escribir ───────────────────────────────────────────────────────

export const CONTACT_REASONS = ["promo_ending", "at_risk", "ambassador", "stuck"] as const
export type ContactReason = (typeof CONTACT_REASONS)[number]

/**
 * A quién conviene escribir hoy, por orden de lo que se pierde si no se hace: trabaja y su
 * prueba vence en 7 días; trabajaba y dejó de hacerlo; puede dar testimonio; empezó hace 2 a 14
 * días y no llegó a su primer costo.
 */
export function contactSuggestions(accounts: AccountPulse[], now = Date.now(), limit = 8): { account: AccountPulse; reason: ContactReason }[] {
  const out: { account: AccountPulse; reason: ContactReason; order: number }[] = []
  for (const a of accounts) {
    const left = a.planExpiresAt ? (Date.parse(a.planExpiresAt) - now) / DAY : Infinity
    const age = (now - Date.parse(a.createdAt)) / DAY
    if (!a.paying && a.plan !== "foodie" && left >= 0 && left <= 7 && (a.health === "recurring" || a.health === "operating")) out.push({ account: a, reason: "promo_ending", order: left })
    else if (a.health === "at_risk") out.push({ account: a, reason: "at_risk", order: -a.recipes })
    else if (a.ambassador) out.push({ account: a, reason: "ambassador", order: -a.workDays30 })
    else if (a.health === "onboarding" && !a.firstCostAt && age >= 2 && age <= 14) out.push({ account: a, reason: "stuck", order: age })
  }
  return out
    .sort((a, b) => CONTACT_REASONS.indexOf(a.reason) - CONTACT_REASONS.indexOf(b.reason) || a.order - b.order)
    .slice(0, limit)
    .map(({ account, reason }) => ({ account, reason }))
}
