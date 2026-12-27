import type { BarcodeProviderRow } from "@/lib/barcode-catalog-contract"
import { DEFAULT_SUPPLIER_NAMES } from "@/lib/i18n/default-supplier"
import type { Ingredient } from "@/types/ingredient"

// A supplier name is not fuzzy product matching: keep accents and punctuation, which
// can identify different suppliers, and compare only case/spacing/Unicode equivalents.
export const supplierIdentityKey = (name: string) => name.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase()
const defaults = new Set(Object.values(DEFAULT_SUPPLIER_NAMES).map(supplierIdentityKey))
const validName = (name: string) => name.length > 0 && name.length <= 200 && !/[\x00-\x1f\x7f]/u.test(name)

export type IngredientProviderOption = {
  value: string
  label: string
  source: "ingredients" | "catalog"
  name: string
  providerId?: string
}

/** Only consume the ingredient list already loaded for this authorized business.
 * Existing canonical IDs win over name-only options; ambiguous historical IDs are
 * preserved separately, never auto-merged. Selecting a name stages, not writes. */
export function ingredientProviderOptions(ingredients: readonly Pick<Ingredient, "supplier">[], providers: readonly BarcodeProviderRow[]): IngredientProviderOption[] {
  const names = new Map<string, string>()
  for (const ingredient of ingredients) {
    const name = typeof ingredient.supplier === "string" ? ingredient.supplier.trim() : ""
    const key = supplierIdentityKey(name)
    if (!validName(name) || !key || defaults.has(key)) continue
    const previous = names.get(key)
    // Stable across ordering/reloads and concurrent readers of the same catalog.
    if (!previous || name < previous) names.set(key, name)
  }
  const active = providers.filter(p => typeof p?.id === "string" && typeof p.name === "string" && !p.archived_at && validName(p.name.trim()))
  const canonical = new Map<string, BarcodeProviderRow[]>()
  for (const p of active) {
    const key = supplierIdentityKey(p.name)
    const rows = canonical.get(key) ?? []
    if (!rows.some(row => row.id === p.id)) rows.push(p)
    canonical.set(key, rows)
  }
  const options: IngredientProviderOption[] = []
  for (const [key, name] of names) {
    if (!canonical.has(key)) options.push({value: `name:${key}`, label: name, name, source: "ingredients"})
  }
  for (const [key, rows] of canonical) {
    const source = names.has(key) ? "ingredients" : "catalog"
    for (const p of rows) {
      // Legacy duplicate names may carry different private barcode aliases: IDs
      // remain explicit options, rather than silently reassigning an association.
      options.push({value: `id:${p.id}`, label: rows.length === 1 ? p.name : `${p.name} · ${p.id}`, name: p.name, providerId: p.id, source})
    }
  }
  return options.sort((a,b) => a.source.localeCompare(b.source) || a.label.localeCompare(b.label) || a.value.localeCompare(b.value))
}

/** Deterministic scoped UUID gives the existing idempotent createProvider RPC a
 * stable operation identity, even across tabs/team members. No supplier data is
 * transmitted outside the already authorized barcode catalog endpoint. */
export async function ingredientProviderOperationId(userId: string, businessId: string | null, name: string): Promise<string> {
  const scope = businessId && businessId !== "main" ? ["business", businessId] : ["personal", userId]
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(["gm-ingredient-supplier-v1", scope, supplierIdentityKey(name)])))).slice(0,16)
  bytes[6] = (bytes[6] & 15) | 0x80 // RFC 9562 custom UUID version, deterministic input
  bytes[8] = (bytes[8] & 63) | 0x80
  const hex = Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("")
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}
