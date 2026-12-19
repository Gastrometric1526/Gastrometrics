/**
 * Cálculo único de impuestos de venta (docs/434, docs/435). Puro.
 *
 * - `TaxProfile`: lo que el negocio configura en Configuración → Regional → «Impuestos y
 *   facturas». Sin perfil todo funciona como siempre (el ISV de cada receta en Food Cost %).
 * - `TaxSpec`: qué impuesto lleva lo que se vende HOY (una parte por tasa; un menú puede
 *   mezclar varias).
 * - `SaleTax`: lo que se guarda en la venta o la factura. Cambiar después la tasa o la receta
 *   no cambia lo vendido.
 *
 * Redondeo: a centavos por línea; neto + impuesto es siempre el total. Es configuración
 * tributaria, no cumplimiento fiscal.
 */

import { menuItemShares } from "@/lib/menu-shares"
import { taxIncludedIn } from "@/lib/food-cost-pricing"
import { LEGACY_PRICING_METHOD } from "@/types/business"
import type { Menu } from "@/lib/types/menus"
import type { Recipe, RecipeTaxMode } from "@/types/recipe"
import { taxPercentInPrice } from "@/lib/recipe-tax"

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface TaxRate {
  percent: number
  /** Desde qué día vale (YYYY-MM-DD). */
  from: string
}

export interface TaxCategory {
  id: string
  name: string
  rates: TaxRate[]
  /** Clasificaciones de receta que usan esta categoría (las demás, la predeterminada). */
  classifications?: string[]
}

export interface TaxProfile {
  country?: string
  chargesTax: boolean
  /** true = el precio de la carta ya lleva el impuesto; false = se suma al cobrar. */
  pricesIncludeTax: boolean
  categories: TaxCategory[]
  defaultCategoryId: string
  /** El impuesto de las compras: se recupera todo, nada o una parte (lo usa la parte 1d). */
  purchaseRecoverable: "all" | "none" | "part"
  purchaseRecoverablePercent?: number
}

export interface TaxSpecPart {
  id?: string
  name?: string
  percent: number
  /** Peso de esta parte en el importe (un menú con comida y vino). */
  weight: number
}

export interface TaxSpec {
  /** El impuesto se suma encima del precio. Sin valor, el precio ya lo incluye. */
  added?: boolean
  parts: TaxSpecPart[]
}

export interface TaxAmount {
  id?: string
  name?: string
  percent: number
  net: number
  amount: number
}

export interface SaleTax {
  added?: boolean
  parts: TaxAmount[]
}

// ─── Cálculo ──────────────────────────────────────────────────────────────────

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const clampPercent = (n: unknown) => Math.min(Math.max(round2(Number(n) || 0), 0), 100)

export interface AppliedTax {
  net: number
  tax: number
  /** Lo que paga el cliente. */
  gross: number
  stored: SaleTax
}

/** Separa neto e impuesto de un importe ya con su descuento. */
export function applyTax(amount: number, spec: TaxSpec): AppliedTax {
  const total = round2(Math.max(amount, 0))
  const parts = spec.parts.length ? spec.parts : [{ percent: 0, weight: 1 }]
  const weightSum = parts.reduce((s, p) => s + Math.max(p.weight, 0), 0)
  let given = 0
  const out: TaxAmount[] = parts.map(({ id, name, percent, weight }, i) => {
    // El resto del redondeo va a la última parte: la suma es exacta.
    const share = i === parts.length - 1 ? round2(total - given) : round2(weightSum > 0 ? (total * Math.max(weight, 0)) / weightSum : total / parts.length)
    given = round2(given + share)
    const tax = round2(spec.added ? (share * percent) / 100 : taxIncludedIn(share, percent))
    return { ...(id ? { id } : {}), ...(name ? { name } : {}), percent, net: spec.added ? share : round2(share - tax), amount: tax }
  })
  const tax = round2(out.reduce((s, p) => s + p.amount, 0))
  const net = round2(out.reduce((s, p) => s + p.net, 0))
  return { net, tax, gross: spec.added ? round2(total + tax) : total, stored: { ...(spec.added ? { added: true } : {}), parts: out } }
}

/** Impuesto de una venta guardada. */
export function saleTaxAmount(tax: SaleTax): number {
  return round2(tax.parts.reduce((s, p) => s + p.amount, 0))
}

/** Lo guardado, como regla para volver a calcular al editar la venta o la factura. */
export function taxSpecOf(tax: SaleTax): TaxSpec {
  return {
    ...(tax.added ? { added: true } : {}),
    parts: tax.parts.map(({ net, amount, ...p }) => ({ ...p, weight: tax.added ? net : round2(net + amount) })),
  }
}

