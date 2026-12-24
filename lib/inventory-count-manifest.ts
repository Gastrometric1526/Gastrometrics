import type { Ingredient } from "@/types/ingredient"
import { getPackageContent } from "@/lib/beverage"
import type { CountResult, CountMatch } from "@/lib/inventory-import"

export const COUNT_SHEET_PREFIX = "GMCOUNT:"
export type CountManifestRow = { id: string; code: string; unit: Ingredient["unit"]; presentation?: Ingredient["presentation"]; packageContent: number; factor: number }
export const countRowCode = (index: number) => `R${String(index + 1).padStart(5, "0")}`
export function createCountManifestRows(ingredients: readonly Ingredient[], mode: "base" | "pack"): CountManifestRow[] {
  return ingredients.map((i, index) => {
    const content = getPackageContent(i)
    return { id: i.id, code: countRowCode(index), unit: i.unit, ...(i.presentation ? { presentation: i.presentation } : {}),
      packageContent: Number.isFinite(content) && content > 0 ? content : 0,
      factor: mode === "pack" && i.presentation && Number.isFinite(content) && content > 0 ? content : 1 }
  })
}
export function countSheetId(input: string): string | null {
  const match = input.trim().match(/^(?:GMCOUNT:)?([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i)
  return match?.[1].toLowerCase() ?? null
}
export function validateManifestRows(value: unknown): CountManifestRow[] {
  if (!Array.isArray(value) || !value.length || value.length > 20000) throw new Error("manifest-invalid")
  const ids = new Set<string>()
  const rows = value.map((r, index) => {
    if (!r || typeof r.id !== "string" || !r.id || ids.has(r.id) || r.code !== countRowCode(index) ||
      typeof r.unit !== "string" || !Number.isFinite(r.packageContent) || r.packageContent < 0 ||
      !Number.isFinite(r.factor) || r.factor <= 0 || (r.factor !== 1 && r.factor !== r.packageContent)) throw new Error("manifest-invalid")
    ids.add(r.id)
    return r as CountManifestRow
  })
  return rows
}
/** Never infer from printed unit/pack sizes or sheet header. Only exact row code
 * and a lone numeric amount are candidates. Ambiguous handwriting requires entry. */
export function manifestCountProposals(text: string, rows: CountManifestRow[], current: Ingredient[]): CountResult {
  const byCode = new Map(rows.map(r => [r.code,r]))
  const byId = new Map(current.map(i => [i.id,i]))
  const found = new Map<string, CountMatch>()
  const rejected = new Set<string>()
  const issues: CountResult["issues"] = []
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(R\d{5})\s*(?:[|:=]\s*|\s+)(\d+(?:[.,]\d+)?)$/i)
    if (!m) { if (/^R\d{5}\s*[|:=]\s*\S+/i.test(line.trim())) issues.push({line,reason:"invalid_quantity"}); continue }
    const row = byCode.get(m[1].toUpperCase())
    if (!row) { issues.push({line,reason:"unmatched"}); continue }
    const i = byId.get(row.id)
    if (rejected.has(row.id)) continue
    if (found.has(row.id)) { found.delete(row.id); rejected.add(row.id); issues.push({line, reason:"duplicate"}); continue }
    if (!i || !manifestRowMatches(row,i)) { issues.push({line,reason:i?"changed_unit":"out_of_scope"}); continue }
    const quantity = Number(m[2].replace(",",".")) * row.factor
    if (!Number.isFinite(quantity) || quantity < 0) { issues.push({line,reason:"invalid_quantity"}); continue }
    found.set(row.id,{ingredientId:i.id,ingredientName:i.name,line,quantity,unit:i.unit,presentation:i.presentation,packageContent:getPackageContent(i)})
  }
  return {matched:[...found.values()],issues,unmatched:issues.map(i=>i.line)}
}
export function manifestRowMatches(row: CountManifestRow, i: Ingredient): boolean {
  const n = getPackageContent(i)
  return row.id === i.id && row.unit === i.unit && row.presentation === i.presentation &&
    row.packageContent === (Number.isFinite(n) && n > 0 ? n : 0)
}
export async function decodeCountSheetQr(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file)
  try {
    const factor = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1,Math.round(bitmap.width*factor))
    canvas.height = Math.max(1,Math.round(bitmap.height*factor))
    const ctx = canvas.getContext("2d",{willReadFrequently:true})
    if (!ctx) return null
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    const { default: jsQR } = await import("jsqr")
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height)
    return countSheetId(jsQR(pixels.data,pixels.width,pixels.height)?.data ?? "")
  } finally { bitmap.close() }
}
