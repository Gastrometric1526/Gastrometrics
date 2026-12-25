import type { BarcodeIdentity } from "@/lib/barcode/identity"
import type { CatalogBarcodeIdentity, BarcodeResolution } from "@/lib/barcode-catalog-contract"
import type { ScannerCandidate, ScannerLine, ScannerLookup } from "@/components/barcode/contextual-scanner"
import { productRef } from "@/lib/products"
import { resolveCatalogBarcode } from "@/lib/storage/barcode-catalog"

export type ScannerSellableRef = { id:string; refId:string; label:string; optionLabel?:string; blocked?:boolean }
export function catalogIdentity(code:BarcodeIdentity):CatalogBarcodeIdentity {
  return code.kind==="private"?{kind:"private",canonical:code.canonical,providerId:code.providerId,market:code.market}:{kind:code.kind,canonical:code.canonical}
}
// Ingredient IDs are never treated as products. The server resolves exact purchased
// product associations (or explicit recipe/product code); the current sale screen decides
// which of those actual sellables are available, including menu variants and sold-out.
export function saleLookup(resolution:BarcodeResolution, available:readonly ScannerSellableRef[]):ScannerLookup {
  if(resolution.status==="limit" || resolution.status==="archived")return {kind:"unavailable",reason:resolution.status}
  if(resolution.status==="unknown")return {kind:"unknown"}
  const ids=new Set(resolution.matches.flatMap(m=>!m.archived?(m.productId?[productRef(m.productId)]:m.recipeId?[m.recipeId]:[]):[]))
  const candidates:ScannerCandidate[]=available.filter(a=>!a.blocked&&ids.has(a.refId)).map(a=>({id:a.id,label:a.label,presentation:a.optionLabel,baseUnit:"unidad",factor:null}))
  if(!candidates.length)return {kind:"unavailable",reason:"scope"}
  return {kind:candidates.length===1?"matched":"ambiguous",candidates}
}
export async function lookupSaleBarcode(code:BarcodeIdentity,businessId:string|null,context:"pos"|"sales",available:readonly ScannerSellableRef[]):Promise<ScannerLookup>{
  const r=await resolveCatalogBarcode({op:"resolve",context,businessId:businessId==="main"?null:businessId,identity:catalogIdentity(code)})
  return saleLookup(r,available)
}
export async function validateSaleScanLines(lines:readonly ScannerLine[],lookup:(id:BarcodeIdentity)=>Promise<ScannerLookup>,active:()=>boolean):Promise<boolean>{
  if(!lines.length||!active())return false
  for(const l of lines){
    // Sold units, not pack quantity in ml or grams. POS quantity is whole sellable.
    if(l.unitMode!=="base"||l.candidate.baseUnit!=="unidad"||l.quantity!==l.baseQuantity||!Number.isSafeInteger(l.baseQuantity)||l.baseQuantity<=0||l.baseQuantity>10000)return false
    const r=await lookup(l.identity)
    if(!active()||!(r.kind==="matched"||r.kind==="ambiguous")||!r.candidates.some(c=>c.id===l.candidate.id))return false
  }
  return active()
}
