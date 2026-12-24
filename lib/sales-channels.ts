/**
 * Canales de venta de cada negocio (docs/442). Puro.
 *
 * - Los cuatro de siempre (salón, para llevar, domicilio, barra) y los propios («App de
 *   pedidos»), cada uno con su ajuste de precio, su comisión y su impuesto.
 * - La modalidad del negocio sale de aquí: «¿Atiendes en mesas?» = salón o barra encendidos.
 * - Sin perfil todo funciona como siempre.
 *
 * La comisión y el nombre se guardan en la venta: cambiarlos después no mueve lo vendido. La
 * comisión del canal reemplaza la que la receta tenga en su ficha, nunca se suman.
 */

import { coverCommission } from "@/lib/food-cost-pricing"
import { roundSalePrice } from "@/lib/price-rounding"
import { applyTax, percentAt, type TaxProfile, type TaxSpec } from "@/lib/tax"
import type { DraftTicket } from "@/lib/manual-sales"
import type { SalesChannel, SalesTicket } from "@/types/sales-import"

export const BASE_CHANNELS = ["dine_in", "takeaway", "delivery", "bar"] as const
export const MAX_OWN_CHANNELS = 8

export interface ChannelRule {
  id: SalesChannel
  /** Solo en los propios. */
  name?: string
  enabled: boolean
  /** Cuánto sube (o baja) el precio de carta en este canal, en %. */
  pricePercent: number
  /** Comisión sobre lo que paga el cliente. Sin valor = la de la ficha de cada receta. */
  commissionPercent?: number
  /** La comisión se calcula sobre la venta sin impuesto (docs/446). Sin valor = sobre lo que paga el cliente. */
  commissionBase?: "net"
  /** Monto fijo que cobra el canal por cuenta (docs/446). */
  commissionFixed?: number
  /** Empaque y otros gastos por plato (docs/446): para ver lo que queda; en Finanzas ya entra al comprarlo. */
  packagingCost?: number
  /** Categoría de impuesto que reemplaza a la predeterminada en este canal. */
  taxCategoryId?: string
}

export interface ChannelProfile {
  channels: ChannelRule[]
  /** false = el negocio no toma encargos ni eventos (docs/447): se quita la pestaña, no los datos. */
  bookings?: false
}

const round2 = (n: number) => Math.round(n * 100) / 100
const clamp = (n: unknown, lo: number, hi: number) => Math.min(Math.max(round2(Number(n) || 0), lo), hi)

export const isOwnChannel = (id: string): id is `own_${string}` => id.startsWith("own_")
/** Canales que se atienden en una mesa. */
export const isTableChannel = (id: string): boolean => id === "dine_in" || id === "bar"

const baseRule = (id: SalesChannel): ChannelRule => ({ id, enabled: true, pricePercent: 0 })

/** Limpia lo guardado. null = el negocio no configuró sus canales. */
export function normalizeChannelProfile(value: unknown): ChannelProfile | null {
  const list = (value as Partial<ChannelProfile> | null | undefined)?.channels
  if (!Array.isArray(list)) return null
  const clean = (c: Partial<ChannelRule>): ChannelRule => ({
    id: c.id as SalesChannel,
    ...(isOwnChannel(c.id as string) ? { name: String(c.name ?? "").replace(/\s+/g, " ").trim().slice(0, 30) } : {}),
    enabled: c.enabled === true,
    pricePercent: clamp(c.pricePercent, -90, 200),
    ...(typeof c.commissionPercent === "number" && Number.isFinite(c.commissionPercent) ? { commissionPercent: clamp(c.commissionPercent, 0, 90) } : {}),
    ...(c.commissionBase === "net" ? { commissionBase: "net" as const } : {}),
    ...(Number(c.commissionFixed) > 0 ? { commissionFixed: clamp(c.commissionFixed, 0, 1e9) } : {}),
    ...(Number(c.packagingCost) > 0 ? { packagingCost: clamp(c.packagingCost, 0, 1e9) } : {}),
    ...(typeof c.taxCategoryId === "string" && c.taxCategoryId ? { taxCategoryId: c.taxCategoryId } : {}),
  })
  const valid = list.filter((c) => c && typeof c.id === "string")
  const base = BASE_CHANNELS.map((id) => {
    const saved = valid.find((c) => c.id === id)
    return saved ? clean(saved) : baseRule(id)
  })
  const own = valid.filter((c, i) => isOwnChannel(c.id) && valid.findIndex((x) => x.id === c.id) === i).slice(0, MAX_OWN_CHANNELS).map(clean)
  const channels = [...base, ...own]
  // Siempre queda un canal donde vender.
  if (!channels.some((c) => c.enabled)) channels[1] = { ...channels[1], enabled: true }
  return { channels, ...((value as Partial<ChannelProfile>).bookings === false ? { bookings: false as const } : {}) }
}

