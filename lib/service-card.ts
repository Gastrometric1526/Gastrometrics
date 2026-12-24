import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import type { LanguageCode } from "@/lib/i18n/translations"
import { getRecipeStepLabel } from "@/lib/recipe-step-labels"
import { getMenuTypeLabel } from "@/lib/menu-type-labels"
import { toIsoDate, parseDayMonthYear } from "@/lib/date-format"

export const SERVICE_CARD_TEMPLATES = ["restaurant", "private", "catering"] as const
export type ServiceCardTemplate = typeof SERVICE_CARD_TEMPLATES[number]
export const SERVICE_CARD_FORMATS = ["a6", "a5", "a4-four"] as const
export type ServiceCardFormat = typeof SERVICE_CARD_FORMATS[number]

export const SERVICE_CARD_LIMITS = {
  table: 40, service: 50, menu: 100, restrictions: 220, notes: 1200, row: 420, rows: 80,
} as const

export interface ServiceCardRow {
  id: string
  label: string
  quantity: string
  quantityFromPax: boolean
  /** One shared choice group; the actual alternative and counts are not inferred. */
  choice: boolean
  called: boolean
  sent: boolean
  dispatchTime: string
}
export interface ServiceCardDraft {
  template: ServiceCardTemplate
  format: ServiceCardFormat
  tableOrEvent: string
  pax: string
  date: string
  serviceName: string
  arrival: string
  seated: string
  exit: string
  menuName: string
  restrictions: string
  notes: string
  rows: ServiceCardRow[]
}

const validPax = (s: string) => s === "" || /^\d{1,4}$/.test(s) && Number(s) > 0
const validQuantity = (s: string) => s === "" || /^\d{1,4}(?:\.\d{1,2})?$/.test(s)
const validTime = (s: string) => s === "" || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)
const validDate = (s: string) => {
  if (s === "") return true
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  return !!m && parseDayMonthYear(m[3] + "/" + m[2] + "/" + m[1]) === s
}
function numberText(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? String(value) : ""
}

export function newServiceCardRow(id: string, pax = "", label = "", quantity = pax, quantityFromPax = true, choice = false): ServiceCardRow {
  return { id, label, quantity, quantityFromPax, choice, called: false, sent: false, dispatchTime: "" }
}

/** A card is a local working copy. It never writes to the original menu, recipes, POS, or inventory. */
export function createServiceCardDraft(
  menu: Menu | null = null,
  recipes: readonly Pick<Recipe, "id" | "name">[] = [],
  language: LanguageCode = "es",
  today = toIsoDate(new Date()),
): ServiceCardDraft {
  const planned = numberText(menu?.plannedServings)
  const pax = validPax(planned) ? planned : ""
  const rows: ServiceCardRow[] = []
  if (menu) {
    const byId = new Map(recipes.map((recipe) => [recipe.id, recipe.name]))
    const labelOf = (item: Menu["items"][number]) => item.label?.trim() || byId.get(item.recipeId) || ""
    const enabled = menu.items.filter((item) => item.enabled)
    const used = new Set<string>()
    const addRow = (item: Menu["items"][number], prefix = "") => {
      const explicitQuantity = numberText(item.plannedQuantity)
      const label = [prefix, labelOf(item)].filter(Boolean).join(" · ")
      rows.push(newServiceCardRow("item-" + item.id, pax, label, explicitQuantity || pax, !explicitQuantity))
      used.add(item.id)
    }
    for (const step of [...menu.steps].sort((a, b) => a.order - b.order)) {
      const items = enabled.filter((item) => item.stepId === step.id)
      if (!items.length) continue
      const stepLabel = getRecipeStepLabel(step.name, language)
      if (step.choice === "one" && items.length > 1) {
        // This is a single course for PAX, NOT one/N each and NOT actual selections.
        const alternatives = items.map(labelOf).filter(Boolean).join(" / ")
        const label = [stepLabel, alternatives].filter(Boolean).join(" · ")
        rows.push(newServiceCardRow("choice-" + step.id, pax, label, pax, true, true))
        items.forEach((item) => used.add(item.id))
      } else {
        items.forEach((item) => addRow(item, stepLabel))
      }
    }
    // Preserve enabled legacy items without a matching step; never invent their names.
    enabled.filter((item) => !used.has(item.id)).forEach((item) => addRow(item))
  }
  if (!rows.length) for (let i = 1; i <= 3; i++) rows.push(newServiceCardRow("blank-" + i, pax))
  return {
    template: menu?.menuType === "Catering" ? "catering" : menu?.menuType === "Evento especial" ? "private" : "restaurant",
    format: "a6", tableOrEvent: "", pax,
    date: menu?.serviceDate || today,
    serviceName: menu?.menuType ? getMenuTypeLabel(menu.menuType, language) : "",
    arrival: "", seated: "", exit: "", menuName: menu?.name ?? "",
    restrictions: "", notes: "", rows,
  }
}

/** Changing PAX updates only estimates that still follow PAX; manual quantities stay intact. */
export function withServiceCardPax(draft: ServiceCardDraft, pax: string): ServiceCardDraft {
  return { ...draft, pax, rows: draft.rows.map((row) => row.quantityFromPax ? { ...row, quantity: pax } : row) }
}
export function updateServiceCardRow(draft: ServiceCardDraft, id: string, change: Partial<Omit<ServiceCardRow, "id">>): ServiceCardDraft {
  return { ...draft, rows: draft.rows.map((row) => row.id === id ? { ...row, ...change, ...(change.quantity !== undefined ? { quantityFromPax: false } : {}) } : row) }
}
export function moveServiceCardRow(draft: ServiceCardDraft, index: number, direction: -1 | 1): ServiceCardDraft {
  if (index < 0 || index >= draft.rows.length || index + direction < 0 || index + direction >= draft.rows.length) return draft
  const rows = [...draft.rows]
  ;[rows[index], rows[index + direction]] = [rows[index + direction], rows[index]]
  return { ...draft, rows }
}

export type ServiceCardValidation = "fields" | "rows" | null
export function validateServiceCard(draft: ServiceCardDraft): ServiceCardValidation {
  const limits = SERVICE_CARD_LIMITS
  if (!SERVICE_CARD_TEMPLATES.includes(draft.template) || !SERVICE_CARD_FORMATS.includes(draft.format) || !validPax(draft.pax)
    || !validDate(draft.date) || ![draft.arrival, draft.seated, draft.exit].every(validTime)
    || draft.tableOrEvent.length > limits.table || draft.serviceName.length > limits.service
    || draft.menuName.length > limits.menu || draft.restrictions.length > limits.restrictions || draft.notes.length > limits.notes) return "fields"
  if (draft.rows.length > limits.rows || draft.rows.some((row) => row.label.length > limits.row || !validQuantity(row.quantity) || !validTime(row.dispatchTime))) return "rows"
  return null
}
