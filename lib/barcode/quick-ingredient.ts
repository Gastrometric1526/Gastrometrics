import { categories, presentations, units, type Ingredient, type Unit, type Presentation, type Category } from "@/types/ingredient"
import type { BarcodeIdentity } from "./identity"
import type { BarcodeLinkDraft } from "@/lib/barcode-catalog-contract"
import { catalogIdentity } from "./catalog-scanner-adapter"

export type QuickIngredientInput = {
  name: string; category: Category; unit: Unit | ""; presentation: Presentation;
  content: number; price: number; missingPrice: boolean; supplier: string
}
export function quickIngredientValid(value: QuickIngredientInput): boolean {
  return typeof value.name === "string" && value.name.trim().length > 0 && value.name.trim().length <= 200 &&
    !/[\u0000-\u001f\u007f]/.test(value.name) && typeof value.supplier === "string" && value.supplier.trim().length <= 200 &&
    !/[\u0000-\u001f\u007f]/.test(value.supplier) &&
    categories.includes(value.category) && value.category !== "Sub Receta / produccion (Mise en place)" &&
    units.includes(value.unit as Unit) && presentations.includes(value.presentation) &&
    Number.isFinite(value.content) && value.content >= 0.000001 && value.content <= 1e9 &&
    Number.isFinite(value.price) && (value.missingPrice ? value.price === 0 : value.price > 0 && value.price <= 1e9)
}
/** Zero denotes deliberately missing price, matching the existing "sin precio"
 * workflow; no receipt/retail price is imported from a public catalog. */
export function buildQuickIngredient(value: QuickIngredientInput, id: string, timestamp: string): Ingredient | null {
  if (!id || !quickIngredientValid(value) || !Number.isFinite(Date.parse(timestamp))) return null
  return {
    id, name: value.name.trim(), category: value.category, unit: value.unit as Unit,
    presentation: value.presentation, supplier: value.supplier.trim(), notes: "",
    pricing: { purchasePrice: value.price, netContent: value.content, pricePerUnit: value.price / value.content, lastUpdated: timestamp },
    metadata: { createdAt: timestamp, updatedAt: timestamp, version: 1 },
  }
}
/** Confirmed actual physical package. Variable-weight/code types must be
 * linked without a multiplier. Typed supplier text is never mapped by fuzzy
 * inference to an existing supplier ID. */
export function quickIngredientLink(identity: BarcodeIdentity, ingredient: Ingredient, provider?: { id: string; name: string }): BarcodeLinkDraft | null {
  if (identity.kind === "internal" || !ingredient.id) return null
  if (identity.kind === "private" && (!provider || provider.id !== identity.providerId || ingredient.supplier.trim() !== provider.name.trim())) return null
  const draft: BarcodeLinkDraft = { identity: catalogIdentity(identity), ingredientId: ingredient.id }
  if (!identity.requiresQuantity && ingredient.presentation && Number.isFinite(ingredient.pricing.netContent) && ingredient.pricing.netContent > 0)
    draft.createPresentation = { label: ingredient.presentation, unit: ingredient.unit, content: ingredient.pricing.netContent }
  if (provider && ingredient.supplier.trim() === provider.name.trim()) draft.providerId = provider.id
  return draft
}
