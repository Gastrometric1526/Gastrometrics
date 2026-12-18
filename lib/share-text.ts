/**
 * Textos para compartir por WhatsApp o correo (docs/202): la lista MEP de un menú y una orden
 * de compra. Puros (los textos de la interfaz llegan ya traducidos en `labels`), cubiertos por
 * lib/share-text.test.ts. WhatsApp muestra *texto* en negrita.
 */

import type { LanguageCode } from "@/lib/i18n/translations"
import type { PurchaseOrder } from "@/types/purchase-order"
import { unitAbbreviations } from "@/types/ingredient"
import { getPresentationLabel, getUnitLabel, getUnitLabelFor, getYieldUnitLabel, getYieldUnitLabelFor } from "@/lib/ingredient-labels"
import type { MepEntry } from "@/lib/mep"
import { packageOf, presentationText } from "@/lib/presentation-label"
import { flattenDish, formatMepAmount, groupDishesByStep } from "@/lib/mep"

/** Cantidad con su unidad corta, concordando con la cantidad («1 porción», «3 unidades»). */
export function amountWithUnit(value: number, unit: string, language: LanguageCode, format: (n: number) => string): string {
  return `${format(value)} ${shortUnit(unit, language, value)}`.trim()
}

/** Unidad corta y traducida: «gramos» → «g», «porciones» → «portions»… Con `quantity`, concuerda. */
export function shortUnit(unit: string, language: LanguageCode, quantity?: number): string {
  if (!unit) return ""
  if (unitAbbreviations[unit])
    return unitAbbreviations[unit] === "un" ? (quantity === undefined ? getUnitLabel(unit, language) : getUnitLabelFor(unit, language, quantity)) : unitAbbreviations[unit]
  const yieldLabel = quantity === undefined ? getYieldUnitLabel(unit, language) : getYieldUnitLabelFor(unit, language, quantity)
  return yieldLabel !== unit ? yieldLabel : getUnitLabel(unit, language)
}

export interface MepShareLabels {
  title: string // «MEP»
  people: string // «personas»
  preps: string // «Preparaciones base»
  dishes: string // «Platos»
  usedIn: string // «para»
  sentWith: string // «Enviado con GastroMetrics»
}

export function mepShareText(input: {
  menuName: string
  dateLabel?: string | null
  servings?: number | null
  preps: MepEntry[]
  dishes: MepEntry[]
  language: LanguageCode
  labels: MepShareLabels
  stepLabel?: (name: string) => string
  /** Por área de la cocina (docs/202): si viene, la lista sale agrupada por área. */
  areas?: { label: string; entries: MepEntry[] }[]
  prepLabel?: string
  /** Para las agregadas a mano (docs/431). */
  extraLabel?: string
}): string {
  const { labels, language } = input
  const amount = (e: MepEntry) => amountWithUnit(e.amount, e.yieldUnit, language, formatMepAmount)
  const tagOf = (e: MepEntry) => {
    const tag = e.extra ? input.extraLabel : e.kind === "prep" ? input.prepLabel : undefined
    return tag ? ` (${tag})` : ""
  }
  const head = [input.dateLabel, input.servings ? `${input.servings} ${labels.people}` : null].filter(Boolean).join(" · ")
  const out: string[] = [`*${labels.title} — ${input.menuName}*${head ? `\n${head}` : ""}`]
  if (input.areas) {
    for (const area of input.areas) {
      out.push("", `*${area.label}*`)
      for (const e of area.entries) out.push(`☐ ${e.name} — ${amount(e)}${tagOf(e)}`)
    }
    out.push("", `— ${labels.sentWith}`)
    return out.join("\n")
  }
  // Por paso (docs/207): cada plato y, debajo, sus subrecetas con la cantidad de ese plato.
  if (input.dishes.length) {
    out.push("", `*${labels.dishes}*`)
    for (const group of groupDishesByStep(input.dishes)) {
      if (group.stepName) out.push(`_${input.stepLabel ? input.stepLabel(group.stepName) : group.stepName}_`)
      for (const d of group.dishes) for (const { entry, level } of flattenDish(d)) out.push(`${"    ".repeat(level)}☐ ${entry.name} — ${amount(entry)}`)
    }
  }
  if (input.preps.length) {
    out.push("", `*${labels.preps}*`)
    for (const p of input.preps) out.push(`☐ ${p.name} — ${amount(p)}${p.usedBy.length ? ` (${labels.usedIn} ${p.usedBy.join(", ")})` : ""}`)
  }
  out.push("", `— ${labels.sentWith}`)
  return out.join("\n")
}

export interface PurchaseOrderShareLabels {
  title: string // «Orden de compra»
  delivery: string // «Entrega»
  supplier: string // «Proveedor»
  total: string // «Total estimado»
  notes: string // «Notas»
  sentWith: string
}

export function purchaseOrderShareText(input: {
  order: PurchaseOrder
  language: LanguageCode
  labels: PurchaseOrderShareLabels
  money: (n: number) => string
  dateLabel?: (iso: string) => string
  /** Para leer el contenido del envase de cada línea («latas de 500 ml», docs/323). */
  ingredients?: Parameters<typeof packageOf>[1]
}): string {
  const { order, labels, language } = input
  const items = (order.items ?? []).filter((i) => (i.quantityToBuy ?? i.totalQuantity) > 0)
  const out: string[] = [`*${labels.title} #${order.number} — ${order.name}*`]
  if (order.expectedDeliveryDate) out.push(`${labels.delivery}: ${input.dateLabel ? input.dateLabel(order.expectedDeliveryDate) : order.expectedDeliveryDate}`)
  const suppliers = Array.from(new Set(items.map((i) => (i.supplier || "").trim()).filter(Boolean)))
  const supplier = (order.supplier || "").trim() || (suppliers.length === 1 ? suppliers[0] : "")
  if (supplier) out.push(`${labels.supplier}: ${supplier}`)
  out.push("")
  for (const item of items) {
    const qty = item.quantityToBuy ?? item.totalQuantity
    const base = `${formatMepAmount(qty)} ${shortUnit(item.unit, language)}`.trim()
    const pres =
      item.presentation && item.presentationQuantity && item.presentationQuantity > 0
        ? ` (${presentationText(item.presentationQuantity, item.presentation, packageOf(item, input.ingredients), language)})`
        : ""
    const who = !supplier && item.supplier ? ` · ${item.supplier}` : ""
    out.push(`• ${item.name} — ${base}${pres}${who}`)
  }
  if (order.total > 0) out.push("", `${labels.total}: ${input.money(order.total)}`)
  if (order.notes?.trim()) out.push("", `${labels.notes}: ${order.notes.trim()}`)
  out.push("", `— ${labels.sentWith}`)
  return out.join("\n")
}

/** Enlace de WhatsApp con el texto (la persona elige el chat). */
export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

/** Enlace de correo: la persona elige el destinatario en su app de correo. */
export function mailtoUrl(subject: string, body: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
