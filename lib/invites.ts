/**
 * Ventanas de invitación (pedido del dueño, docs/367): una sola regla para invitar a usar un
 * módulo, una función de un módulo que ya usa, sumar a alguien al Equipo y «Regala un mes,
 * gana un mes». Reemplaza la invitación a módulos de docs/269/297. Reglas puras, probadas en
 * invites.test.ts; el coordinador es components/invite-coordinator.tsx.
 *
 * - «Usar» un módulo = tener algo creado ahí (`moduleUsed`), nunca solo entrar.
 * - Una función se ofrece solo cuando su módulo ya se usa y el plan la incluye.
 * - Como mucho una cada 7 días, sin chocar con las preguntas cortas (pausa de 5 días en los
 *   dos sentidos: `lastAskAt`), a quien entró al menos 3 días distintos.
 * - Turnos: módulo/función → Equipo → Referidos; se salta la que no toca.
 * - El mismo módulo, función o ventana no se repite antes de 30 días.
 * - «No mostrar más» apaga el grupo (un módulo con todas sus funciones, Equipo o Referidos);
 *   3 «Ahora no» seguidos también. El interruptor de Configuración las apaga todas.
 */

import { NUDGE_ORDER } from "@/lib/module-nudge"
import { ASK_COOLDOWN_MS, REFERRAL_INVITE_ACTIVE_SECONDS } from "@/lib/feedback/ask-rules"
import type { FeatureKey } from "@/lib/plans"
import type { RewardAction } from "@/lib/referrals"

const DAY = 86_400_000

export const INVITE_EVERY_DAYS = 7
export const INVITE_REPEAT_DAYS = 30
export const INVITE_MAX_LATERS = 3
export const INVITE_MIN_VISIT_DAYS = 3
export const TEAM_UPSELL_MIN_RECIPES = 10
export const TEAM_PLAN_MAX_SHOWS = 3
export const TEAM_UPSELL_MAX_SHOWS = 2
export const REFERRAL_MAX_SHOWS = 3

/** slug de NUDGE_ORDER («ingredientes», «ficha»…), «equipo» o «referidos». */
export type InviteGroup = string

export interface UsageSnapshot {
  ingredients: number
  ingredientsWithMerma: number
  ingredientsWithCustomMerma: number
  ingredientsWithAllergens: number
  recipes: number
  pricedRecipes: number
  subRecipes: number
  inventory: number
  menus: number
  purchaseOrders: number
  salesDays: number
  posSales: number
  teamMembers: number
  businesses: number
  pdf: { recipe: number; mep: number }
  receiptReads: number
  /** Días distintos (locales) con visita por módulo del registro, últimos 60 días; `__all` = en total. */
  visitDays: Record<string, number>
}

/** ¿Lo usa de verdad? Cada módulo por sus datos (diseño aprobado por el dueño). */
export function moduleUsed(slug: string, u: UsageSnapshot): boolean {
  switch (slug) {
    case "ingredientes":
      return u.ingredients >= 5
    case "ficha":
    case "recetas":
      return u.pricedRecipes >= 1
    case "inventario":
      return u.inventory >= 1
    case "menus":
      return u.menus >= 1
    case "mep":
      return u.pdf.mep >= 1
    case "ordenes":
      return u.purchaseOrders >= 1
    case "ventas":
      return u.salesDays >= 1
    case "salon":
      return u.posSales >= 1
    case "reportes":
      return (u.visitDays.estadisticas ?? 0) >= 2
    case "equipo":
      return u.teamMembers >= 1
    default:
      return true
  }
}

export type FeatureInviteKey = "merma" | "merma_custom" | "price_import" | "subrecipes" | "allergens" | "recipe_pdf"

