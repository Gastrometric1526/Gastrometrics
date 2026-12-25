import {describe,it,expect,vi} from "vitest"
import {createCatalogScannerAdapter} from "./catalog-scanner-adapter"
import {normalizeBarcode} from "./identity"
import type {Ingredient} from "@/types/ingredient"
import type {BarcodeCatalogSnapshot,BarcodeCatalogRequest} from "@/lib/barcode-catalog-contract"
const identity=normalizeBarcode("4006381333931","manual")
if(!identity.ok)throw Error("fixture")
const code=identity.identity
const ingredient={id:"oil-1",name:"Olive oil",unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:450}} as Ingredient
const snapshot:BarcodeCatalogSnapshot={version:1,businessId:null,aliases:[],associations:[],providers:[],presentations:[]}
function setup(){
 const saved=vi.fn(),error=vi.fn(),call=vi.fn(async(req:BarcodeCatalogRequest)=>req.op==="resolve"?{status:"unknown" as const,matches:[]}:{status:"confirmed" as const,count:1})
 let active=true
 const adapter=createCatalogScannerAdapter({businessId:null,userId:"user",scopeKey:"scope",label:"Catalog",language:"en",getIngredients:()=>[ingredient],getSnapshot:async()=>snapshot,active:()=>active,call,onSaved:saved,onError:error,noPackLabel:"Base",confirmedPackLabel:"Confirmed",currentPackLabel:"Current"})
 return {adapter,call,saved,error,disable:()=>{active=false}}
}
describe("catalog adapter",()=>{
 it("stages exact package only after review, then confirms one batch without quantity writes",async()=>{
  const {adapter,call,saved}=setup()
  expect(await adapter.lookup(code)).toEqual({kind:"unknown"})
  const choices=await adapter.resolveUnknown!(code,"link")
  expect(choices.kind).toBe("ambiguous")
  if(choices.kind!=="ambiguous")throw Error("fixture")
  expect(choices.candidates).toHaveLength(2)
  expect(choices.candidates[0].factor).toBeNull()
  expect(choices.candidates[1].factor).toBe(500)
  expect(call).toHaveBeenCalledTimes(1)
  const candidate=choices.candidates[1]
  expect(await adapter.confirm([{identity:code,candidate,quantity:1,unitMode:"base",baseQuantity:1}],"operation")).toEqual({status:"confirmed"})
  expect(call).toHaveBeenLastCalledWith({businessId:null,expectedUserId:"user",context:"ingredients",op:"linkBatch",operationId:"operation",lines:[{identity:{kind:"gtin",canonical:"04006381333931"},ingredientId:"oil-1",createPresentation:{label:"Botella",unit:"mililitros",content:500}}]})
  expect(saved).toHaveBeenCalledOnce()
 })
 it("does not invent a package factor for a variable code or mutate after scope loss",async()=>{
  const {adapter,call,disable}=setup()
  const variable={...code,requiresQuantity:true}
  const choices=await adapter.resolveUnknown!(variable,"link")
  if(choices.kind!=="ambiguous")throw Error("fixture")
  expect(choices.candidates).toHaveLength(1)
  disable()
  expect(await adapter.confirm([{identity:variable,candidate:choices.candidates[0],quantity:1,unitMode:"base",baseQuantity:1}],"operation")).toEqual({status:"error"})
  expect(call).not.toHaveBeenCalled()
 })
 it("returns uncertain on network loss and explicit error only on rollback",async()=>{
  const {adapter,call}=setup()
  const choices=await adapter.resolveUnknown!(code,"link")
  if(choices.kind!=="ambiguous")throw Error("fixture")
  const line={identity:code,candidate:choices.candidates[0],quantity:1,unitMode:"base" as const,baseQuantity:1}
  call.mockRejectedValueOnce(Error("offline"))
  expect(await adapter.confirm([line],"same")).toEqual({status:"uncertain"})
  call.mockRejectedValueOnce(Error("barcode_trial_limit"))
  expect(await adapter.confirm([line],"same")).toEqual({status:"error"})
 })
})
