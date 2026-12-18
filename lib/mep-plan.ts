/**
 * Plan de la Mise en Place (docs/431, pedido del dueño): qué preparaciones se hacen cada día y
 * cuánto, en qué estación va cada una (aunque no sea la de su clasificación) y cuáles se
 * agregan sin estar en el menú. Las cantidades del menú siguen saliendo de lib/mep.ts; aquí solo
 * se elige y se reparte. Puro, cubierto por lib/mep-plan.test.ts.
 */

import type { Recipe } from "@/types/recipe"
import { mepEntryFor, type MepEntry } from "@/lib/mep"
import { areaKeyFor, STATION_AREA_PREFIX, type StationsDoc } from "@/lib/stations"

/** Preparación agregada a mano a la MEP de un menú. */
export interface MepExtra {
  recipeId: string
  /** En la unidad de rendimiento de la receta. */
  amount: number
  /** Sección o estación donde va («» = la de su clasificación). */
  area: string
}

export interface MenuMepPlan {
  /** Por día («AAAA-MM-DD»): clave de la preparación → cuánto hacer. Lo que no está, no toca ese día. */
  days: Record<string, Record<string, number>>
  extras: MepExtra[]
}

export interface MepDoc {
  /** Receta → sección o estación elegida. Vale para todos los menús del negocio. */
  areas: Record<string, string>
  menus: Record<string, MenuMepPlan>
}

export const EMPTY_MEP_DOC: MepDoc = { areas: {}, menus: {} }
const EMPTY_PLAN: MenuMepPlan = { days: {}, extras: [] }
/** Los días viejos se borran solos para que lo guardado no crezca sin fin. */
const KEEP_DAYS = 60

const isAmount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0
const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x)

const cleanDay = (raw: unknown): Record<string, number> =>
  isRecord(raw) ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, number] => isAmount(e[1]))) : {}

/** Lo leído de la base, limpio y sin los días de hace más de 60. `today` en «AAAA-MM-DD». */
export function normalizeMepDoc(raw: unknown, today: string): MepDoc {
  if (!isRecord(raw)) return EMPTY_MEP_DOC
  const areas = isRecord(raw.areas) ? Object.fromEntries(Object.entries(raw.areas).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1])) : {}
  const [y, m, d] = today.split("-").map(Number)
  const oldest = new Date(Date.UTC(y, m - 1, d - KEEP_DAYS)).toISOString().slice(0, 10)
  const menus: MepDoc["menus"] = {}
  for (const [menuId, plan] of Object.entries(isRecord(raw.menus) ? raw.menus : {})) {
    if (!isRecord(plan)) continue
    const days: MenuMepPlan["days"] = {}
    for (const [day, items] of Object.entries(isRecord(plan.days) ? plan.days : {})) {
      const clean = cleanDay(items)
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day >= oldest && Object.keys(clean).length) days[day] = clean
    }
    const extras = (Array.isArray(plan.extras) ? plan.extras : [])
      .filter((e) => isRecord(e) && typeof e.recipeId === "string" && isAmount(e.amount))
      .map((e) => ({ recipeId: e.recipeId as string, amount: e.amount as number, area: typeof e.area === "string" ? e.area : "" }))
    if (Object.keys(days).length || extras.length) menus[menuId] = { days, extras }
  }
  return { areas, menus }
}

export const menuPlanOf = (doc: MepDoc, menuId: string): MenuMepPlan => doc.menus[menuId] ?? EMPTY_PLAN

const withPlan = (doc: MepDoc, menuId: string, plan: MenuMepPlan): MepDoc => ({ ...doc, menus: { ...doc.menus, [menuId]: plan } })

/** Guarda lo elegido para un día; sin nada elegido, el día desaparece. */
export function saveDay(doc: MepDoc, menuId: string, day: string, items: Record<string, number>): MepDoc {
  const plan = menuPlanOf(doc, menuId)
  const days = { ...plan.days }
  const clean = cleanDay(items)
  if (Object.keys(clean).length) days[day] = clean
  else delete days[day]
  return withPlan(doc, menuId, { ...plan, days })
}

export const copyDay = (doc: MepDoc, menuId: string, from: string, to: string): MepDoc =>
  saveDay(doc, menuId, to, menuPlanOf(doc, menuId).days[from] ?? {})

