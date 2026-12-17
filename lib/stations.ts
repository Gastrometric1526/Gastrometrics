/**
 * Estaciones de trabajo (partidas), Fase 2 del rediseño de Inventario (docs/424, pedido del
 * dueño en docs/422). Una sola estructura que comparten Inventario, el conteo y la Mise en
 * Place; es opcional: sin estaciones todo se ve como antes.
 *
 * Modalidad organizativa: una estación AGRUPA productos (el stock sigue siendo uno solo por
 * producto; un producto puede estar en varias estaciones sin duplicar su cantidad) y reúne una
 * o varias secciones de cocina (la Clasificación de la Ficha, docs/350) para la Mise en Place.
 * Las existencias propias por estación son la Fase 3.
 */

import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"

export interface Station {
  id: string
  name: string
  /** Secciones de cocina (Clasificación de la Ficha) que la Mise en Place agrupa aquí. Una sección va a una sola estación. */
  classifications: string[]
  /** Productos de inventario (mismo id que su ingrediente, docs/190). */
  productIds: string[]
  /** Responsable a la vista (no da permisos: esos siguen en Equipo). */
  responsible?: { id: string; name: string } | null
}

export interface StationsDoc {
  stations: Station[]
}

export const EMPTY_STATIONS: StationsDoc = { stations: [] }

const uniq = (list: unknown): string[] =>
  Array.isArray(list) ? [...new Set(list.filter((x): x is string => typeof x === "string" && x.length > 0))] : []

/** Lo leído de la base, limpio: sin estaciones sin nombre ni ids repetidos. */
export function normalizeStations(raw: unknown): StationsDoc {
  const list = (raw as { stations?: unknown })?.stations
  if (!Array.isArray(list)) return EMPTY_STATIONS
  const stations: Station[] = []
  for (const s of list as Partial<Station>[]) {
    const name = typeof s?.name === "string" ? s.name.trim() : ""
    if (!s?.id || !name) continue
    const station: Station = { id: String(s.id), name, classifications: uniq(s.classifications), productIds: uniq(s.productIds) }
    if (s.responsible?.id) station.responsible = { id: String(s.responsible.id), name: String(s.responsible.name ?? "") }
    stations.push(station)
  }
  return { stations }
}

export function newStationId(): string {
  return `st_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

type RecipeLike = { id: string; classification?: string; ingredients?: { ingredientId?: string | null }[] }
type IngredientLike = { id: string; recipeId?: string }

/**
 * Una estación sugerida por cada sección de cocina usada en las recetas (sin «Subreceta», que no
 * es una sección, docs/353), con los ingredientes de esas recetas. Una subreceta usada en un
 * plato aporta sus ingredientes a la estación del plato. Solo sugiere: la persona confirma.
 */
export function suggestStations(recipes: RecipeLike[], ingredients: IngredientLike[], label: (classification: string) => string): Station[] {
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const subRecipeOf = new Map(ingredients.filter((i) => i.recipeId).map((i) => [i.id, i.recipeId!]))
  const collect = (recipe: RecipeLike, into: Set<string>, seen: Set<string>) => {
    if (seen.has(recipe.id)) return
    seen.add(recipe.id)
    for (const line of recipe.ingredients ?? []) {
      const id = line.ingredientId
      if (!id) continue
      const sub = subRecipeOf.get(id)
      const subRecipe = sub ? byId.get(sub) : undefined
      if (subRecipe) collect(subRecipe, into, seen)
      else into.add(id)
    }
  }
  const order: string[] = []
  const products = new Map<string, Set<string>>()
  for (const r of recipes) {
    const c = r.classification ?? ""
    if (!c || c === SUBRECIPE_CLASSIFICATION) continue
    if (!products.has(c)) {
      products.set(c, new Set())
      order.push(c)
    }
    collect(r, products.get(c)!, new Set())
  }
  return order.map((c, i) => ({
    id: `st_sug_${i}`,
    name: label(c),
    classifications: [c],
    productIds: [...products.get(c)!],
  }))
}

export function stationsOfProduct(doc: StationsDoc, productId: string): Station[] {
  return doc.stations.filter((s) => s.productIds.includes(productId))
}

export interface StationSummary {
  /** Productos de la estación que siguen en el inventario. */
  total: number
  /** Cuántos de esos tienen un conteo («12 de 15 contados»). */
  counted: number
  /** En «Reponer» o «Agotado». */
  restock: number
  /** El conteo más reciente entre sus productos. */
  lastCountAt: string | null
}

export function stationSummary<T extends { id: string; stockCountedAt?: string | null }>(
  station: Station,
  items: T[],
  statusOf: (item: T) => string,
): StationSummary {
  const ids = new Set(station.productIds)
  let total = 0
  let counted = 0
  let restock = 0
  let lastCountAt: string | null = null
  for (const item of items) {
    if (!ids.has(item.id)) continue
    total++
    const st = statusOf(item)
    if (st !== "uncounted") counted++
    if (st === "reorder" || st === "out") restock++
    if (item.stockCountedAt && (!lastCountAt || item.stockCountedAt > lastCountAt)) lastCountAt = item.stockCountedAt
  }
  return { total, counted, restock, lastCountAt }
}

/** La estación que reúne una sección de cocina, si hay. */
export function stationOfArea(doc: StationsDoc, classification: string): Station | undefined {
  return classification ? doc.stations.find((s) => s.classifications.includes(classification)) : undefined
}

export const STATION_AREA_PREFIX = "station:"

/** Clave de grupo en la Mise en Place: la estación si la sección tiene una; si no, la sección. */
export function areaKeyFor(doc: StationsDoc, classification: string): string {
  const s = stationOfArea(doc, classification)
  return s ? `${STATION_AREA_PREFIX}${s.id}` : classification
}

/** Guarda una estación (nueva o editada). Sus secciones dejan de estar en cualquier otra. */
export function upsertStation(doc: StationsDoc, station: Station): StationsDoc {
  const taken = new Set(station.classifications)
  const others = doc.stations.map((s) =>
    s.id === station.id ? station : { ...s, classifications: s.classifications.filter((c) => !taken.has(c)) },
  )
  return { stations: others.some((s) => s.id === station.id) ? others : [...others, station] }
}

export function removeStation(doc: StationsDoc, id: string): StationsDoc {
  return { stations: doc.stations.filter((s) => s.id !== id) }
}

/**
 * Valor del inventario de una estación en Reportes (docs/428): la suma de sus productos con el
 * método de valoración del negocio, sobre las líneas de `valueInventory` (nunca stock × precio a
 * mano, docs/313). Un producto en dos estaciones cuenta en las dos.
 */
export function stationValue<M extends string>(station: Station, lines: { id: string; value: Record<M, number> }[], method: M): number {
  const ids = new Set(station.productIds)
  const total = lines.reduce((sum, l) => (ids.has(l.id) ? sum + (l.value[method] || 0) : sum), 0)
  return Math.round(total * 100) / 100
}
