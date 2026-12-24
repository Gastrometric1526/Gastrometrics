import {describe,expect,it} from "vitest"
import {summarizeConfirmedReceipts,type ConfirmedReceipt,type ConfirmedReceiptLine} from "./confirmed-receipt-report"
const receipt=(id:string,order_id:string|null,currency:string|null,lines:ConfirmedReceiptLine[],confirmed_at="2026-12-24T10:00:00Z"):ConfirmedReceipt=>({id,order_id,currency,lines,confirmed_at,stock_applied:true})
const line=(quantity:number,unitCost:number|null,supplierId:string|null="a",unit="kg",ingredientId="ing"):ConfirmedReceiptLine=>({ingredientId,quantity,unitCost,supplierId,unit})
describe("confirmed receipt report",()=>{
 it("counts attached receipts but never adds their value to standalone subtotal; unknown ≠ zero",()=>{
  const a=receipt("1","po","USD",[line(3,10),line(1,null)])
  const b=receipt("2",null,"USD",[line(2,5),line(2,null),line(4,0),line(0,null)])
  const c=receipt("3",null,"DKK",[line(4,7)])
  const d=receipt("4",null,null,[line(1,5)])
  const r=summarizeConfirmedReceipts([a,b,c,d,b])
  expect(r).toMatchObject({receipts:4,attached:1,standalone:3,knownLines:4,unknownLines:3})
  expect(r.knownStandalone).toEqual([{currency:"DKK",amount:28,lines:1},{currency:"USD",amount:10,lines:2}])
 })
 it("compares only latest confirmed known prices for same ingredient, unit and currency across distinct suppliers",()=>{
  const r=summarizeConfirmedReceipts([
   receipt("1",null,"USD",[line(5,2,"a")],"2026-12-20T10:00:00Z"),
   receipt("2",null,"USD",[line(2,4,"a"),line(2,6,"a")]),
   receipt("3","po","USD",[line(1,8,"b"),line(5,null,"z")]),
   receipt("4",null,"DKK",[line(1,100,"c")]),
   receipt("5",null,"USD",[line(1,100,"c","g")]),
   receipt("6",null,"USD",[line(1,100,"c","kg","other")])
  ])
  expect(r.comparisons).toHaveLength(1)
  expect(r.comparisons[0]).toMatchObject({ingredientId:"ing",unit:"kg",currency:"USD",suppliers:2,lowest:{price:5,quantity:4},highest:{price:8,quantity:1}})
 })
 it("keeps explicit zero-price observations, no comparison from one supplier or absent currency",()=>{
  expect(summarizeConfirmedReceipts([receipt("a",null,"EUR",[line(1,0,"a"),line(1,1,"b")])]).comparisons[0].lowest.price).toBe(0)
  expect(summarizeConfirmedReceipts([receipt("b",null,null,[line(1,7,"a"),line(1,8,"b")])]).comparisons).toEqual([])
 })
})