/** Los cuatro de siempre, encendidos: el punto de partida al configurar. */
export function defaultChannelProfile(): ChannelProfile {
  return { channels: BASE_CHANNELS.map(baseRule) }
}

export function ruleFor(profile: ChannelProfile | null, id: SalesChannel): ChannelRule | undefined {
  return profile?.channels.find((c) => c.id === id)
}

/** Canales que se ofrecen al vender. `current` = el de la cuenta abierta, aunque esté apagado. */
export function channelOptions(profile: ChannelProfile | null, current?: SalesChannel): ChannelRule[] {
  const all = (profile ?? defaultChannelProfile()).channels
  const list = all.filter((c) => c.enabled || c.id === current)
  return current && !list.some((c) => c.id === current) ? [...list, baseRule(current)] : list
}

export function attendsTables(profile: ChannelProfile | null): boolean {
  return channelOptions(profile).some((c) => isTableChannel(c.id))
}

export function withTables(profile: ChannelProfile, on: boolean): ChannelProfile {
  const channels = profile.channels.map((c) => (isTableChannel(c.id) ? { ...c, enabled: on } : c))
  return normalizeChannelProfile({ ...profile, channels }) as ChannelProfile
}

/** Nombre visible: el del perfil, el que guardó la venta o el de siempre. */
export function channelLabel(id: SalesChannel, t: (key: string) => string, profile?: ChannelProfile | null, savedName?: string | null): string {
  if (!isOwnChannel(id)) return t(`ventas_channel_${id}`)
  return ruleFor(profile ?? null, id)?.name || savedName || t("ventas_channel_own")
}

/** Precio de carta en un canal. Sin ajuste, el mismo precio sin redondear. */
export function channelPrice(price: number, rule: ChannelRule | undefined, currencyCode: string): number {
  if (!rule?.pricePercent || !(price > 0)) return price
  return roundSalePrice(round2(price * (1 + rule.pricePercent / 100)), currencyCode)
}

/** Precios propios de un plato, menú o producto por canal (docs/446). Sin valor = el de carta con el ajuste del canal. */
export type ChannelPrices = Record<string, number>

/** Precio de algo que se vende en un canal: el suyo escrito a mano o el de carta con el ajuste. */
export function sellingPrice(what: { price: number; channelPrices?: ChannelPrices }, id: SalesChannel, profile: ChannelProfile | null, currencyCode: string): number {
  const own = what.channelPrices?.[id]
  return typeof own === "number" && own > 0 ? own : channelPrice(what.price, ruleFor(profile, id), currencyCode)
}

/** Change just one exception in the editor; keep inactive/unrelated channel
 * overrides so changing a business configuration never erases saved prices. */
export function editChannelPrice(prices: ChannelPrices, channel: SalesChannel, value: number): ChannelPrices {
  const next = { ...prices }
  if (Number.isFinite(value) && value > 0) next[channel] = value
  else delete next[channel]
  return next
}

/** Solo los precios con valor; undefined si no queda ninguno. */
export function cleanChannelPrices(prices: ChannelPrices): ChannelPrices | undefined {
  const entries = Object.entries(prices).filter(([, v]) => Number.isFinite(v) && v > 0).map(([k, v]) => [k, round2(v)] as const)
  return entries.length ? Object.fromEntries(entries) : undefined
}

type Fee = Pick<ChannelRule, "commissionPercent" | "commissionBase" | "commissionFixed">

/** Comisión de una cuenta: % sobre lo pagado o sobre el neto, más el monto fijo. */
export function channelFee(paid: number, net: number, fee: Fee): number {
  return round2((Math.max(fee.commissionBase === "net" ? net : paid, 0) * (fee.commissionPercent ?? 0)) / 100 + (fee.commissionFixed ?? 0))
}

