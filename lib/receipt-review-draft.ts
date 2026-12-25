import type { Ingredient } from "@/types/ingredient"
import type { ReceivingReceiptLine } from "./receiving-receipt"
import { crossesMassVolume,unitFactor } from "./unit-change"

/** Structural match to the receipt transaction client; UI never calls Supabase. */
export interface ReceiptReviewConfirmedLine {
  ingredientId:string
  unit:string
  quantity:number
  unitCost:number|null
  supplierId?:string|null
  orderLineKey?:string
  taxRate?:number|null
  presentationId?:string|null
  packageQuantity?:number|null
  packageContent?:number|null
  packageUnit?:string|null
}
export interface ReceiptReviewDraft {
  operationId:string
  currency:string|null
  lines:ReceiptReviewConfirmedLine[]
  taxToCost?:number
  sourceDocumentCount:number
  reference?:string|null
}
export type ReceiptReviewCommitStatus={status:"confirmed"|"error"|"uncertain"}
export interface ReceiptReviewRow {
  id:string
  source?:ReceivingReceiptLine
  origin:"manual"|"ocr"|"scan"
  excluded:boolean
  ingredientId:string
  /** Snapshot of unit when selected; a later catalog change requires re-selection. */
  selectedUnit:string
  quantity:string
  unitCost:string
  taxRate:string
  package?:{presentationId:string;packageQuantity:number;packageContent:number;packageUnit:string}
}
export const emptyReceiptReviewRow=(id:string):ReceiptReviewRow=>({id,origin:"manual",excluded:false,ingredientId:"",selectedUnit:"",quantity:"",unitCost:"",taxRate:""})
export const receiptReviewRowFromOcr=(line:ReceivingReceiptLine):ReceiptReviewRow=>({...emptyReceiptReviewRow(line.id),source:line,origin:"ocr"})

/** Form amount uses explicit decimal notation, not thousands guessing. Blank is
 * distinct from zero, and an invalid number must not become an unknown price. */
export function receiptReviewNumber(text:string,max=1e9):number|null{
  const s=text.trim()
  if(!/^\d+(?:[.,]\d+)?$/.test(s))return null
  const n=Number(s.replace(",","."))
  return Number.isFinite(n)&&n>=0&&n<=max?n:null
}
export function receiptReviewUnitFactor(from:string,to:string):number|null{
  if(!from||!to||crossesMassVolume(from,to))return null
  const f=unitFactor(from,to);return f!==null&&Number.isFinite(f)&&f>0?f:null
}
const round=(n:number)=>Math.round(n*1e6)/1e6
export function receiptSuggestedQuantity(source:ReceivingReceiptLine|undefined,targetUnit:string):{quantity:number;formula:string;fromQuantity:number;fromUnit:string;packageContent?:number;packageUnit?:string;targetUnit:string}|null{
  if(!source?.quantity||source.quantity<=0||!source.quantityUnit||!targetUnit)return null
  let amount=source.quantity,from:string=source.quantityUnit
  // A package size detected in the printed name is ONLY a review suggestion.
  // Never send it as a barcode presentation ID or auto-assign it.
  let formula=String(amount)+" "+from
  if(from==="unidad"&&targetUnit!=="unidad"&&source.packageContent&&source.packageUnit){
    amount*=source.packageContent;from=source.packageUnit
    formula=`${source.quantity} × ${source.packageContent} ${from}`
  }
  const f=receiptReviewUnitFactor(from,targetUnit)
  if(f===null)return null
  const quantity=round(amount*f)
  if(!Number.isFinite(quantity)||quantity<=0||quantity>1e9)return null
  return {quantity,formula:`${formula} = ${quantity} ${targetUnit}`,fromQuantity:source.quantity,fromUnit:source.quantityUnit,packageContent:source.quantityUnit==="unidad"&&targetUnit!=="unidad"?source.packageContent??undefined:undefined,packageUnit:source.quantityUnit==="unidad"&&targetUnit!=="unidad"?source.packageUnit??undefined:undefined,targetUnit}
}
export type ReceiptReviewValidationCode="empty"|"ingredient"|"quantity"|"price"|"tax"|"currency"|"supplier"|"package"|"reference"|"review"
export interface ReceiptReviewValidationIssue{code:ReceiptReviewValidationCode;rowId?:string}
export function prepareReceiptReviewDraft(input:{
  operationId:string;rows:readonly ReceiptReviewRow[];ingredients:readonly Pick<Ingredient,"id"|"unit">[];supplierId:string|null;suppliers:readonly {id:string;name:string}[];currency:string|null;allowCosts:boolean;reviewed:boolean;sourceDocumentCount:number;taxToCost?:number;reference?:string|null;
}):{ok:true;draft:ReceiptReviewDraft}|{ok:false;issues:ReceiptReviewValidationIssue[]}{
  const issues:ReceiptReviewValidationIssue[]=[],lines:ReceiptReviewConfirmedLine[]=[]
  const ingredientBy=new Map(input.ingredients.map(i=>[i.id,i]))
  const rows=input.rows.filter(r=>!r.excluded)
  if(!rows.length)issues.push({code:"empty"})
  if(!input.reviewed)issues.push({code:"review"})
  if(input.reference&&input.reference.trim().length>200)issues.push({code:"reference"})
  if(input.supplierId&&!input.suppliers.some(s=>s.id===input.supplierId))issues.push({code:"supplier"})
  const currency=input.allowCosts&&input.currency&&/^[A-Z]{3}$/.test(input.currency)?input.currency:null
  if(input.allowCosts&&input.currency&&!currency)issues.push({code:"currency"})
  for(const row of rows){
    const add=(code:ReceiptReviewValidationCode)=>issues.push({code,rowId:row.id})
    const ing=ingredientBy.get(row.ingredientId)
    if(!ing||row.selectedUnit!==ing.unit){add("ingredient");continue}
    const qty=receiptReviewNumber(row.quantity)
    if(qty===null||qty<=0){add("quantity");continue}
    const cost=input.allowCosts&&row.unitCost.trim()?receiptReviewNumber(row.unitCost):null
    if(input.allowCosts&&row.unitCost.trim()&&cost===null)add("price")
    if(cost!==null&&!currency)add("currency")
    const tax=input.allowCosts&&row.taxRate.trim()?receiptReviewNumber(row.taxRate,100):null
    if(input.allowCosts&&row.taxRate.trim()&&tax===null)add("tax")
    if(row.package){
      const p=row.package,f=receiptReviewUnitFactor(p.packageUnit,ing.unit)
      const amount=f===null?NaN:p.packageQuantity*p.packageContent*f
      if(!p.presentationId||p.packageQuantity<=0||p.packageContent<=0||!Number.isFinite(amount)||Math.abs(qty-amount)>1e-6*Math.max(1,qty))add("package")
    }
    lines.push({ingredientId:ing.id,unit:ing.unit,quantity:qty,unitCost:cost,supplierId:input.supplierId,taxRate:tax===null?null:tax/100,...(row.package||{})})
  }
  if(issues.length)return {ok:false,issues}
  return {ok:true,draft:{operationId:input.operationId,currency,lines,sourceDocumentCount:input.sourceDocumentCount,reference:input.reference?.trim()||null,...(input.allowCosts&&typeof input.taxToCost==="number"&&input.taxToCost>=0&&input.taxToCost<=1?{taxToCost:input.taxToCost}:{})}}
}