/** Descuento repartido en proporción a cada importe; la suma es exacta. Nunca pasa del total. */
export function spreadDiscount(amounts: number[], discount: number): number[] {
  const subtotal = round2(amounts.reduce((s, a) => s + a, 0))
  const total = Math.min(Math.max(discount || 0, 0), subtotal)
  let given = 0
  return amounts.map((amount, i) => {
    if (!(subtotal > 0)) return 0
    const share = i === amounts.length - 1 ? round2(total - given) : round2((amount / subtotal) * total)
    given = round2(given + share)
    return share
  })
}

/** Junta varias líneas por tasa, sin las de 0 %. */
export function taxBreakdown(taxes: (SaleTax | undefined)[]): TaxAmount[] {
  const map = new Map<string, TaxAmount>()
  for (const part of taxes.flatMap((t) => t?.parts ?? [])) {
    if (!(part.percent > 0)) continue
    const key = `${part.id ?? ""}|${part.name ?? ""}|${part.percent}`
    const acc = map.get(key)
    if (acc) {
      acc.net = round2(acc.net + part.net)
      acc.amount = round2(acc.amount + part.amount)
    } else map.set(key, { ...part })
  }
  return [...map.values()]
}

export interface TaxedTotals {
  /** Suma de los importes como están escritos. */
  subtotal: number
  discount: number
  net: number
  taxAmount: number
  /** Parte del impuesto que se suma encima del subtotal (0 si los precios ya lo incluyen). */
  taxAdded: number
  total: number
  breakdown: TaxAmount[]
  lines: AppliedTax[]
}

/** Totales de una cuenta o factura. Un importe sin `tax` no lleva impuesto. */
export function invoiceTotals(items: { amount: number; tax?: TaxSpec }[], discount = 0): TaxedTotals {
  const amounts = items.map((i) => round2(i.amount))
  const shares = spreadDiscount(amounts, discount)
  const lines = items.map((item, i) => applyTax(round2(amounts[i] - shares[i]), item.tax ?? { parts: [] }))
  const sum = (f: (l: AppliedTax) => number) => round2(lines.reduce((s, l) => s + f(l), 0))
  return {
    subtotal: round2(amounts.reduce((s, a) => s + a, 0)),
    discount: round2(shares.reduce((s, a) => s + a, 0)),
    net: sum((l) => l.net),
    taxAmount: sum((l) => l.tax),
    taxAdded: sum((l) => (l.stored.added ? l.tax : 0)),
    total: sum((l) => l.gross),
    breakdown: taxBreakdown(lines.map((l) => l.stored)),
    lines,
  }
}

// ─── Perfil ───────────────────────────────────────────────────────────────────

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** Limpia lo guardado. null = el negocio no tiene perfil. */
export function normalizeTaxProfile(value: unknown): TaxProfile | null {
  if (!value || typeof value !== "object") return null
  const v = value as Partial<TaxProfile>
  const categories = (Array.isArray(v.categories) ? v.categories : [])
    .filter((c) => c && typeof c.id === "string" && Array.isArray(c.rates))
    .slice(0, 12)
    .map((c): TaxCategory => {
      const rates = c.rates
        .map((r) => ({ percent: clampPercent(r?.percent), from: ISO_DAY.test(String(r?.from)) ? r.from : "2000-01-01" }))
        .sort((a, b) => a.from.localeCompare(b.from))
      const classifications = (c.classifications ?? []).filter((x) => typeof x === "string")
      return {
        id: c.id,
        name: String(c.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40),
        rates: rates.length ? rates : [{ percent: 0, from: "2000-01-01" }],
        ...(classifications.length ? { classifications } : {}),
      }
    })
  const recoverable = v.purchaseRecoverable === "all" || v.purchaseRecoverable === "part" ? v.purchaseRecoverable : "none"
  return {
    ...(typeof v.country === "string" && /^[A-Z]{2}$/.test(v.country) ? { country: v.country } : {}),
    chargesTax: v.chargesTax === true && categories.length > 0,
    pricesIncludeTax: v.pricesIncludeTax !== false,
    categories,
    defaultCategoryId: categories.some((c) => c.id === v.defaultCategoryId) ? (v.defaultCategoryId as string) : categories[0]?.id ?? "",
    purchaseRecoverable: recoverable,
    ...(recoverable === "part" ? { purchaseRecoverablePercent: clampPercent(v.purchaseRecoverablePercent) } : {}),
  }
}

/** Tasa de una categoría en un día (YYYY-MM-DD): la última que ya empezó. */
export function percentAt(category: TaxCategory, day: string): number {
  const started = category.rates.filter((r) => r.from <= day).sort((a, b) => a.from.localeCompare(b.from))
  return (started[started.length - 1] ?? category.rates[0])?.percent ?? 0
}

