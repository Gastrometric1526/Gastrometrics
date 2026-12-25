import {describe,it,expect} from "vitest"
import { countFingerprint, countLookup, inventoryBarcodeCandidate, verifyCountBinding, verifyCountLine } from "./inventory-barcode-count"
import type { BarcodeIdentity } from "./barcode/identity"
import type { BarcodeMatch } from "./barcode-catalog-contract"
import type { CountRow } from "./inventory-barcode-count"
const code:BarcodeIdentity={kind:"gtin",canonical:"04006381333931",format:"manual",requiresQuantity:false}
const row={id:"oil",name:"Oil",unit:"mililitros",category:"ACEITES",quantity:500,counted:false} as CountRow
const match:BarcodeMatch={aliasId:"alias",label:"Oil",ingredientId:"oil",productId:null,recipeId:null,presentationId:"pack",unit:"litros",content:0.5,ingredientUnit:"mililitros",requiresQuantity:false,archived:false,kind:"gtin",canonical:code.canonical}
const candidate=(r:CountRow=row,raw?:string)=>inventoryBarcodeCandidate(match,r,raw,x=>x)!
describe("physical count barcode validation",()=>{
 it("matches exact package using physical same-dimension conversion; no prior stock included",()=>{
  const c=candidate()
  expect(c.factor).toBe(500);expect(c.existingDraft).toBeUndefined()
  expect(verifyCountLine({identity:code,candidate:c,quantity:2,unitMode:"presentation",baseQuantity:1000},row,undefined)).toBe(true)
  expect(verifyCountLine({identity:code,candidate:c,quantity:2,unitMode:"presentation",baseQuantity:1500},row,undefined)).toBe(false)
  expect(inventoryBarcodeCandidate({...match,unit:"gramos"},row,undefined,x=>x)?.factor).toBeNull()
  expect(inventoryBarcodeCandidate({...match,requiresQuantity:true},row,undefined,x=>x)?.factor).toBeNull()
  expect(inventoryBarcodeCandidate({...match,ingredientUnit:"litros"},row,undefined,x=>x)).toBeNull()
 })
 it("zero is actual count, not blank; edited draft requires explicit decision and unchanged baseline",()=>{
  const prior={...row,quantity:1000,counted:true,countTouched:true}
  const c=candidate(prior)
  expect(c.existingDraft).toEqual({quantity:1000,fingerprint:countFingerprint(prior)})
  const replacement={identity:code,candidate:c,quantity:0,unitMode:"base" as const,baseQuantity:0}
  expect(verifyCountLine(replacement,prior,undefined)).toBe(false)
  expect(verifyCountLine({...replacement,countDisposition:"replace"},prior,undefined)).toBe(true)
  expect(verifyCountLine({...replacement,countDisposition:"add"},prior,undefined)).toBe(false)
  expect(verifyCountLine({...replacement,countDisposition:"replace"},{...prior,quantity:1500},undefined)).toBe(false)
  const blank={...row,countTouched:true,counted:false}
  const bc=candidate(blank,"")
  expect(bc.existingDraft?.quantity).toBeNull()
  expect(verifyCountLine({...replacement,candidate:bc,countDisposition:"replace"},blank,"")).toBe(true)
  expect(verifyCountLine({...replacement,candidate:bc,countDisposition:"add"},blank,"")).toBe(false)
 })
 it("revalidates every exact alias and refuses altered unit, archived package, out-of-scope and late edits",()=>{
  const c=candidate()
  expect(countLookup({status:"matched",matches:[match]},new Map(),{},x=>x)).toEqual({kind:"unavailable",reason:"scope"})
  expect(verifyCountBinding(c,code,{status:"matched",matches:[match]},row,undefined,x=>x)).toBe(true)
  expect(verifyCountBinding(c,code,{status:"matched",matches:[{...match,content:1}]},row,undefined,x=>x)).toBe(false)
  expect(verifyCountBinding(c,code,{status:"archived",matches:[match]},row,undefined,x=>x)).toBe(false)
  expect(verifyCountBinding(c,code,{status:"matched",matches:[match]},{...row,counted:true},undefined,x=>x)).toBe(false)
 })
})
