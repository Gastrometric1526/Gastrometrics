import { describe,it,expect } from "vitest"
import { applyScannedReceiptDraft, type ScannedReceiptLine } from "./scanned-receipt-draft"
import type { PurchaseOrder } from "@/types/purchase-order"
const item=(id:string,ingredientId:string,unit:string):PurchaseOrder["items"][number]=>({id,ingredientId,name:"Aceite",unit,totalQuantity:10,costPerUnit:2,purchaseCost:20,quantityToBuy:10,supplier:""})
const order={items:[item("a","oil","mililitros"),item("b","oil","mililitros"),item("c","other","gramos")]}
const current=[{key:"a",quantity:10,unitCost:2},{key:"b",quantity:20,unitCost:3},{key:"c",quantity:10,unitCost:4}]
const scan=(partial:Partial<ScannedReceiptLine>={}):ScannedReceiptLine=>({orderLineKey:"a",ingredientId:"oil",quantity:.5,unit:"litros",unitCost:null,...partial})
describe("scanned receipt proposals",()=>{
 it("adds repeated explicit 500 ml bottles to selected line only; never matches name or other supplier line",()=>{
  expect(applyScannedReceiptDraft(order,current,[scan(),scan()])).toEqual({ok:true,lines:[{key:"a",quantity:1000,unitCost:2},current[1],current[2]]});expect(current[0].quantity).toBe(10)
 })
 it("prices per explicit source unit convert independently of physical quantity",()=>{expect(applyScannedReceiptDraft(order,current,[scan({unitCost:15})])).toMatchObject({ok:true,lines:[{key:"a",quantity:500,unitCost:.015},current[1],current[2]]})})
 it("retains manual price when any scan lacks price",()=>{expect(applyScannedReceiptDraft(order,current,[scan({unitCost:15}),scan()])).toMatchObject({ok:true,lines:[{unitCost:2,quantity:1000},{key:"b"},{key:"c"}]})})
 it.each([[scan({ingredientId:"other"}),"ingredient-mismatch"],[scan({orderLineKey:"gone"}),"stale-line"],[scan({unit:"gramos"}),"incompatible-unit"],[scan({unit:"unidad"}),"incompatible-unit"],[scan({quantity:0}),"invalid-quantity"],[scan({quantity:Infinity}),"invalid-quantity"],[scan({unitCost:-1}),"invalid-cost"]])("rejects unsafe proposal %o",(candidate,issue)=>{expect(applyScannedReceiptDraft(order,current,[candidate as ScannedReceiptLine])).toMatchObject({ok:false,issue})})
 it("requires human review on conflicting confirmed source costs",()=>{expect(applyScannedReceiptDraft(order,current,[scan({unitCost:4}),scan({unitCost:9})])).toEqual({ok:false,issue:"conflicting-cost",key:"a"})})
 it("rejects duplicated order line keys rather than silently overwrite",()=>{expect(applyScannedReceiptDraft({items:[order.items[0],order.items[0]]},current,[])).toMatchObject({ok:false,issue:"duplicate-order-key"})})
})