/** Funciones dentro de un módulo que ya usa, en este orden. */
export const FEATURE_INVITES: { key: FeatureInviteKey; group: InviteGroup; href: string; planFeature: FeatureKey | null; due: (u: UsageSnapshot) => boolean }[] = [
  { key: "merma", group: "ingredientes", href: "/ingredientes", planFeature: null, due: (u) => u.ingredients >= 5 && u.ingredientsWithMerma === 0 },
  { key: "merma_custom", group: "ingredientes", href: "/ingredientes", planFeature: "merma_custom", due: (u) => u.ingredientsWithMerma > 0 && u.ingredientsWithCustomMerma === 0 },
  { key: "price_import", group: "ingredientes", href: "/ingredientes", planFeature: "price_import", due: (u) => u.ingredients >= 1 && u.receiptReads === 0 },
  { key: "subrecipes", group: "ficha", href: "/ficha-tecnica", planFeature: null, due: (u) => u.recipes >= 3 && u.subRecipes === 0 },
  { key: "allergens", group: "ficha", href: "/ingredientes", planFeature: null, due: (u) => u.recipes >= 3 && u.ingredientsWithAllergens === 0 },
  { key: "recipe_pdf", group: "ficha", href: "/mis-recetas", planFeature: null, due: (u) => u.pricedRecipes >= 1 && u.pdf.recipe === 0 },
]

export interface InviteState {
  lastShownAt: number | null
  /** Clase a la que le toca: 0 módulo/función, 1 equipo, 2 referidos. */
  turn: number
  /** Clave → última vez que se mostró (ms). */
  shown: Record<string, number>
  /** Grupo → «Ahora no» seguidos. */
  laters: Record<InviteGroup, number>
  /** Clave → veces que se mostró. */
  counts: Record<string, number>
  /** Grupos apagados para siempre. */
  off: InviteGroup[]
  allOff: boolean
  /** Cuándo cambió lo apagado (para unirlo con otro aparato: gana lo más reciente). */
  offAt?: number
}

export const EMPTY_INVITE_STATE: InviteState = { lastShownAt: null, turn: 0, shown: {}, laters: {}, counts: {}, off: [], allOff: false }

export type InviteCandidate =
  | { kind: "module"; group: InviteGroup; href: string; slug: string; opened: boolean }
  | { kind: "feature"; group: InviteGroup; key: FeatureInviteKey; href: string }
  | { kind: "team"; withPlan: true; seatsLeft: number }
  | { kind: "team"; withPlan: false }
  | { kind: "referral" }

export interface InviteContext {
  now: number
  /** null = no se pudo leer: hoy no se invita. */
  usage: UsageSnapshot | null
  /** Rutas del menú sin candado y ya reveladas (plan y permisos aplicados). */
  available: string[]
  hasFeature: (feature: FeatureKey) => boolean
  /** Lugares libres para invitar (getTeamInviteLimit menos los ya invitados). */
  teamSeats: number
  /** Es invitado en el equipo de otra cuenta. */
  isMember: boolean
  activeSeconds: number | null
  /** Última pregunta corta, calificación o invitación (AskState.lastAskAt). */
  askLastAt: number | undefined
  /** Ya invitó a un colega (también desde la calificación) o ya la vio 3 veces con la ventana vieja. */
  referralDone: boolean
  /** Última vez que vio la ventana de referidos vieja (AskState.referralInvite.at). */
  referralLastShownAt: number | undefined
}

export function groupOf(c: InviteCandidate): InviteGroup {
  if (c.kind === "team") return "equipo"
  if (c.kind === "referral") return "referidos"
  return c.group
}

/** Clave de la ventana para «shown» y «counts». */
export function keyOf(c: InviteCandidate): string {
  if (c.kind === "module") return c.href
  if (c.kind === "feature") return `feat:${c.key}`
  if (c.kind === "team") return c.withPlan ? "team_plan" : "team_upsell"
  return "referral"
}

const CLASSES = ["module", "team", "referral"] as const
const classIndex = (c: InviteCandidate) => (c.kind === "feature" ? 0 : CLASSES.indexOf(c.kind))

function recent(at: number | undefined, now: number, days: number): boolean {
  return at !== undefined && now - at < days * DAY
}

function moduleCandidate(state: InviteState, ctx: InviteContext, u: UsageSnapshot): InviteCandidate | null {
  const available = new Set(ctx.available)
  const off = new Set(state.off)
  for (const m of NUDGE_ORDER) {
    // Equipo tiene su propia ventana.
    if (m.slug === "equipo" || !available.has(m.href) || off.has(m.slug)) continue
    if (moduleUsed(m.slug, u) || recent(state.shown[m.href], ctx.now, INVITE_REPEAT_DAYS)) continue
    return { kind: "module", group: m.slug, href: m.href, slug: m.slug, opened: (u.visitDays[m.module] ?? 0) >= 1 }
  }
  for (const f of FEATURE_INVITES) {
    const parent = NUDGE_ORDER.find((m) => m.slug === f.group)
    if (!parent || !available.has(parent.href) || off.has(f.group) || !moduleUsed(f.group, u)) continue
    if (f.planFeature && !ctx.hasFeature(f.planFeature)) continue
    if (!f.due(u) || recent(state.shown[`feat:${f.key}`], ctx.now, INVITE_REPEAT_DAYS)) continue
    return { kind: "feature", group: f.group, key: f.key, href: f.href }
  }
  return null
}

