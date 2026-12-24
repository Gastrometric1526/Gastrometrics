import { describe,it,expect } from "vitest"
import { financialPurchaseValuation } from "./financial-purchase-valuation"
import { computeCOGS } from "./sales-analytics"
import type { PurchaseOrder } from "@/types/purchase-order"
import type { ConfirmedReceipt } from "./confirmed-receipt-report"
import type { InventorySnapshot } from "@/types/inventory"
const order=(over:Partial<PurchaseOrder>={})=>({id:"o1",name:"Order",number:1,date:"2026-12-01",receivedAt:"2026-12-02",recipes:[],items:[{id:"l1",name:"Flour",totalQuantity:10,unit:"kg",costPerUnit:10,purchaseCost:100,quantityToBuy:10,supplier:"A",ingredientId:"ing"}],subtotal:100,tax:15,total:115,status:"received",receipt:{at:"2026-12-02T12:00:00Z",lines:[{key:"l1",quantity:10,unitCost:10}]},...over} as PurchaseOrder)
const receipt=(over:Partial<ConfirmedReceipt>={})=>({id:"r1",order_id:null,currency:"USD",confirmed_at:"2026-12-03T12:00:00Z",stock_applied:true,tax_to_cost:.5,lines:[{ingredientId:"ing",unit:"kg",quantity:2,unitCost:10,taxRate:.2}],...over} as ConfirmedReceipt)
const calc=(orders:PurchaseOrder[],receipts?:ConfirmedReceipt[]|null)=>financialPurchaseValuation({orders,receipts,currency:"USD",inRange:d=>d.startsWith("2026-12")})
describe("confirmed purchase valuation",()=>{
  it("preserves historical order and actual return values",()=>{
    const v=calc([order({returns:[{id:"ret",at:"2026-12-10",reason:"damaged",lines:[{key:"l1",quantity:2,unitCost:10}]}]})])
    expect(v).toMatchObject({gross:115,returns:23,net:92,complete:true})
  })
  it("adds standalone once with nonrecoverable tax and no duplicate linked order; returns only recorded in range",()=>{
    const o=order({receiptOperationId:"r-att",receiptCurrency:"USD",taxToCost:.5,returns:[{id:"ret",at:"2026-12-10",reason:"damaged",lines:[{key:"l1",quantity:2,unitCost:10}]},{id:"future",at:"2027-01-01",reason:"damaged",lines:[{key:"l1",quantity:1,unitCost:10}]}]})
    const r=receipt()
    const attached=receipt({id:"r-att",order_id:"o1"})
    expect(calc([o],[attached,r,r])).toMatchObject({gross:129.5,returns:21.5,net:108,standaloneGross:22,standaloneCount:1,complete:true})
  })
  it("keeps unknown price and foreign currency incomplete; real zero is known",()=>{
    const unknown=receipt({id:"unknown",lines:[{ingredientId:"ing",unit:"kg",quantity:3,unitCost:null}]})
    const zero=receipt({id:"zero",lines:[{ingredientId:"ing",unit:"kg",quantity:3,unitCost:0}]})
    const foreign=receipt({id:"foreign",currency:"DKK"})
    expect(calc([],[unknown,zero,foreign])).toMatchObject({gross:0,hasKnownGross:true,unknownLines:1,currencyMismatches:1,complete:false})
    expect(calc([],[unknown])).toMatchObject({hasKnownGross:false,complete:false})
    expect(calc([],[zero])).toMatchObject({hasKnownGross:true,complete:true})
    expect(calc([],null)).toMatchObject({ledgerUnavailable:true,complete:false})
  })
  it("withholds full valuation when a linked PO is missing or its currency is different",()=>{
    const attached=receipt({id:"r-att",order_id:"o1"})
    expect(calc([],[attached])).toMatchObject({gross:0,missingAttached:1,complete:false})
    expect(calc([order({receiptOperationId:"r-att",receiptCurrency:"DKK"})],[attached])).toMatchObject({gross:0,currencyMismatches:1,complete:false})
  })
  it("includes known standalone in COGS only marking full data when complete",()=>{
    const snapshots=["2026-12-01","2026-12-31"].map(date=>({id:date,date,type:"final",modifiedItems:0,totalValue:0,items:[]} as InventorySnapshot))
    const args={snapshots,purchaseOrders:[order()],periodStart:"2026-12-01",periodEnd:"2026-12-31",currentInventoryValue:0,currency:"USD"}
    expect(computeCOGS({...args,confirmedReceipts:[receipt()]})).toMatchObject({purchasesValue:137,cogs:137,hasFullData:true})
    expect(computeCOGS({...args,confirmedReceipts:[receipt({currency:"DKK"})]})).toMatchObject({purchasesValue:115,hasFullData:false})
    expect(computeCOGS({...args,confirmedReceipts:null}).hasFullData).toBe(false)
  })
})

describe("confirmed receipt return valuation",()=>{
 it("subtracts standalone returns once and does not add attached return ledger a second time",()=>{
  const attached=order({receiptOperationId:"r-att",receiptCurrency:"USD",returns:[{id:"po-ret",at:"2026-12-10",reason:"damaged",lines:[{key:"l1",quantity:2,unitCost:10}]}]})
  const ret={id:"ret",receipt_id:"r1",order_id:null,currency:"USD",confirmed_at:"2026-12-10",stock_applied:true,lines:[{lineIndex:0,ingredientId:"ing",unit:"kg",quantity:1,unitCost:10,landedUnitCost:11}]}
  const poRet={...ret,id:"po-ret",receipt_id:"r-att",order_id:"o1"}
  const result=financialPurchaseValuation({orders:[attached],receipts:[receipt(),receipt({id:"r-att",order_id:"o1"})],receiptReturns:[ret,ret,poRet],currency:"USD",inRange:d=>d.startsWith("2026-12")})
  expect(result).toMatchObject({gross:137,returns:34,net:103,complete:true})
  expect(result.standaloneLines).toContainEqual({ingredientId:"ing",amount:-11})
 })
 it("fails closed on unavailable, unknown or mismatched return ledgers",()=>{
  const ret={id:"ret",receipt_id:"r1",order_id:null,currency:"USD",confirmed_at:"2026-12-10",stock_applied:true,lines:[{lineIndex:0,ingredientId:"ing",unit:"kg",quantity:1,unitCost:null,landedUnitCost:null}]}
  const args={orders:[],receipts:[receipt()],currency:"USD",inRange:(d:string)=>d.startsWith("2026-12")}
  expect(financialPurchaseValuation({...args,receiptReturns:[ret]})).toMatchObject({gross:22,returns:0,unknownLines:1,complete:false})
  expect(financialPurchaseValuation({...args,receiptReturns:null})).toMatchObject({ledgerUnavailable:true,complete:false})
  expect(financialPurchaseValuation({...args,receiptReturns:[{...ret,currency:"DKK",lines:[{...ret.lines[0],unitCost:5,landedUnitCost:5}]}]})).toMatchObject({returns:0,currencyMismatches:1,complete:false})
  expect(financialPurchaseValuation({...args,receiptReturns:[{...ret,order_id:"absent"}]})).toMatchObject({missingAttached:1,complete:false})
 })
})
