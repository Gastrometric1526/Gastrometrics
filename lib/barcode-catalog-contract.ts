import type { Unit } from "@/types/ingredient"

export type BarcodeCatalogContext = "ingredients" | "inventory" | "purchase" | "sales" | "pos"
export type CatalogBarcodeIdentity =
  | { kind: "gtin" | "internal"; canonical: string }
  | { kind: "private"; canonical: string; providerId: string; market: string }
export interface BarcodeMatch {
  aliasId: string
  label: string
  ingredientId: string | null
  productId: string | null
  recipeId: string | null
  presentationId: string | null
  /** Physical presentation unit and content fixed at creation; no packaging means null. */
  unit: Unit | null
  content: number | null
  /** Live ingredient base unit (or unidad for a sellable). Never infer mass↔volume. */
  ingredientUnit: Unit | null
  requiresQuantity: boolean
  archived: boolean
  kind: CatalogBarcodeIdentity["kind"]
  canonical: string
}
export type BarcodeResolution = { status: "matched" | "archived" | "unknown" | "ambiguous" | "limit"; matches: BarcodeMatch[]; remaining?: number }
type Scope = { businessId: string | null; context: BarcodeCatalogContext; expectedUserId?:string }
type BarcodeTarget = {ingredientId: string; productId?: never; recipeId?: never} | {productId: string; ingredientId?: never; recipeId?: never} | {recipeId: string; ingredientId?: never; productId?: never}
export type BarcodeLinkDraft = {identity:CatalogBarcodeIdentity;ingredientId:string;presentationId?:string|null;createPresentation?:{label:string;unit:Unit;content:number};providerId?:string}
export type BarcodeCatalogRequest = Scope & (
  | {op:"linkBatch";operationId:string;lines:BarcodeLinkDraft[]}
  | {op:"resolve";identity:CatalogBarcodeIdentity}
  | ({op:"link";identity:CatalogBarcodeIdentity;presentationId?:string|null} & BarcodeTarget)
  | ({op:"ensureInternal"} & BarcodeTarget)
  | {op:"createProvider";operationId:string;name:string}
  | {op:"createPresentation";operationId:string;ingredientId:string;label:string;unit:Unit;content:number}
  | {op:"associateProvider";ingredientId:string;providerId:string}
  | {op:"archiveAlias"|"archivePresentation"|"archiveProvider";id:string}
  | {op:"list";ingredientId?:string;providersOnly?:boolean}
  | {op:"export";table?:BarcodeExportTable;after?:string}
  | {op:"import";snapshot:BarcodeCatalogSnapshot}
)
export type BarcodeExportTable = "providers" | "presentations" | "aliases" | "associations"
export interface BarcodeProviderRow { id:string;name:string;created_at:string;archived_at:string|null }
export interface BarcodePresentationRow { id:string;ingredient_id:string|null;ingredient_key:string;label:string;unit:Unit;content:number;created_at:string;archived_at:string|null }
export interface BarcodeAliasRow { id:string;entity_type:"ingredient"|"product"|"recipe";entity_key:string;ingredient_id:string|null;product_id:string|null;recipe_id:string|null;presentation_id:string|null;presentation_key:string|null;kind:CatalogBarcodeIdentity["kind"];canonical:string;provider_id:string|null;provider_key:string|null;market:string|null;created_at:string;archived_at:string|null }
export interface BarcodeAssociationRow { id:string;ingredient_id:string;provider_id:string;created_at:string }
export interface BarcodeCatalogSnapshot {
  version:1; businessId:string|null; providers:BarcodeProviderRow[]; presentations:BarcodePresentationRow[]; aliases:BarcodeAliasRow[]; associations:BarcodeAssociationRow[]
}
export interface BarcodeSaved { status:"saved"|"archived";id:string;canonical?:string;archived?:boolean }
export interface BarcodePage { rows: Record<string,unknown>[]; next: string | null }
export type BarcodeCatalogResult = BarcodeResolution | BarcodeSaved | BarcodeCatalogSnapshot | BarcodePage | { status:"imported"|"confirmed"; count:number }
