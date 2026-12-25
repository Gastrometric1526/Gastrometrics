import type { ScannerAdapter,ScannerCandidate,ScannerLookup,ScannerLine } from "@/components/barcode/contextual-scanner"
import type { BarcodeIdentity,PrivateCodeContext } from "@/lib/barcode/identity"
import type { BarcodeMatch,BarcodeResolution } from "@/lib/barcode-catalog-contract"
import { physicalUnitFactor } from "@/lib/barcode/presentation"
import { resolveCatalogBarcode } from "@/lib/storage/barcode-catalog"
import { catalogIdentity } from "@/lib/barcode-sale-adapter"
export type StagedReceiptScan={ingredientId:string;quantity:number;unit:string;package?:{presentationId:string;packageQuantity:number;packageContent:number;packageUnit:string}}
type IngredientRef={id:string;name:string;unit:string}
const candidateFor=(m:BarcodeMatch,ingredient:IngredientRef,unitLabel:(unit:string)=>string=(unit)=>unit):ScannerCandidate=>{
 const f=m.unit?physicalUnitFactor(m.unit,ingredient.unit):null
 const factor=!m.requiresQuantity&&m.presentationId&&m.content!==null&&f!==null&&Number.isFinite(m.content*f)&&m.content*f>0?m.content*f:null
 return {id:ingredient.id,label:ingredient.name,baseUnit:ingredient.unit,presentationId:m.presentationId??undefined,presentation:factor!==null?`${m.content} ${unitLabel(m.unit!)}`:undefined,factor}
}
export function receiptLookup(r:BarcodeResolution,ingredients:readonly IngredientRef[],unitLabel?:(unit:string)=>string):ScannerLookup{
 if(r.status==="limit"||r.status==="archived")return {kind:"unavailable",reason:r.status}
 if(r.status==="unknown")return {kind:"unknown"}
 const byId=new Map(ingredients.map(i=>[i.id,i]))
 const candidates=r.matches.flatMap(m=>{const ing=m.ingredientId?byId.get(m.ingredientId):null;return !m.archived&&ing&&m.ingredientUnit===ing.unit?[candidateFor(m,ing,unitLabel)]:[]})
 return candidates.length?{kind:candidates.length===1?"matched":"ambiguous",candidates}:{kind:"unavailable",reason:"scope"}
}
export function stageReceiptLine(line:ScannerLine,r:BarcodeResolution,ingredients:readonly IngredientRef[]):StagedReceiptScan|null{
 if(!Number.isFinite(line.baseQuantity)||line.baseQuantity<=0||line.baseQuantity>1e9)return null
 const ing=ingredients.find(i=>i.id===line.candidate.id)
 if(!ing||ing.unit!==line.candidate.baseUnit||!(r.status==="matched"||r.status==="ambiguous"))return null
 const match=r.matches.find(m=>!m.archived&&m.ingredientId===ing.id&&m.ingredientUnit===ing.unit&&(m.presentationId??undefined)===line.candidate.presentationId)
 if(!match)return null
 const current=candidateFor(match,ing)
 if(current.factor!==line.candidate.factor)return null
 if(line.unitMode==="base")return line.baseQuantity===line.quantity?{ingredientId:ing.id,quantity:line.baseQuantity,unit:ing.unit}:null
 if(line.identity.requiresQuantity||match.requiresQuantity||!match.presentationId||!match.content||!match.unit||current.factor===null||line.quantity<=0||Math.abs(line.baseQuantity-line.quantity*current.factor)>1e-6*Math.max(1,line.baseQuantity))return null
 return {ingredientId:ing.id,quantity:line.baseQuantity,unit:ing.unit,package:{presentationId:match.presentationId,packageQuantity:line.quantity,packageContent:match.content,packageUnit:match.unit}}
}
export function createReceiptScannerAdapter(o:{businessId:string|null;scopeKey:string;label:string;ingredients:readonly IngredientRef[];unitLabel?:(unit:string)=>string;privateContext?:PrivateCodeContext;active:()=>boolean;stage:(lines:StagedReceiptScan[])=>boolean}):ScannerAdapter{
 const resolve=(identity:BarcodeIdentity)=>resolveCatalogBarcode({op:"resolve",context:"purchase",businessId:o.businessId==="main"?null:o.businessId,identity:catalogIdentity(identity)})
 const applied=new Set<string>()
 return {kind:"receiving",scopeKey:o.scopeKey,telemetryBusinessId:o.businessId,recordConfirmation:true,label:o.label,privateContext:o.privateContext,active:o.active,
  lookup:async(code)=>receiptLookup(await resolve(code),o.ingredients,o.unitLabel),
  confirm:async(lines,operationId)=>{
   if(!o.active()||!lines.length)return {status:"error"}
   if(applied.has(operationId))return {status:"confirmed"}
   try{
    const staged:StagedReceiptScan[]=[]
    for(const l of lines){const r=await resolve(l.identity);const row=stageReceiptLine(l,r,o.ingredients);if(!o.active()||!row)return {status:"error"};staged.push(row)}
    if(!o.active()||!o.stage(staged))return {status:"error"}
    applied.add(operationId);return {status:"confirmed"}
   }catch{return {status:"error"}}
  }
 }
}
