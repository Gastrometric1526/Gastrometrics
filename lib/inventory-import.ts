/** Inventory count parsing is deliberately stricter than a recipe import.
 * A missing amount is not a zero, and an incompatible unit is never silently
 * interpreted as the catalogue unit. This module never writes stock.
 */
import { presentations, units as canonicalUnits, type Ingredient, type Presentation, type Unit } from "@/types/ingredient"
import { getPresentationLabel, getUnitLabel } from "@/lib/ingredient-labels"
import type { LanguageCode } from "@/lib/i18n/translations"
import { stripAccents } from "@/lib/recipe-import/parse-recipe"
import { UNIT_BASE, rankMatches } from "@/lib/recipe-import/match-ingredients"
import { getPackageContent } from "@/lib/beverage"

export interface CountMatch {
  ingredientId: string
  ingredientName: string
  line: string
  quantity: number // in the ingredient's unit, never in packages
  unit: Unit
  presentation: Ingredient["presentation"]
  packageContent: number
}
export type CountIssueReason = "invalid_quantity" | "unmatched" | "ambiguous" | "incompatible_unit" | "duplicate" | "already_counted" | "out_of_scope" | "changed_unit"
export interface CountIssue { line: string; reason: CountIssueReason; candidates?: string[] }
export interface CountResult {
  matched: CountMatch[]
  unmatched: string[] // preserved for callers and diagnostics
  issues: CountIssue[]
}

const SKIP = /^(total|subtotal|fecha|date|dato|responsable|firma|signature|hoja|page|inventario|inventory|conteo|count|lager|estoque|库存)\b/i
const norm = (v: string) => stripAccents(v.toLowerCase().normalize("NFKC")).trim().replace(/\s+/g, " ")
const exactName = (v: string) => norm(v).replace(/[^\p{L}\p{N}]+/gu, " ").trim()
const units: Record<string, { unit: Unit; factor: number }> = {}
function add(unit: Unit, factor: number, labels: string) {
  for (const label of labels.split("|")) units[norm(label)] = { unit, factor }
}
add("gramos", 1, "g|gr|grs|gramo|gramos|gram|grams|gramme|grammes|grama|gramas|克|公克")
add("gramos", 0.001, "mg")
add("kilogramos", 1, "kg|kgs|kilo|kilos|kilogramo|kilogramos|kilogram|kilograms|kilogramme|kilogrammes|quilo|quilos|千克|公斤")
add("onzas", 1, "oz|onza|onzas|ounce|ounces")
add("libras", 1, "lb|lbs|libra|libras|pound|pounds")
add("mililitros", 1, "ml|mililitro|mililitros|milliliter|milliliters|millilitre|millilitres|cc|cm3|毫升")
add("mililitros", 10, "cl")
add("mililitros", 100, "dl")
add("litros", 1, "l|lt|lts|litro|litros|liter|liters|litre|litres|升|公升")
add("onzas líquidas", 1, "fl oz|fl. oz|onza líquida|onzas líquidas|fluid ounce|fluid ounces")
add("galones", 1, "gal|galón|galones|gallon|gallons")
add("unidad", 1, "un|u|ud|uds|und|unds|unidad|unidades|unit|units|piece|pieces|pc|pcs|pza|pzas|pieza|piezas|stk|styk|unité|unités|unidade|unidades|ea|each|个")

// Container names have no universal volume/weight. Only the ingredient's
// configured presentation and physical (pre-waste) content can supply it.
const packages: Record<string, Presentation> = {}
function pack(presentation: Presentation, labels: string) {
  for (const label of [presentation, ...labels.split("|")]) packages[norm(label)] = presentation
}
pack("Lata", "latas|can|cans|tin|tins|dåse|dåser|boîte|boîtes|罐")
pack("Botella", "botellas|bottle|bottles|flaske|flasker|bouteille|bouteilles|garrafa|garrafas|瓶")
pack("Frasco", "frascos|jar|jars|glas|pot|pots")
pack("Caja", "cajas|box|boxes|kasse|kasser|carton|cartons|caixa|caixas|箱")
pack("Bolsa", "bolsas|bag|bags|pose|poser|sac|sacs|sacola|sacolas|袋")
pack("Bote", "botes")
pack("Paquete", "paquetes|package|packages|pack|packs|pakke|pakker|paquet|paquets|pacote|pacotes|包")
pack("Envase plástico", "envases plásticos|plastic container|plastic containers")
pack("Saco", "sacos|sack|sacks|sæk|sække")
pack("Tarrina", "tarrinas|tub|tubs")
pack("Tetra Pak", "tetra paks")
pack("Ampolla", "ampollas|ampoule|ampoules")
pack("Sobre", "sobres|sachet|sachets")