/** Lo que queda de un plato en un canal. `cost` null = sin costo conocido (nunca 0). */
export function channelResult(o: { price: number; tax: TaxSpec; rule?: Fee & Pick<ChannelRule, "packagingCost">; cost: number | null }) {
  const { net, gross } = applyTax(o.price, o.tax)
  const fee = channelFee(gross, net, o.rule ?? {})
  const packaging = o.rule?.packagingCost ?? 0
  return { net, paid: gross, fee, packaging, left: o.cost === null ? null : round2(net - fee - packaging - o.cost), costPercent: o.cost === null || !(net > 0) ? null : (o.cost / net) * 100 }
}

/** Cuánto subir el precio (%) para ganar lo mismo después de la comisión, hacia arriba a 0.1. */
export function coverCommissionPercent(commissionPercent: number, taxPercent = 0): number {
  const percent = coverCommission(100, commissionPercent, taxPercent) - 100
  return percent > 0 ? Math.ceil(percent * 10 - 1e-6) / 10 : 0
}

/** Impuesto de la venta en un canal: solo cambia lo que iba con la categoría predeterminada. */
export function channelTaxSpec(spec: TaxSpec, rule: ChannelRule | undefined, tax: TaxProfile | null, day: string): TaxSpec {
  const category = rule?.taxCategoryId && tax?.chargesTax ? tax.categories.find((c) => c.id === rule.taxCategoryId) : undefined
  if (!category) return spec
  return {
    ...spec,
    parts: spec.parts.map((p) => (p.id === tax?.defaultCategoryId ? { ...p, id: category.id, name: category.name, percent: percentAt(category, day) } : p)),
  }
}

/** Lo que la cuenta guarda de su canal. */
export function channelTicketFields(rule: ChannelRule | undefined): Pick<SalesTicket, "channelName" | "commissionPercent" | "commissionBase" | "commissionFixed" | "packagingCost"> {
  return {
    channelName: rule && isOwnChannel(rule.id) ? rule.name || undefined : undefined,
    // Con un monto fijo y sin %, la comisión del canal es solo ese monto.
    commissionPercent: rule?.commissionPercent ?? (rule?.commissionFixed ? 0 : undefined),
    commissionBase: rule?.commissionBase,
    commissionFixed: rule?.commissionFixed,
    packagingCost: rule?.packagingCost,
  }
}

/** Pasa una cuenta a otro canal: los precios de carta cambian y los escritos a mano se respetan. */
export function repriceTicket(
  ticket: DraftTicket,
  to: ChannelRule | undefined,
  priceIn: (item: DraftTicket["items"][number], channel: SalesChannel) => number | undefined,
): DraftTicket {
  return {
    ...ticket,
    ...(to ? { channel: to.id } : {}),
    ...channelTicketFields(to),
    items: ticket.items.map((i) => {
      const next = to && i.unitPrice === priceIn(i, ticket.channel) ? priceIn(i, to.id) : undefined
      return next === undefined ? i : { ...i, unitPrice: next }
    }),
  }
}

/**
 * «¿Cómo vendes tus productos o servicios?» (plan del sistema de ventas, sección 3; docs/455):
 * varias respuestas, al completar el perfil. Solo sugiere: todo se cambia en Configuración y
 * apagar algo nunca borra datos.
 */
export const SELLING_MODES = ["tables", "counter", "takeaway", "delivery", "preorders", "events", "private", "record"] as const
export type SellingMode = (typeof SELLING_MODES)[number]

export function profileFromSellingModes(modes: readonly SellingMode[]): ChannelProfile {
  if (modes.length === 0) return defaultChannelProfile()
  const has = (m: SellingMode) => modes.includes(m)
  const enabled: Record<(typeof BASE_CHANNELS)[number], boolean> = {
    dine_in: has("tables"),
    bar: has("tables"),
    takeaway: has("counter") || has("takeaway") || has("record"),
    delivery: has("delivery"),
  }
  const profile = normalizeChannelProfile({
    channels: BASE_CHANNELS.map((id) => ({ id, enabled: enabled[id], pricePercent: 0 })),
    ...(has("preorders") || has("events") || has("private") ? {} : { bookings: false }),
  })
  return profile ?? defaultChannelProfile()
}