/** Cambia la tasa desde un día sin tocar las anteriores. */
export function withRateFrom(category: TaxCategory, percent: number, from: string): TaxCategory {
  if (percentAt(category, from) === clampPercent(percent) && category.rates.some((r) => r.from <= from)) return category
  const rates = [...category.rates.filter((r) => r.from !== from), { percent: clampPercent(percent), from }]
  rates.sort((a, b) => a.from.localeCompare(b.from))
  // Sin cambios que no cambian nada (15 % y otra vez 15 %).
  return { ...category, rates: rates.filter((r, i) => i === 0 || r.percent !== rates[i - 1].percent) }
}

export function categoryFor(profile: TaxProfile, classification: string | null | undefined): TaxCategory | undefined {
  return (
    (classification ? profile.categories.find((c) => c.classifications?.includes(classification)) : undefined) ??
    profile.categories.find((c) => c.id === profile.defaultCategoryId)
  )
}

/** Impuesto de una categoría, escrita a mano en la línea (facturas). */
export function taxSpecForCategory(profile: TaxProfile, categoryId: string | null | undefined, day: string, added = !profile.pricesIncludeTax): TaxSpec {
  const category = profile.categories.find((c) => c.id === categoryId) ?? categoryFor(profile, null)
  if (!profile.chargesTax || !category) return { parts: [{ percent: 0, weight: 1 }] }
  return { ...(added ? { added: true } : {}), parts: [{ id: category.id, name: category.name, percent: percentAt(category, day), weight: 1 }] }
}

/** El mismo impuesto con las tasas de otro día (cambió la fecha de la factura). */
export function respecTax(spec: TaxSpec, profile: TaxProfile, day: string): TaxSpec {
  return {
    ...spec,
    parts: spec.parts.map((p) => {
      const category = p.id ? profile.categories.find((c) => c.id === p.id) : undefined
      return category ? { ...p, percent: percentAt(category, day) } : p
    }),
  }
}

/** Categoría de una receta: la elegida en su ficha (si sigue existiendo) o la de su clasificación (docs/437). */
export function taxCategoryOf(profile: TaxProfile, recipe: { classification?: string | null; taxCategoryId?: string } | null | undefined): TaxCategory | undefined {
  return (recipe?.taxCategoryId ? profile.categories.find((c) => c.id === recipe.taxCategoryId) : undefined) ?? categoryFor(profile, recipe?.classification)
}

/**
 * Impuesto de una receta NUEVA de un negocio que cobra impuesto: la categoría de su clasificación
 * y la forma del negocio. Sin perfil (o sin cobrar impuesto) o en una subreceta no agrega nada.
 */
export function newRecipeTax(profile: TaxProfile | null, recipe: { classification?: string | null; isSubRecipe?: boolean }, day: string): { taxMode?: RecipeTaxMode; isv?: number } {
  if (!profile?.chargesTax || recipe.isSubRecipe) return {}
  const category = taxCategoryOf(profile, recipe)
  return { taxMode: profile.pricesIncludeTax ? "included" : "added", isv: category ? percentAt(category, day) : 0 }
}

/**
 * Impuesto de lo que se vende hoy. Con perfil manda el perfil; sin perfil, la regla de siempre.
 * Si el negocio suma el impuesto aparte pero la receta ya lo lleva en su precio, no se suma otra vez.
 */
export function taxSpecFor(what: { recipe?: Recipe; menu?: Menu }, recipes: Recipe[], profile: TaxProfile | null, day: string): TaxSpec {
  const dishes = what.menu
    ? menuItemShares(what.menu).map((s) => {
        const recipe = recipes.find((r) => r.id === s.recipeId)
        return { recipe, weight: Math.max((s.priceOverride ?? recipe?.unitPrice ?? 0) * s.share, 0) }
      })
    : [{ recipe: what.recipe, weight: 1 }]
  if (profile && !profile.chargesTax) return { parts: [{ percent: 0, weight: 1 }] }
  // Una receta «aparte» siempre suma su impuesto, aunque el negocio haya cambiado a precios con
  // impuesto; una que ya lo lleva dentro nunca se cobra dos veces (docs/437).
  const inside = (r: Recipe | undefined) => r?.taxMode === "included" || taxPercentInPrice(r) > 0
  const added = !!profile && (dishes.every((d) => d.recipe?.taxMode === "added") || (!profile.pricesIncludeTax && !dishes.some((d) => inside(d.recipe))))
  const parts: TaxSpecPart[] = []
  for (const { recipe, weight } of dishes) {
    const category = profile ? taxCategoryOf(profile, recipe) : undefined
    const percent = profile ? (category ? percentAt(category, day) : 0) : taxPercentInPrice(recipe)
    const same = parts.find((p) => p.id === category?.id && p.percent === percent)
    if (same) same.weight += weight
    else parts.push({ ...(category ? { id: category.id, name: category.name } : {}), percent, weight })
  }
  return { ...(added ? { added: true } : {}), parts: parts.length ? parts : [{ percent: 0, weight: 1 }] }
}
