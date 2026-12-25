import {describe,it,expect} from "vitest"
import {buildScannedPosOrder,posScanRefs} from "./barcode-pos-order"
import type {PosCarta,PosSellable} from "./pos-carta"
import type {PosOrder} from "@/types/pos"
import type {ScannerLine} from "@/components/barcode/contextual-scanner"
const item=(key:string,refId:string,price:number):PosSellable=>({key,sourceType:"recipe",refId,name:refId,category:"Drinks",classification:null,price,cost:2})
const cartas:PosCarta[]=[{id:"products",name:"Products",kind:"products",items:[item("a","tea",3),item("b","water",2)]},{id:"menu",name:"Lunch",kind:"menu",items:[item("c","tea",5)]}]
const refs=posScanRefs(cartas,[],n=>`${n} DKK`)
const order:PosOrder={id:"order",tableId:"table",tableLabel:"Table",areaName:null,channel:"dine_in",guests:2,waiter:null,openedAt:"2026-01-01T00:00:00Z",updatedAt:"2026-01-01T00:00:00Z",status:"open",items:[],rev:5}
const line=(key:string,q:number):ScannerLine=>{const r=refs.find(x=>x.id===key)!;return {identity:{kind:"gtin",format:"EAN13",canonical:"04006381333931",requiresQuantity:false},candidate:{id:key,label:r.label,presentation:r.optionLabel,baseUnit:"unidad",factor:null},quantity:q,baseQuantity:q,unitMode:"base"}}
let counter=0
const build=(lines:ScannerLine[],target=order,available=refs)=>buildScannedPosOrder(target,lines,cartas,available,2,()=>String(++counter))
describe("POS scanned batch",()=>{
 it("builds one order revision with all lines, chosen menu variant, exact quantity and seat; no send/charge",()=>{const result=build([line("a",2),line("b",3),line("c",1),line("a",1)])!;expect(result.items.map(x=>[x.refId,x.quantity,x.unitPrice,x.seat,x.status])).toEqual([["tea",3,3,2,"new"],["water",3,2,2,"new"],["tea",1,5,2,"new"]]);expect(result.rev).toBe(5);expect(result.paidAt).toBeUndefined();expect(order.items).toEqual([])})
 it("rejects entire batch on a fractional, moved, or sold-out line, not partial",()=>{expect(build([line("a",1),line("b",.5)])).toBeNull();expect(build([line("a",1)],order,posScanRefs(cartas,["recipe:tea"],n=>`${n} DKK`))).toBeNull();expect(build([line("a",1)],order,posScanRefs(cartas,[],n=>`${n+1} DKK`))).toBeNull()})
 it("cannot reopen paid or billed orders",()=>{expect(build([line("a",1)],{...order,paidAt:order.openedAt})).toBeNull();expect(build([line("a",1)],{...order,status:"bill"})).toBeNull()})
})
