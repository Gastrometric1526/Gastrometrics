import { describe,expect,it } from "vitest"
import { parseReceivingReceipt,parseReceiptNumber,type ReceiptSourcePage } from "./receiving-receipt"
const page=(text:string,id="p1",source:ReceiptSourcePage["source"]="pdf-text",documentId="receipt-a",confidence:number|null=null):ReceiptSourcePage=>({id,documentId,fileIndex:0,pageNumber:1,source,text,confidence})

describe("strict receipt quantities, money and independent metadata",()=>{
  it("supports decimal and thousands formats without an ambiguous guess",()=>{
    expect(parseReceiptNumber("1.234,56")).toBe(1234.56)
    expect(parseReceiptNumber("1,234.56")).toBe(1234.56)
    expect(parseReceiptNumber("1 234,56")).toBe(1234.56)
    expect(parseReceiptNumber("1.234")).toBeNull()
    expect(parseReceiptNumber("1.234",",")).toBe(1234)
    expect(parseReceiptNumber("1.234",".")).toBe(1.234)
    expect(parseReceiptNumber("123,45",".")).toBeNull()
    expect(parseReceiptNumber("12,34,567")).toBeNull()
    expect(parseReceiptNumber("1O.99")).toBeNull()
    expect(parseReceiptNumber("0.00")).toBe(0)
    expect(parseReceiptNumber("R$ 10,50")).toBe(10.5)
  })
  it("reads a Danish invoice table by column, preserves legitimate repeated rows and tax/discount",()=>{
    const result=parseReceivingReceipt([page([
      "Leverandør: Demo Kitchen Supply",
      "Faktura nr: 000-17",
      "Dato: 2026-12-24",
      "DKK",
      "Vare\tAntal\tEnhed\tEnhedspris\tRabat\tMoms %\tBeløb",
      "Olivenolie 500ml\t2\tstk\t45,00\t0,00\t25\t90,00",
      "Olivenolie 500ml\t2\tstk\t45,00\t0,00\t25\t90,00",
      "Ris 5 kg\t1\tstk\t120,00\t10,00\t25\t110,00",
      "Subtotal 290,00",
      "Moms 25% 72,50",
      "I alt 362,50",
    ].join("\n"))],{currency:"DKK",businessCurrency:"DKK"})
    expect(result.lines.map(l=>[l.name,l.quantity,l.quantityUnit,l.packageContent,l.packageUnit,l.unitPrice,l.lineTotal,l.discount,l.taxRate])).toEqual([
      ["Olivenolie 500ml",2,"unidad",500,"mililitros",45,90,0,25],
      ["Olivenolie 500ml",2,"unidad",500,"mililitros",45,90,0,25],
      ["Ris 5 kg",1,"unidad",5,"kilogramos",120,110,10,25],
    ])
    expect(result.lines[0].id).not.toEqual(result.lines[1].id)
    expect(result.documents[0]).toMatchObject({currency:"DKK",currencySuggestion:"DKK",supplierSuggestion:"Demo Kitchen Supply",referenceSuggestion:"000-17",dateSuggestion:"2026-12-24",subtotal:290,tax:72.5,total:362.5,lineSum:290,calculatedTotal:362.5,discrepancy:0})
  })
  it("weighed products and package units are separate; no inferred quantity or price from plain amount",()=>{
    const result=parseReceivingReceipt([page(["HNL","ACEITE 6x330ml 2 x 10.00 20.00","TOMATE 1.250KG X 18.00 22.50","PLATANO","0.738 kg 1.99 /kg 1.47","POLLO ENTERO KG 95.75","TOTAL 139.72"].join("\n"))])
    expect(result.lines.map(l=>[l.name,l.quantity,l.quantityUnit,l.packageContent,l.packageUnit,l.unitPrice,l.lineTotal])).toEqual([
      ["ACEITE 6x330ml",2,"unidad",1980,"mililitros",10,20],
      ["TOMATE",1.25,"kilogramos",null,null,18,22.5],
      ["PLATANO",.738,"kilogramos",null,null,1.99,1.47],
      ["POLLO ENTERO KG",null,null,null,null,null,95.75],
    ])
    expect(result.lines[2].source.lineNumbers).toEqual([4,5])
    expect(result.lines[3].issues).toContain("missing_quantity")
    expect(result.documents[0]).toMatchObject({currencySuggestion:"HNL",currency:null,lineSum:139.72,total:139.72,discrepancy:0})
  })
  it("does not interpret $, ¥, or kr as currency or set business currency automatically; foreign mismatch review",()=>{
    expect(parseReceivingReceipt([page("Food 2 x 1.00 2.00 $")],{businessCurrency:"USD"}).documents[0]).toMatchObject({currency:null,currencySuggestion:null,issues:expect.arrayContaining(["currency_unconfirmed"])})
    expect(parseReceivingReceipt([page("MXN\nEUR\nTOTAL 20.00")],{currency:"USD",businessCurrency:"DKK"}).documents[0].issues).toEqual(expect.arrayContaining(["currency_conflict","foreign_currency"]))
  })
  it("reconciles discrepancies, retains zero and negative/unknown lines without posting",()=>{
    const result=parseReceivingReceipt([page(["USD","FLOUR 2 x 10.00 18.00","NO CHARGE 1 x 0.00 0.00","RETURN ITEM 1 x -4.00 -4.00","UNKNOWN 1O.00","SUBTOTAL 14.00","TOTAL 99.00"].join("\n"))],{currency:"USD"})
    expect(result.lines[0].issues).toContain("line_arithmetic_mismatch")
    expect(result.lines[1].lineTotal).toBe(0)
    expect(result.lines[2].issues).toContain("negative_amount")
    expect(result.issues.some(i=>i.code==="unparsed_line")).toBe(true)
    expect(result.documents[0].issues).toContain("total_mismatch")
    expect(result.documents[0].discrepancy).toBe(85)
  })
  it("two distinct document groups with same invoice number are not merged",()=>{
    const a=page("Factura no: 123\nRice 1 x 2.00 2.00\nTOTAL 2.00","a","pdf-text","a")
    const b=page("Factura no: 123\nOil 2 x 5.00 10.00\nTOTAL 10.00","b","pdf-text","b")
    const r=parseReceivingReceipt([a,b])
    expect(r.documents.map(d=>[d.documentId,d.referenceSuggestion,d.total])).toEqual([["a","123",2],["b","123",10]])
  })
  it("photographed overlaps mark exact multi-row suffix/prefix, never suppress; genuine single repeated rows remain",()=>{
    const a=page("Rice 1 x 2.00 2.00\nOil 2 x 5.00 10.00\nSalt 1 x 3.00 3.00","a","ocr","a",91)
    const b=page("Oil 2 x 5.00 10.00\nSalt 1 x 3.00 3.00\nMilk 1 x 4.00 4.00\nMilk 1 x 4.00 4.00","b","ocr","a",88)
    const r=parseReceivingReceipt([a,b])
    expect(r.lines).toHaveLength(7)
    expect(r.overlaps).toEqual([expect.objectContaining({lineCount:2,precedingLineIds:["a:L2","a:L3"],followingLineIds:["b:L1","b:L2"]})])
    expect(r.lines.filter(l=>l.issues.includes("possible_overlap"))).toHaveLength(4)
    expect(r.lines.filter(l=>l.name==="Milk").map(l=>l.issues)).toEqual([[],[]])
    const c=page("Milk 1 x 4.00 4.00\nMilk 1 x 4.00 4.00","c","ocr","a",91)
    expect(parseReceivingReceipt([b,c]).overlaps).toEqual([])
  })
  it("empty optional receipt is valid; bounded text and unique provenance",()=>{
    expect(parseReceivingReceipt([])).toEqual({documents:[],lines:[],issues:[],overlaps:[]})
    expect(()=>parseReceivingReceipt([page("x"),page("y")])).toThrow("receipt_duplicate_page_id")
    expect(()=>parseReceivingReceipt([page("x".repeat(500_001))])).toThrow("receipt_text_limit")
    const r=parseReceivingReceipt([page("Rice 1 x 2.00 2.00","low","ocr","a",50)])
    expect(r.lines[0].issues).toContain("low_confidence")
    expect(r.lines[0].source).toMatchObject({pageId:"low",lineNumber:1,raw:"Rice 1 x 2.00 2.00",confidence:50})
  })
})

