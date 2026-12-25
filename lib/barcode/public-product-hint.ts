import { gtinScope, validGTIN } from "./identity"

/** Public ODbL catalog values are a transient hint, not an ingredient record.
 * The application does not persist responses, images, attribution metadata,
 * supplier/price/inventory or a joined public/private product database. */
export type PublicProductHint = {
  source: "open-food-facts"
  code: string
  name: string | null
  brand: string | null
  quantityLabel: string | null
  content: { amount: number; unit: "gramos" | "mililitros" } | null
}
export type ProductHintResult =
  | { status: "found"; hint: PublicProductHint }
  | { status: "not_found" | "disabled" | "unavailable" | "limited" | "already_linked" }

export const PUBLIC_PRODUCT_SOURCE = "https://world.openfoodfacts.org/"
export const PUBLIC_PRODUCT_LICENSE = "https://opendatacommons.org/licenses/odbl/1-0/"
const FIELD_LIST = "code,product_name,brands,quantity,product_quantity,product_quantity_unit,obsolete"

/** Only global, fixed-quantity GTINs. Never send private/restricted codes,
 * GS1 lot/expiry details, arbitrary text, QR URLs or variable-weight labels. */
export function publicLookupCode(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{14}$/.test(value) || !validGTIN(value) ||
      gtinScope(value) !== "global" || value.startsWith("9")) return null
  // OFF uses EAN-13-normalized codes (zero-padding UPC/EAN-8); do not discard
  // the nonzero packaging indicator of an actual GTIN-14.
  return value.startsWith("0") ? value.slice(1) : value
}
const boundedText = (value: unknown, length = 200): string | null =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, length) || null : null

/** Verify the returned identifier exactly, allowing equivalent zero padding.
 * Only explicit normalized g/ml amounts are usable. The label remains visible
 * for multi-packs and must be checked against the actual physical package. */
export function parsePublicProductHint(input: unknown, canonical: string): ProductHintResult {
  if (!publicLookupCode(canonical) || !input || typeof input !== "object") return { status: "unavailable" }
  const envelope = input as Record<string, unknown>
  if (envelope.status === 0 || envelope.status === "not_found") return { status: "not_found" }
  if (!envelope.product || typeof envelope.product !== "object" || Array.isArray(envelope.product)) return { status: "unavailable" }
  const p = envelope.product as Record<string, unknown>
  const codes = [p.code, envelope.code].filter(v => v !== undefined)
  if (codes.length === 0 || codes.some(v => typeof v !== "string" || !validGTIN(v) || v.padStart(14, "0") !== canonical)) return { status: "unavailable" }
  if (p.obsolete === true || p.obsolete === 1 || p.obsolete === "1") return { status: "not_found" }
  const name = boundedText(p.product_name)
  const brand = boundedText(p.brands)
  const quantityLabel = boundedText(p.quantity, 100)
  const unit = p.product_quantity_unit === "g" ? "gramos" : p.product_quantity_unit === "ml" ? "mililitros" : null
  const raw = p.product_quantity
  const amount = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN
  const content = unit && quantityLabel && Number.isFinite(amount) && amount >= 0.000001 && amount <= 1e9 ? { amount, unit } as const : null
  if (!name && !brand && !quantityLabel && !content) return { status: "not_found" }
  return { status: "found", hint: { source: "open-food-facts", code: canonical, name, brand, quantityLabel, content } }
}

export function publicProductUrl(canonical: string): URL | null {
  const code = publicLookupCode(canonical)
  if (!code) return null
  const url = new URL(`https://world.openfoodfacts.org/api/v3.6/product/${code}.json`)
  url.searchParams.set("fields", FIELD_LIST)
  return url
}
