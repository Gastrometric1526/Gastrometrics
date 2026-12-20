/**
 * Herramientas gratis del sitio (docs/452): sin registro. Cada cálculo usa las mismas funciones
 * que la app (precio con food cost, escala por personas, conversión de unidades), así que da el
 * mismo resultado que la Ficha Técnica.
 */
import { publicSalePrice } from "@/lib/public-calculator"
import { getPriceRoundingStep, roundUpToStep } from "@/lib/price-rounding"
import { paxMultiplierFor, scaleLineQuantity } from "@/lib/pax-scaling"
import { convertBetweenUnits } from "@/lib/utils/calculations"
import type { LanguageCode } from "@/lib/i18n/translations"

export type ToolKey = "foodcost" | "price" | "scale" | "convert" | "waste" | "catering"

export interface FreeTool {
  key: ToolKey
  href: string
  /** Parte final de /herramientas/<slug>; la de food cost tiene su página propia desde docs/178. */
  slug: string | null
  metaTitle: string
  metaDescription: string
}

export const FREE_TOOLS: FreeTool[] = [
  { key: "foodcost", slug: null, href: "/calculadora-food-cost", metaTitle: "", metaDescription: "" },
  {
    key: "price",
    slug: "precio-de-venta",
    href: "/herramientas/precio-de-venta",
    metaTitle: "Calculadora de precio de venta para comida gratis — Gastrometrics",
    metaDescription: "Pon lo que cuesta toda la receta y cuántas porciones salen: te dice a cuánto vender cada una. Gratis y sin registro.",
  },
  {
    key: "scale",
    slug: "escalar-receta",
    href: "/herramientas/escalar-receta",
    metaTitle: "Escalar una receta por personas, gratis — Gastrometrics",
    metaDescription: "Pasa las cantidades de tu receta a las personas que necesitas, redondeadas para que no falte nada. Gratis y sin registro.",
  },
  {
    key: "convert",
    slug: "convertidor-de-unidades",
    href: "/herramientas/convertidor-de-unidades",
    metaTitle: "Convertidor de unidades de cocina: kg, lb, oz, litros — Gastrometrics",
    metaDescription: "Convierte kilos, gramos, libras, onzas, litros, mililitros y galones para tus recetas. Gratis y sin registro.",
  },
  {
    key: "waste",
    slug: "merma",
    href: "/herramientas/merma",
    metaTitle: "Calculadora de merma y costo real de un ingrediente — Gastrometrics",
    metaDescription: "Calcula el porcentaje de merma y cuánto te cuesta de verdad un ingrediente ya limpio. Gratis y sin registro.",
  },
  {
    key: "catering",
    slug: "catering",
    href: "/herramientas/catering",
    metaTitle: "Calculadora de catering: precio por persona — Gastrometrics",
    metaDescription: "Suma comida, personal y transporte y calcula cuánto cobrar por persona en un evento. Gratis y sin registro.",
  },
]

export const toolBySlug = (slug: string) => FREE_TOOLS.find((tool) => tool.slug === slug) ?? null

/** Moneda con la que abre una herramienta según el idioma; la persona la cambia ahí mismo. */
const CURRENCY_BY_LANGUAGE: Record<LanguageCode, string> = { es: "HNL", en: "USD", da: "DKK", fr: "EUR", pt: "BRL", zh: "CNY" }
export const toolCurrencyFor = (language: LanguageCode) => CURRENCY_BY_LANGUAGE[language] ?? "USD"

export function recipeSalePrice(input: { recipeCost: number; portions: number; targetPercent: number; currencyCode: string }) {
  if (!(input.recipeCost > 0) || !(input.portions > 0)) return null
  const unitCost = input.recipeCost / input.portions
  const r = publicSalePrice({ unitCost, targetFoodCostPercent: input.targetPercent, isvPercent: 0, commissionPercent: 0, currencyCode: input.currencyCode })
  return r ? { unitCost, price: r.price, left: r.profit, foodCostPercent: r.realFoodCostPercent } : null
}

export function scaleQuantity(quantity: number, unit: string, from: number, to: number): number | null {
  if (!(quantity > 0) || !(from > 0) || !(to > 0)) return null
  return scaleLineQuantity(quantity, unit, paxMultiplierFor(to, from))
}

export const CONVERT_UNITS = ["kilogramos", "gramos", "libras", "onzas", "litros", "mililitros", "onzas líquidas", "galones"] as const
export const SCALE_UNITS = ["gramos", "kilogramos", "mililitros", "litros", "onzas", "libras", "unidad"] as const
export const WASTE_UNITS = ["kilogramos", "libras", "litros"] as const

export function convertAmount(amount: number, from: string, to: string): number | null {
  return amount > 0 ? convertBetweenUnits(amount, from, to) : null
}

export function wasteResult(input: { bought: number; usable: number; paid: number }) {
  const { bought, usable, paid } = input
  if (!(bought > 0) || !(usable > 0) || !(paid > 0)) return null
  if (usable > bought) return { error: "usable_over_bought" as const }
  return { error: null, percent: ((bought - usable) / bought) * 100, realCost: paid / usable, apparentCost: paid / bought }
}

/** Precio por persona que deja la ganancia pedida como % del precio, sin impuestos. */
export function cateringQuote(input: { people: number; foodPerPerson: number; staff: number; other: number; marginPercent: number; currencyCode: string }) {
  const people = Math.floor(input.people)
  if (!(people > 0)) return null
  const cost = Math.max(0, input.foodPerPerson) * people + Math.max(0, input.staff) + Math.max(0, input.other)
  if (!(cost > 0)) return null
  const margin = Math.min(Math.max(input.marginPercent, 0), 95) / 100
  const perPerson = roundUpToStep(cost / (1 - margin) / people, getPriceRoundingStep(input.currencyCode))
  const total = perPerson * people
  return { cost, perPerson, total, profit: total - cost, profitPercent: ((total - cost) / total) * 100 }
}

/** Cantidad para mostrar: hasta `decimals` decimales, sin ceros sobrantes. */
export const plainNumber = (n: number, decimals = 3) => String(Number(n.toFixed(decimals)))