function teamCandidate(state: InviteState, ctx: InviteContext, u: UsageSnapshot): InviteCandidate | null {
  if (ctx.isMember || state.off.includes("equipo") || u.teamMembers > 0) return null
  if (ctx.hasFeature("team")) {
    if (ctx.teamSeats <= 0 || (state.counts.team_plan ?? 0) >= TEAM_PLAN_MAX_SHOWS) return null
    if (recent(state.shown.team_plan, ctx.now, INVITE_REPEAT_DAYS)) return null
    return { kind: "team", withPlan: true, seatsLeft: ctx.teamSeats }
  }
  if (u.recipes < TEAM_UPSELL_MIN_RECIPES && u.businesses < 1) return null
  if ((state.counts.team_upsell ?? 0) >= TEAM_UPSELL_MAX_SHOWS || recent(state.shown.team_upsell, ctx.now, INVITE_REPEAT_DAYS)) return null
  return { kind: "team", withPlan: false }
}

function referralCandidate(state: InviteState, ctx: InviteContext): InviteCandidate | null {
  if (ctx.referralDone || state.off.includes("referidos")) return null
  if ((ctx.activeSeconds ?? 0) < REFERRAL_INVITE_ACTIVE_SECONDS) return null
  if ((state.counts.referral ?? 0) >= REFERRAL_MAX_SHOWS) return null
  if (recent(state.shown.referral, ctx.now, INVITE_REPEAT_DAYS) || recent(ctx.referralLastShownAt, ctx.now, INVITE_REPEAT_DAYS)) return null
  return { kind: "referral" }
}

/** La invitación que toca hoy, o null. */
export function pickInvite(state: InviteState, ctx: InviteContext): InviteCandidate | null {
  const u = ctx.usage
  if (state.allOff || !u) return null
  if ((u.visitDays.__all ?? 0) < INVITE_MIN_VISIT_DAYS) return null
  if (state.lastShownAt !== null && ctx.now - state.lastShownAt < INVITE_EVERY_DAYS * DAY) return null
  if (ctx.askLastAt !== undefined && ctx.now - ctx.askLastAt < ASK_COOLDOWN_MS) return null
  const pickers = [() => moduleCandidate(state, ctx, u), () => teamCandidate(state, ctx, u), () => referralCandidate(state, ctx)]
  const start = ((state.turn % 3) + 3) % 3
  for (let i = 0; i < 3; i++) {
    const c = pickers[(start + i) % 3]()
    if (c) return c
  }
  return null
}

/** Estado tras mostrar una invitación. */
export function recordShown(state: InviteState, c: InviteCandidate, now: number): InviteState {
  const key = keyOf(c)
  return {
    ...state,
    lastShownAt: now,
    turn: (classIndex(c) + 1) % 3,
    shown: { ...state.shown, [key]: now },
    counts: { ...state.counts, [key]: (state.counts[key] ?? 0) + 1 },
  }
}

/** Cómo terminó: «Abrir», «Ahora no» (o cerrar) o «No mostrar más». */
export function recordResult(state: InviteState, c: InviteCandidate, result: "opened" | "later" | "never"): InviteState {
  const group = groupOf(c)
  const turnOff = (s: InviteState) => (s.off.includes(group) ? s : { ...s, off: [...s.off, group] })
  if (result === "never") return turnOff(state)
  if (result === "opened") return { ...state, laters: { ...state.laters, [group]: 0 } }
  const laters = (state.laters[group] ?? 0) + 1
  const next = { ...state, laters: { ...state.laters, [group]: laters } }
  return laters >= INVITE_MAX_LATERS ? turnOff(next) : next
}

/** Qué texto de referidos le toca según lo que ganaría al invitar (lib/referrals.ts). */
export function referralRewardCopy(action: RewardAction): "gift" | "credit" | "none" {
  if (action.kind === "stripe_credit") return "credit"
  if (action.kind === "none") return "none"
  return "gift"
}
