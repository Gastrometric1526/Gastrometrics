import {describe,it,expect} from "vitest"
import {receiptLookup,stageReceiptLine} from "./receipt-scanner-adapter"
import type {BarcodeMatch,BarcodeResolution} from "./barcode-catalog-contract"
import {getUnitLabel} from "./ingredient-labels"
import type {ScannerLine} from "@/components/barcode/contextual-scanner"
const ingredients=[{id:"oil",name:"Oil",unit:"mililitros"},{id:"other",name:"Oil",unit:"mililitros"}]
const m:BarcodeMatch={aliasId:"alias",label:"Oil",ingredientId:"oil",productId:null,recipeId:null,presentationId:"pack",unit:"litros",content:.5,ingredientUnit:"mililitros",requiresQuantity:false,archived:false,kind:"gtin",canonical:"05701234567899"}
const result=(match=m):BarcodeResolution=>({status:"matched",matches:[match]})
const line:ScannerLine={identity:{kind:"gtin",canonical:m.canonical,format:"EAN13",requiresQuantity:false},candidate:{id:"oil",label:"Oil",baseUnit:"mililitros",factor:500,presentationId:"pack"},quantity:2,unitMode:"presentation",baseQuantity:1000}
describe("physical receiving scanner staging",()=>{
 it("two 500ml bottles, exact ingredient not same-name duplicate",()=>{expect(receiptLookup(result(),ingredients)).toMatchObject({kind:"matched",candidates:[{id:"oil",factor:500}]});expect(stageReceiptLine(line,result(),ingredients)).toEqual({ingredientId:"oil",quantity:1000,unit:"mililitros",package:{presentationId:"pack",packageQuantity:2,packageContent:.5,packageUnit:"litros"}})})
 it("localizes display only, preserving exact canonical units used for staged receipt",()=>{
  for(const language of ["es","en","da","fr","pt","zh"] as const){
   const lookup=receiptLookup(result(),ingredients,u=>getUnitLabel(u,language))
   expect(lookup).toMatchObject({kind:"matched",candidates:[{baseUnit:"mililitros",presentation:`0.5 ${getUnitLabel("litros",language)}`,factor:500}]})
   if(lookup.kind!=="matched")throw Error("expected resolved pack")
   expect(stageReceiptLine({...line,candidate:lookup.candidates[0]},result(),ingredients)?.unit).toBe("mililitros")
  }
 })
 it("rejects switched size, ingredient, archived or incompatible mass volume",()=>{expect(stageReceiptLine(line,result({...m,content:1}),ingredients)).toBeNull();expect(stageReceiptLine(line,result({...m,ingredientId:"other"}),ingredients)).toBeNull();expect(stageReceiptLine(line,result({...m,archived:true}),ingredients)).toBeNull();expect(stageReceiptLine(line,result({...m,unit:"kilogramos"}),ingredients)).toBeNull()})
 it("requires explicit base amount when unbound; no fake packaging",()=>{const r=result({...m,presentationId:null,content:null,unit:null,requiresQuantity:true});expect(receiptLookup(r,ingredients)).toMatchObject({kind:"matched",candidates:[{factor:null}]});expect(stageReceiptLine({...line,candidate:{...line.candidate,presentationId:undefined,factor:null},unitMode:"base",quantity:200,baseQuantity:200},r,ingredients)).toEqual({ingredientId:"oil",quantity:200,unit:"mililitros"})})
})