export const daysWithWork = (plan: MenuMepPlan): string[] => Object.keys(plan.days).sort()

/** Cuánto de una preparación ya está repartido entre los días (sin contar `except`). */
export const scheduledAmount = (plan: MenuMepPlan, key: string, except?: string): number =>
  Math.round(Object.entries(plan.days).reduce((sum, [day, items]) => (day === except ? sum : sum + (items[key] ?? 0)), 0) * 1000) / 1000

/** La MEP de un día: solo lo elegido, con su cantidad y los ingredientes escalados a ella. */
export function dayEntries(entries: MepEntry[], plan: MenuMepPlan, day: string, recipes: Recipe[]): MepEntry[] {
  const items = plan.days[day] ?? {}
  const byId = new Map(recipes.map((r) => [r.id, r]))
  return entries.flatMap((e) => {
    const recipe = byId.get(e.recipeId)
    if (!recipe || !items[e.key]) return []
    const { key, classification, stepName, stepOrder, yieldUnit, usedBy, depth, extra } = e
    return [mepEntryFor(recipe, e.kind, items[e.key], { key, classification, stepName, stepOrder, yieldUnit, usedBy, depth, extra })]
  })
}

/** Pasa una preparación o un plato a otra sección o estación; `null` la devuelve a la suya. */
export function moveToArea(doc: MepDoc, recipeId: string, area: string | null): MepDoc {
  const areas = { ...doc.areas }
  if (area) areas[recipeId] = area
  else delete areas[recipeId]
  return { ...doc, areas }
}

/**
 * Pone cada preparación en la estación elegida; si no hay una (o esa estación se borró), en la de
 * su clasificación. Una sección que pertenece a una estación cuenta como esa estación.
 */
export function applyAreas<T extends MepEntry>(entries: T[], doc: MepDoc, stations: StationsDoc): T[] {
  const valid = (area: string | undefined) =>
    !!area && (!area.startsWith(STATION_AREA_PREFIX) || stations.stations.some((s) => `${STATION_AREA_PREFIX}${s.id}` === area))
  return entries.map((e) => {
    // Lo agregado a mano ya trae su lugar (putExtra).
    const chosen = e.extra ? undefined : doc.areas[e.recipeId]
    const area = (valid(chosen) ? chosen : valid(e.classification) ? e.classification : "") ?? ""
    return { ...e, classification: areaKeyFor(stations, area) }
  })
}

/** Agrega una preparación al menú, o cambia la cantidad y el lugar si ya estaba agregada. */
export function putExtra(doc: MepDoc, menuId: string, extra: MepExtra): MepDoc {
  const plan = menuPlanOf(doc, menuId)
  const exists = plan.extras.some((e) => e.recipeId === extra.recipeId)
  const extras = exists ? plan.extras.map((e) => (e.recipeId === extra.recipeId ? extra : e)) : [...plan.extras, extra]
  return withPlan(doc, menuId, { ...plan, extras })
}

export const extraKey = (recipeId: string) => `extra:${recipeId}`

export function removeExtra(doc: MepDoc, menuId: string, recipeId: string): MepDoc {
  const plan = menuPlanOf(doc, menuId)
  let next = withPlan(doc, menuId, { ...plan, extras: plan.extras.filter((e) => e.recipeId !== recipeId) })
  for (const [day, items] of Object.entries(plan.days)) {
    if (!(extraKey(recipeId) in items)) continue
    const { [extraKey(recipeId)]: _removed, ...rest } = items
    next = saveDay(next, menuId, day, rest)
  }
  return next
}

/** Las preparaciones agregadas, escaladas a su cantidad. */
export function extrasFrom(doc: MepDoc, menuId: string, recipes: Recipe[]): MepEntry[] {
  const byId = new Map(recipes.map((r) => [r.id, r]))
  return menuPlanOf(doc, menuId).extras.flatMap((x) => {
    const recipe = byId.get(x.recipeId)
    if (!recipe) return []
    const entry = mepEntryFor(recipe, "prep", x.amount, { key: extraKey(recipe.id), extra: true })
    return [x.area ? { ...entry, classification: x.area } : entry]
  })
}