describe("review rules for uncertain accounting and units",()=>{
  it("does not mistake explicit price-only multiplication for a printed total",()=>{
    const r=parseReceivingReceipt([page("USD\nOIL 2 x 5.00")])
    expect(r.lines[0]).toMatchObject({name:"OIL",quantity:2,unitPrice:5,lineTotal:null,issues:expect.arrayContaining(["missing_line_total"])})
  })
  it("normalizes cl quantity and price as a pair while preserving printed numbers",()=>{
    const r=parseReceivingReceipt([page("EUR\nJUICE 2 cl x 3,00 6,00")])
    expect(r.lines[0]).toMatchObject({quantity:20,quantityUnit:"mililitros",unitPrice:.3,printedQuantity:2,printedUnit:"cl",printedUnitPrice:3,lineTotal:6})
    expect(r.lines[0].issues).not.toContain("line_arithmetic_mismatch")
  })
  it("keeps all tax/discount evidence even if adjustment totals are uncertain",()=>{
    const r=parseReceivingReceipt([page("HNL\nRICE 1 x 100.00 100.00\nSUBTOTAL 100.00\nISV 15% 15.00\nITBMS 7% 7.00\nTOTAL 122.00")])
    expect(r.documents[0].summaryEntries.filter(e=>e.kind==="tax").map(e=>[e.amount,e.source.raw])).toEqual([[15,"ISV 15% 15.00"],[7,"ITBMS 7% 7.00"]])
    expect(r.documents[0].tax).toBeNull()
    expect(r.documents[0].issues).toContain("adjustment_conflict")
  })
  it("continues explicit table header across pages and does not treat a product beginning with Total as a summary",()=>{
    const r=parseReceivingReceipt([page("USD\nProduct\tQty\tUnit price\tAmount\nRICE\t2\t3.00\t6.00","p1"),page("TOTAL CEREAL\t1\t5.00\t5.00\nTOTAL 11.00","p2")])
    expect(r.lines.map(l=>[l.name,l.quantity,l.unitPrice,l.lineTotal])).toEqual([["RICE",2,3,6],["TOTAL CEREAL",1,5,5]])
    expect(r.documents[0].total).toBe(11)
  })
})

it("does not drop numbered Product lines and preserves a doubled OCR multiplication hint for review",()=>{
  const r=parseReceivingReceipt([page("PRODUCT 02 1 x 1.00 1.00\nSUGAR 2 xX 2.00 4.00")])
  expect(r.lines.map(l=>[l.name,l.quantity,l.unitPrice,l.lineTotal])).toEqual([["PRODUCT 02",1,1,1],["SUGAR",2,2,4]])
  expect(r.lines[1].issues).toContain("unparsed_line")
})
