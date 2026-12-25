import {describe,expect,it} from "vitest"
import {emptyReceiptReviewRow,prepareReceiptReviewDraft,receiptReviewNumber,receiptSuggestedQuantity} from "./receipt-review-draft"
import {parseReceivingReceipt} from "./receiving-receipt"
const ingredients=[{id:"oil",unit:"mililitros" as const},{id:"rice",unit:"gramos" as const}]
const base={operationId:"operation-1",ingredients,suppliers:[{id:"s1",name:"Supplier"}],supplierId:null,currency:null,allowCosts:true,reviewed:true,sourceDocumentCount:1}
describe("receipt review draft only",()=>{
  it("preserves blank and explicit zero, refuses invalid prices/quantity and missing currency",()=>{
    expect(receiptReviewNumber("")).toBeNull()
    expect(receiptReviewNumber("0")).toBe(0)
    expect(receiptReviewNumber("0,25")).toBe(.25)
    expect(receiptReviewNumber("1 000")).toBeNull()
    const row={...emptyReceiptReviewRow("r"),ingredientId:"oil",selectedUnit:"mililitros",quantity:"1000"}
    expect(prepareReceiptReviewDraft({...base,rows:[row]})).toMatchObject({ok:true,draft:{lines:[{ingredientId:"oil",quantity:1000,unitCost:null}]}})
    expect(prepareReceiptReviewDraft({...base,rows:[{...row,unitCost:"0"}]})).toMatchObject({ok:false,issues:[{code:"currency",rowId:"r"}]})
    expect(prepareReceiptReviewDraft({...base,currency:"DKK",rows:[{...row,unitCost:"0"}]})).toMatchObject({ok:true,draft:{lines:[{ingredientId:"oil",unitCost:0}]}})
    expect(prepareReceiptReviewDraft({...base,rows:[{...row,quantity:"0"}]})).toMatchObject({ok:false,issues:[{code:"quantity",rowId:"r"}]})
  })
  it("explicit chosen ingredient base unit only; no mass-volume conversion",()=>{
    const line=parseReceivingReceipt([{id:"a",documentId:"d",fileIndex:0,pageNumber:1,source:"pdf-text",text:"OIL 500ml 2 x 5.00 10.00",confidence:null}]).lines[0]
    expect(receiptSuggestedQuantity(line,"mililitros")?.quantity).toBe(1000)
    expect(receiptSuggestedQuantity(line,"litros")?.quantity).toBe(1)
    expect(receiptSuggestedQuantity(line,"gramos")).toBeNull()
    const row={...emptyReceiptReviewRow("r"),ingredientId:"oil",selectedUnit:"litros",quantity:"1"}
    expect(prepareReceiptReviewDraft({...base,rows:[row]})).toMatchObject({ok:false,issues:[{code:"ingredient",rowId:"r"}]})
  })
  it("package snapshot verified arithmetic, no costs if not authorized, exclusion intentional",()=>{
    const row={...emptyReceiptReviewRow("r"),ingredientId:"oil",selectedUnit:"mililitros",quantity:"1000",unitCost:"5",taxRate:"25",package:{presentationId:"pack",packageQuantity:2,packageContent:500,packageUnit:"mililitros"}}
    expect(prepareReceiptReviewDraft({...base,allowCosts:false,currency:"DKK",rows:[row,{...row,excluded:true}]})).toMatchObject({ok:true,draft:{currency:null,lines:[{quantity:1000,unitCost:null,taxRate:null,presentationId:"pack",packageQuantity:2}]}})
    expect(prepareReceiptReviewDraft({...base,currency:"DKK",rows:[{...row,quantity:"900"}]})).toMatchObject({ok:false,issues:[{code:"package",rowId:"r"}]})
    expect(prepareReceiptReviewDraft({...base,currency:"DKK",rows:[row],reviewed:false})).toMatchObject({ok:false,issues:[{code:"review"}]})
  })
})
