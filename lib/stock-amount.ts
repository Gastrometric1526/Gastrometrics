/**
 * Cantidad de inventario con su unidad (docs/423): «2.5 kg», «1.5 L», «750 ml», «12 unidades».
 * Hasta 2 decimales sin ceros de más y, desde 1000 g o 1000 ml, en kg o L (igual que la
 * etiqueta del envase de docs/421). Punto decimal siempre (docs/129).
 */
import { unitAbbreviations } from "@/types/ingredient"
import { getUnitLabelFor } from "@/lib/ingredient-labels"
import type { LanguageCode } from "@/lib/i18n/translations"

const BIGGER: Record<string, string> = { gramos: "kilogramos", mililitros: "litros" }

export function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return "—"
  const rounded = Math.round(value * 100) / 100
  // A positive but tiny quantity is not zero stock. Keep two visible decimals
  // without silently making the amount disappear. This formatter is display-only.
  if (rounded === 0 && value !== 0) return value > 0 ? "<0.01" : ">-0.01"
  return String(Object.is(rounded, -0) ? 0 : rounded)
}

export function formatStockAmount(value: number, unit: string, language: LanguageCode): string {
  let v = Math.round(value * 1000) / 1000
  if (v === 0 && value !== 0) v = value
  let u = unit
  if (BIGGER[u] && Math.abs(v) >= 1000) {
    v = v / 1000
    u = BIGGER[u]
  }
  const label = u === "unidad" || !unitAbbreviations[u] ? getUnitLabelFor(u, language, v) : unitAbbreviations[u]
  return `${formatQuantity(v)} ${label}`
}