// No ranges, signs, mixed separators, annotations or extra numbers. A malformed
// number such as -2, 1/0, 3-5 or 2x5 is not a recipe quantity to be guessed.
const numberPattern = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|[.,]\d+)`
function parseNumber(token: string): number | null {
  const match = token.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/)
  if (match) {
    const n = Number(match[1] || 0) + Number(match[2]) / Number(match[3])
    return Number.isFinite(n) ? n : null
  }
  const value = Number(token.replace(",", "."))
  return Number.isFinite(value) && value >= 0 ? value : null
}

type ParsedCount = { name: string; quantity: number; unit: string; amountFirst: boolean }
function parseCount(line: string, language: string): ParsedCount[] {
  if (/[|\t;]/.test(line)) {
    const cells = line.split(/[|\t;]/).map(c => c.trim())
    while (cells.length > 3 && !cells.at(-1)) cells.pop()
    if (cells.length < 2 || cells.length > 3 || !cells[0] || !new RegExp(`^${numberPattern}$`).test(cells[1])) return []
    const quantity = parseNumber(cells[1])
    return quantity === null ? [] : [{ name: cells[0], quantity, unit: cells[2] || "", amountFirst: false }]
  }
  // Simple comma-delimited CSV (decimal point); quoted or ambiguous fields
  // are intentionally not guessed. Decimal commas remain valid in text rows.
  const csv = line.match(/^([^,]+),\s*(\d+(?:\.\d+)?)(?:,\s*([^,]+))?$/)
  if (csv && /\p{L}/u.test(csv[1])) {
    const quantity = parseNumber(csv[2])
    if (quantity !== null) return [{ name: csv[1].trim(), quantity, unit: csv[3]?.trim() || "", amountFirst: false }]
  }
  const clean = line.trim()
    .replace(/[\t|;]+/g, " ")
    .replace(/\.{2,}/g, " ")
    .replace(/\s*:\s*/g, " ")
    .replace(/([\p{Script=Han}])(\d)/gu, "$1 $2")
    .replace(/\s+/g, " ").trim()
  const trailing = clean.match(new RegExp(`^(.+?)\\s+(${numberPattern})(?:\\s*([^\\d]+))?$`, "u"))
  if (trailing && /\p{L}/u.test(trailing[1]) && !/\d/.test(trailing[1]) && !/[-–—+]$/.test(trailing[1].trim())) {
    const quantity = parseNumber(trailing[2])
    if (quantity !== null) return [{ name: trailing[1], quantity, unit: (trailing[3] || "").trim(), amountFirst: false }]
    return []
  }
  const leading = clean.match(new RegExp(`^(${numberPattern})\\s*([\\p{L}].*)$`, "u"))
  if (!leading || /\d/.test(leading[2])) return []
  const quantity = parseNumber(leading[1])
  if (quantity === null) return []
  const rest = leading[2].trim()
  const options: ParsedCount[] = [{ name: rest, quantity, unit: "", amountFirst: true }]
  // Try known complete unit/presentation prefixes, longest first.
  const labels = [...Object.keys(units), ...Object.keys(packages),
    ...presentations.map(p => norm(getPresentationLabel(p, language as LanguageCode))),
    ...canonicalUnits.map(u => norm(getUnitLabel(u, language as LanguageCode)))]
  for (const unit of labels.sort((a, b) => b.length - a.length)) {
    if (norm(rest).startsWith(unit + " ")) {
      const name = rest.slice(unit.length).trim().replace(/^(?:de|of|du|des|af)\s+/i, "")
      if (name) options.push({ name, quantity, unit, amountFirst: true })
      break
    }
  }
  return options
}

function convert(parsed: ParsedCount, ingredient: Ingredient, language: string): number | null {
  if (!UNIT_BASE[ingredient.unit]) return null
  if (!parsed.unit) return parsed.quantity // explicitly documented: no unit = catalogue unit
  const label = norm(parsed.unit).replace(/\.$/, "")
  // Prefer an exact localized UI label over an alias from a different
  // language ("boîte" means Box in our French UI; "Tub" means Bote in English).
  const localizedPackages = presentations.filter(p => norm(getPresentationLabel(p, language as LanguageCode)) === label)
  if (localizedPackages.length > 1 || localizedPackages[0] === "Granel") return null
  const p = localizedPackages[0] ?? packages[label]
  if (p) {
    const content = getPackageContent(ingredient)
    if (ingredient.presentation !== p || !Number.isFinite(content) || content <= 0) return null
    const quantity = parsed.quantity * content
    return Number.isFinite(quantity) ? quantity : null
  }
  const localizedUnits = canonicalUnits.filter(u => norm(getUnitLabel(u, language as LanguageCode)) === label)
  if (localizedUnits.length > 1) return null
  const unit = localizedUnits.length ? { unit: localizedUnits[0], factor: 1 } : units[label]
  if (!unit) return null
  const source = UNIT_BASE[unit.unit], target = UNIT_BASE[ingredient.unit]
  if (source.dimension !== target.dimension) return null
  const quantity = parsed.quantity * unit.factor * source.factor / target.factor
  return Number.isFinite(quantity) ? quantity : null
}

export function matchCountLines(text: string, ingredients: Ingredient[], language = "es"): CountResult {
  const issues: CountIssue[] = []
  const rowsById = new Map<string, { line: string; ingredient: Ingredient; quantity: number | null }[]>()
  const exactIndex = new Map<string, Ingredient[]>()
  for (const ingredient of ingredients) {
    const name = exactName(ingredient.name)
    const bucket = exactIndex.get(name)
    if (bucket) bucket.push(ingredient)
    else exactIndex.set(name, [ingredient])
  }
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim()
    if (!line || !/\d/.test(line) || SKIP.test(line)) continue
    const parsed = parseCount(line, language)
    if (!parsed.length) { issues.push({ line, reason: "invalid_quantity" }); continue }
    const exact = parsed.flatMap((p) => (exactIndex.get(exactName(p.name)) ?? []).map(ingredient => ({ ingredient, p })))
    let choices = exact
    if (!choices.length) {
      // Only a unique, strong candidate. Prefix-only names in quantity-first
      // rows with an unknown unit are particularly unsafe, so require exact names.
      choices = parsed.filter(p => !p.amountFirst || !!p.unit)
        .flatMap(p => rankMatches(p.name, ingredients, language, ingredients.length, 0.6).map(r => ({ ...r, p })))
        .sort((a,b) => b.score - a.score)
        .filter((r, _, all) => all[0].score >= 0.85 && r.score >= all[0].score - 0.12)
    }
    const candidateIds = new Set(choices.map(c => c.ingredient.id))
    if (candidateIds.size > 1 || choices.length > 1) {
      issues.push({ line, reason: "ambiguous", candidates: [...new Set(choices.map(c => c.ingredient.name))] }); continue
    }
    if (!choices.length) { issues.push({ line, reason: "unmatched" }); continue }
    const { ingredient, p } = choices[0]
    const quantity = convert(p, ingredient, language)
    const rows = rowsById.get(ingredient.id) || []
    rows.push({ line, ingredient, quantity })
    rowsById.set(ingredient.id, rows)
  }
  const matched: CountMatch[] = []
  for (const [ingredientId, rows] of rowsById) {
    for (const { line, ingredient, quantity } of rows) {
      if (rows.length > 1) issues.push({ line, reason: "duplicate", candidates: [ingredient.name] })
      else if (quantity === null) issues.push({ line, reason: "incompatible_unit", candidates: [ingredient.name] })
      else matched.push({ ingredientId, ingredientName: ingredient.name, line, quantity, unit: ingredient.unit, presentation: ingredient.presentation, packageContent: getPackageContent(ingredient) })
    }
  }
  return { matched, issues, unmatched: issues.map(i => i.line) }
}

/** Only the selected business and existing station. A missing station is not global. */
export function scopeCountIngredients<T extends Ingredient>(ingredients: T[], businessId: string | null | undefined, division: string, stations: { id: string; productIds: string[] }[], menu?: { id: string; ids: ReadonlySet<string>; complete: boolean }): T[] {
  const station = division.startsWith("station:") ? stations.find(s => s.id === division.slice(8)) : undefined
  const stationIds = division.startsWith("station:") ? new Set(station?.productIds ?? []) : null
  if (division.startsWith("menu:") && (!menu?.complete || menu.id !== division.slice(5))) return []
  const menuIds = division.startsWith("menu:") ? menu!.ids : null
  return ingredients.filter(i => (!menuIds || menuIds.has(i.id)) && (!i.businessId || i.businessId === (businessId || "main")) && (!stationIds || stationIds.has(i.id)))
}

/** Confirm against current draft; never overwrite a person's typed or cleared amount. */
export function reviewCountMatches(result: CountResult, scoped: (Ingredient & { counted?: boolean; countTouched?: boolean })[], draftIds: readonly string[]): CountResult {
  const byId = new Map(scoped.map(i => [i.id, i]))
  const draft = new Set(draftIds)
  const issues = [...result.issues]
  const matched = result.matched.filter(m => {
    const i = byId.get(m.ingredientId)
    const reason = !i ? "out_of_scope" : (i.unit !== m.unit || i.presentation !== m.presentation || getPackageContent(i) !== m.packageContent) ? "changed_unit" : i.counted || i.countTouched || draft.has(i.id) ? "already_counted" : null
    if (reason) issues.push({ line: m.line, reason, candidates: [m.ingredientName] })
    return !reason
  })
  return { matched, issues, unmatched: issues.map(i => i.line) }
}

/** Rows of a spreadsheet → lines "Harina | 25 | kg". */
export function sheetRowsToLines(rows: unknown[][]): string {
  return rows
    .map(r => r.map(c => String(c ?? "").trim()).join(" | "))
    .filter(Boolean)
    .join("\n")
}
