import { physicalUnitFactor } from "@/lib/barcode/presentation"
import type { BarcodeIdentity } from "@/lib/barcode/identity"
import type { BarcodeMatch, BarcodeResolution, CatalogBarcodeIdentity } from "@/lib/barcode-catalog-contract"
import type { ScannerCandidate, ScannerLine, ScannerLookup } from "@/components/barcode/contextual-scanner"
import type { Ingredient } from "@/types/ingredient"

export type CountRow = Ingredient & {quantity:number;calculatedQuantity?:number;counted?:boolean;countTouched?:boolean}
export function catalogIdentity(code:BarcodeIdentity):CatalogBarcodeIdentity{
  return code.kind==="private"?{kind:code.kind,canonical:code.canonical,providerId:code.providerId,market:code.market}:{kind:code.kind,canonical:code.canonical}
}
export const countFingerprint = (row:CountRow,raw?:string) => JSON.stringify([row.id,row.unit,!!row.counted,!!row.countTouched,row.counted?row.quantity:null,raw??null])
const bindingVersion = (m:BarcodeMatch) => JSON.stringify([m.aliasId,m.ingredientId,m.presentationId,m.unit,m.content,m.ingredientUnit,m.requiresQuantity,m.archived])
export function inventoryBarcodeCandidate(match:BarcodeMatch,row:CountRow,raw:string|undefined,unitLabel:(unit:string)=>string):ScannerCandidate|null{
  if(match.archived||!match.ingredientId||match.ingredientId!==row.id||match.ingredientUnit!==row.unit||match.productId||match.recipeId)return null
  const factor=!match.requiresQuantity&&match.presentationId&&match.unit&&typeof match.content==="number"&&match.content>0?physicalUnitFactor(match.unit,row.unit):null
  const converted=factor!==null&&match.content!==null?factor*match.content:null
  const count=Number.isFinite(row.quantity)&&row.quantity>=0&&row.counted?row.quantity:null
  const touched=!!row.counted||!!row.countTouched||raw!==undefined
  return {id:row.id,label:row.name,baseUnit:unitLabel(row.unit),baseUnitKey:row.unit,factor:converted!==null&&Number.isFinite(converted)&&converted>0?converted:null,bindingId:match.aliasId,bindingVersion:bindingVersion(match),...(match.presentationId?{presentationId:match.presentationId}:{}),...(match.content&&match.unit?{presentation:`${match.content} ${unitLabel(match.unit)}`}:{}),...(touched?{existingDraft:{quantity:count,fingerprint:countFingerprint(row,raw)}}:{})}
}
export function countLookup(result:BarcodeResolution,rows:ReadonlyMap<string,CountRow>,drafts:Readonly<Record<string,string>>,unitLabel:(unit:string)=>string):ScannerLookup{
  if(result.status==="archived"||result.status==="limit")return {kind:"unavailable",reason:result.status}
  if(result.status==="unknown")return {kind:"unknown"}
  const candidates=result.matches.flatMap(m=>{const row=m.ingredientId?rows.get(m.ingredientId):undefined;const candidate=row?inventoryBarcodeCandidate(m,row,drafts[row.id],unitLabel):null;return candidate?[candidate]:[]})
  if(!candidates.length)return {kind:"unavailable",reason:"scope"}
  return {kind:result.status==="ambiguous"||candidates.length>1?"ambiguous":"matched",candidates}
}
export function verifyCountLine(line:ScannerLine,row:CountRow,raw:string|undefined):boolean{
  const c=line.candidate
  if(c.id!==row.id||c.baseUnitKey!==row.unit||!c.bindingId||!c.bindingVersion)return false
  if(!Number.isFinite(line.quantity)||line.quantity<0||!Number.isFinite(line.baseQuantity)||line.baseQuantity<0||line.baseQuantity>1e12)return false
  if(line.unitMode==="presentation"&&(line.identity.requiresQuantity||!c.factor||!Number.isFinite(c.factor)||c.factor<=0))return false
  const expected=line.quantity*(line.unitMode==="presentation"?c.factor!:1)
  if(expected!==line.baseQuantity)return false
  const touched=!!row.counted||!!row.countTouched||raw!==undefined
  if(touched&&(!c.existingDraft||c.existingDraft.fingerprint!==countFingerprint(row,raw)||(line.countDisposition!=="replace"&&line.countDisposition!=="add")))return false
  if(!touched&&c.existingDraft)return false
  if(line.countDisposition==="add"&&c.existingDraft&&(c.existingDraft.quantity===null||line.baseQuantity<c.existingDraft.quantity))return false
  return true
}
export function verifyCountBinding(expected:ScannerCandidate,identity:BarcodeIdentity,current:BarcodeResolution,liveRow:CountRow,raw:string|undefined,unitLabel:(unit:string)=>string):boolean{
  if(current.status!=="matched"&&current.status!=="ambiguous")return false
  const exact=current.matches.find(m=>m.aliasId===expected.bindingId&&m.kind===identity.kind&&m.canonical===identity.canonical)
  if(!exact)return false
  const next=inventoryBarcodeCandidate(exact,liveRow,raw,unitLabel)
  return !!next&&next.bindingVersion===expected.bindingVersion&&next.id===expected.id&&next.baseUnitKey===expected.baseUnitKey&&next.factor===expected.factor&&next.existingDraft?.fingerprint===expected.existingDraft?.fingerprint
}
