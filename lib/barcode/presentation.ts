import { units,type Unit } from "@/types/ingredient"
import { unitFactor,crossesMassVolume } from "@/lib/unit-change"
import { getPackageContent } from "@/lib/beverage"
import type { Ingredient } from "@/types/ingredient"

/** The total physical content of one package. An immutable presentation ID
 * and historical snapshot carry the factor as confirmed at that time. */
export type BarcodePresentation={id:string;ingredient_id:string;label:string;unit:Unit;content:number;archived_at:string|null}
export type PresentationMovement={presentationId:string|null;label:string|null;packageQuantity:number|null;packageContent:number|null;packageUnit:Unit|null;quantity:number;unit:Unit}
export type PresentationResult={ok:true;snapshot:Readonly<PresentationMovement>}|{ok:false;reason:"missing-presentation"|"archived"|"changed-presentation"|"unit-incompatible"|"invalid-quantity"|"explicit-quantity-required"}
const validUnit=(unit:string):unit is Unit=>(units as readonly string[]).includes(unit)
const sane=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1e12
/** No mass↔volume shortcut: the existing legacy unit helper assumes density 1.
 * Barcode flows allow only same-dimension conversions. For other cases the
 * user must explicitly enter actual measured quantity in the base unit. */
export function physicalUnitFactor(from:string,to:string):number|null{
  if(!validUnit(from)||!validUnit(to)||crossesMassVolume(from,to))return null
  return unitFactor(from,to)
}
export function calculatePackContent(count:number,amount:number):number|null{
  const result=count*amount
  return Number.isSafeInteger(count)&&count>0&&sane(amount)&&amount>0&&sane(result)&&result>0?result:null
}
/** Existing package metadata is an optional UI suggestion. Never use it as
 * a confirmed barcode binding, and never conflate net cost/merma with physical. */
export function suggestExistingPresentation(ingredient:Pick<Ingredient,"presentation"|"originalNetContent"|"pricing"|"unit">){
  const content=getPackageContent(ingredient)
  return ingredient.presentation&&validUnit(ingredient.unit)&&sane(content)&&content>0
    ? {label:ingredient.presentation,unit:ingredient.unit,content,requiresConfirmation:true as const}:null
}
export function confirmBarcodeQuantity(input:{
  ingredientId:string; currentUnit:Unit; quantity:number; mode:"base"|"package"
  presentation?:BarcodePresentation|null;requiresQuantity?:boolean;allowZero?:boolean
}):PresentationResult{
  const {ingredientId,currentUnit,quantity,mode,presentation,requiresQuantity,allowZero}=input
  if(!ingredientId||!validUnit(currentUnit)||!sane(quantity)||(!allowZero&&quantity===0))return {ok:false,reason:"invalid-quantity"}
  if(presentation&&presentation.ingredient_id!==ingredientId)return {ok:false,reason:"changed-presentation"}
  if(presentation?.archived_at)return {ok:false,reason:"archived"}
  // Explicit measured quantity is not multiplied or rounded into another unit.
  if(mode==="base")return {ok:true,snapshot:Object.freeze({presentationId:presentation?.id??null,label:presentation?.label??null,packageQuantity:null,packageContent:null,packageUnit:null,quantity,unit:currentUnit})}
  if(requiresQuantity)return {ok:false,reason:"explicit-quantity-required"}
  if(!presentation)return {ok:false,reason:"missing-presentation"}
  if(!presentation.id||!sane(presentation.content)||presentation.content<=0)return {ok:false,reason:"invalid-quantity"}
  const factor=physicalUnitFactor(presentation.unit,currentUnit)
  if(factor===null)return {ok:false,reason:"unit-incompatible"}
  const actual=quantity*presentation.content*factor
  if(!sane(actual))return {ok:false,reason:"invalid-quantity"}
  return {ok:true,snapshot:Object.freeze({presentationId:presentation.id,label:presentation.label,packageQuantity:quantity,packageContent:presentation.content,packageUnit:presentation.unit,quantity:actual,unit:currentUnit})}
}
