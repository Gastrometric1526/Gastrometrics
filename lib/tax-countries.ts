/**
 * Tasas sugeridas por país para comida de restaurante (docs/435, consultadas el 19/12/2026;
 * fuentes en ese documento). Son un punto de partida: la persona las confirma con su contador.
 * En Estados Unidos no se sugiere tasa: cambia por estado y ciudad.
 * La comida para llevar con otra tasa (Suecia, España) llega con los canales.
 */

import { BAR_CLASSIFICATIONS, type BarKind } from "@/lib/beverage"
import type { TaxCategory, TaxProfile } from "@/lib/tax"

export type TaxCategoryKind = "food" | "alcohol" | "drinks" | "exempt"

const ALL_DRINKS = Object.values(BAR_CLASSIFICATIONS) as string[]
const ALCOHOL = (["cocktails", "wine", "beer"] as BarKind[]).map((k) => BAR_CLASSIFICATIONS[k] as string)

const SUGGESTED: Record<string, { kind: TaxCategoryKind; percent: number }[]> = {
  HN: [{ kind: "food", percent: 15 }, { kind: "alcohol", percent: 18 }],
  MX: [{ kind: "food", percent: 16 }],
  CO: [{ kind: "food", percent: 8 }],
  ES: [{ kind: "food", percent: 10 }],
  DK: [{ kind: "food", percent: 25 }],
  SE: [{ kind: "food", percent: 12 }, { kind: "alcohol", percent: 25 }],
  DE: [{ kind: "food", percent: 7 }, { kind: "drinks", percent: 19 }],
}

export const hasTaxSuggestion = (country: string | undefined): boolean => !!country && country in SUGGESTED

/** Perfil inicial de un país. Sin sugerencia, una categoría en 0 para que la persona escriba su tasa. */
export function suggestedTaxProfile(country: string | undefined, name: (kind: TaxCategoryKind) => string, today: string): TaxProfile {
  const rates = (country && SUGGESTED[country]) || [{ kind: "food" as const, percent: 0 }]
  const categories: TaxCategory[] = [...rates, { kind: "exempt" as const, percent: 0 }].map(({ kind, percent }) => ({
    id: kind,
    name: name(kind),
    rates: [{ percent, from: today }],
    ...(kind === "alcohol" ? { classifications: ALCOHOL } : kind === "drinks" ? { classifications: ALL_DRINKS } : {}),
  }))
  return {
    ...(country ? { country } : {}),
    chargesTax: true,
    pricesIncludeTax: country !== "US",
    categories,
    defaultCategoryId: "food",
    purchaseRecoverable: "none",
  }
}
