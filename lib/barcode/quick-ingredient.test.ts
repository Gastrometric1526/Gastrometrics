import { describe, expect, it } from "vitest"
import { buildQuickIngredient, quickIngredientLink, quickIngredientValid, type QuickIngredientInput } from "./quick-ingredient"
import type { BarcodeIdentity } from "./identity"
const base: QuickIngredientInput={name:"Oil",unit:"mililitros",category:"ACEITES",presentation:"Botella",content:500,price:25,missingPrice:false,supplier:"Supplier"}
const gtin:BarcodeIdentity={kind:"gtin",canonical:"04006381333931",format:"EAN13",requiresQuantity:false}
const ts="2026-12-25T18:00:00Z"
describe("quick scan confirm",()=>{
 it("creates an exact physical pack and never imports a price from a public source",()=>{
  const ing=buildQuickIngredient(base,"a",ts)!
  expect(ing.pricing).toMatchObject({purchasePrice:25,netContent:500,pricePerUnit:.05})
  expect(quickIngredientLink(gtin,ing,{id:"provider",name:"Supplier"})).toEqual({identity:{kind:"gtin",canonical:gtin.canonical},ingredientId:"a",createPresentation:{label:"Botella",unit:"mililitros",content:500},providerId:"provider"})
  expect(quickIngredientLink(gtin,ing,{id:"other",name:"Other"})).not.toHaveProperty("providerId")
 })
 it("zero is allowed only after explicit missing-price choice; size cannot be invented",()=>{
   expect(quickIngredientValid({...base,price:0})).toBe(false)
   expect(buildQuickIngredient({...base,price:0,missingPrice:true},"a",ts)?.pricing.pricePerUnit).toBe(0)
   for(const p of [{content:0},{price:-1},{content:Infinity},{name:""},{unit:"unknown"},{category:"Sub Receta / produccion (Mise en place)"}])expect(quickIngredientValid({...base,...p} as QuickIngredientInput)).toBe(false)
 })
 it("does not multiply variable-weight labels or associate a wrong private provider",()=>{
  const ing=buildQuickIngredient(base,"a",ts)!
  expect(quickIngredientLink({...gtin,requiresQuantity:true},ing)).not.toHaveProperty("createPresentation")
  const priv:BarcodeIdentity={kind:"private",canonical:"ABC",providerId:"provider",market:"DK",requiresQuantity:true,format:"private"}
  expect(quickIngredientLink(priv,ing,{id:"other",name:"Supplier"})).toBeNull()
  expect(quickIngredientLink(priv,ing,{id:"provider",name:"Supplier"})).toMatchObject({providerId:"provider",ingredientId:"a"})
 })
})
