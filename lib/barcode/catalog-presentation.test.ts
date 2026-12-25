import {describe,it,expect} from "vitest"
import {matchBarcode,type BarcodeBinding} from "./catalog"
import {confirmBarcodeQuantity,physicalUnitFactor,calculatePackContent,suggestExistingPresentation} from "./presentation"
import {normalizeBarcode,type BarcodeIdentity} from "./identity"
const norm=normalizeBarcode("5701234567899","EAN13")
if(!norm.ok)throw Error()
const identity=norm.identity
const row:BarcodeBinding={id:"alias",owner_id:"owner",business_id:"business",ingredient_id:"ingredient",product_id:null,recipe_id:null,presentation_id:"small",kind:"gtin",canonical:identity.canonical,provider_id:null,market:null,archived_at:null}
const scope={ownerId:"owner",businessId:"business"}
describe("scoped exact lookup",()=>{
  it("does not reveal a different owner or business, nor guess another presentation",()=>{
    expect(matchBarcode([{...row,owner_id:"other"}],scope,identity)).toEqual({status:"unknown",matches:[]})
    expect(matchBarcode([{...row,business_id:null}],scope,identity)).toEqual({status:"unknown",matches:[]})
    expect(matchBarcode([row],scope,identity)).toMatchObject({status:"matched"})
    expect(matchBarcode([row,{...row,id:"big",presentation_id:"big"}],scope,identity)).toMatchObject({status:"ambiguous"})
    expect(matchBarcode([row],scope,identity,{targetIds:new Set(["elsewhere"])})).toEqual({status:"out_of_scope",matches:[]})
    expect(matchBarcode([row],scope,identity,{targetKinds:["product"]})).toEqual({status:"out_of_scope",matches:[]})
  })
  it("keeps archived labels and rejects a conflicting archived/active mapping",()=>{
    const archived={...row,archived_at:"2026-12-01"}
    expect(matchBarcode([archived],scope,identity)).toMatchObject({status:"archived"})
    expect(matchBarcode([archived,{...row,id:"new",presentation_id:"new"}],scope,identity)).toMatchObject({status:"ambiguous"})
  })
  it("matches exact private code only for same supplier and market",()=>{
    const code:BarcodeIdentity={kind:"private",canonical:"ABC-1",format:"Code128",providerId:"p",market:"DK",requiresQuantity:true}
    const privateRow={...row,kind:"private" as const,canonical:"ABC-1",provider_id:"p",market:"DK"}
    expect(matchBarcode([privateRow],scope,code)).toMatchObject({status:"matched"})
    expect(matchBarcode([{...privateRow,provider_id:"q"}],scope,code)).toEqual({status:"unknown",matches:[]})
    expect(matchBarcode([{...privateRow,market:"HN"}],scope,code)).toEqual({status:"unknown",matches:[]})
  })
})
describe("physical presentation snapshots",()=>{
  const p={id:"small",ingredient_id:"ingredient",label:"Botella",unit:"mililitros" as const,content:500,archived_at:null}
  const input={ingredientId:"ingredient",currentUnit:"litros" as const,mode:"package" as const,presentation:p,quantity:2}
  it("uses physical content exactly once and never rewrites historical factor on changes",()=>{
    const before=confirmBarcodeQuantity(input)
    expect(before).toMatchObject({ok:true,snapshot:{quantity:1,packageQuantity:2,packageContent:500,unit:"litros"}})
    const after=confirmBarcodeQuantity({...input,presentation:{...p,id:"large",content:1000}})
    expect(after).toMatchObject({ok:true,snapshot:{quantity:2,packageContent:1000}})
    if(!before.ok)throw Error();expect(before.snapshot.presentationId).toBe("small");expect(before.snapshot.quantity).toBe(1)
    expect(Object.isFrozen(before.snapshot)).toBe(true)
    expect(calculatedBox()).toBe(3000)
    function calculatedBox(){return calculatePackContent(6,500)}
  })
  it("allows explicit base quantities, zero counts, and unknown presentations only in base mode",()=>{
    expect(confirmBarcodeQuantity({...input,mode:"base",presentation:null,quantity:0,allowZero:true})).toMatchObject({ok:true,snapshot:{quantity:0,unit:"litros"}})
    expect(confirmBarcodeQuantity({...input,presentation:null})).toEqual({ok:false,reason:"missing-presentation"})
    expect(confirmBarcodeQuantity({...input,requiresQuantity:true})).toEqual({ok:false,reason:"explicit-quantity-required"})
    expect(confirmBarcodeQuantity({...input,quantity:-1})).toEqual({ok:false,reason:"invalid-quantity"})
    expect(confirmBarcodeQuantity({...input,quantity:0})).toEqual({ok:false,reason:"invalid-quantity"})
    expect(confirmBarcodeQuantity({...input,quantity:Infinity})).toEqual({ok:false,reason:"invalid-quantity"})
  })
  it("same-dimension conversion only; no guessing density or archived factors",()=>{
    expect(physicalUnitFactor("kilogramos","gramos")).toBe(1000)
    expect(physicalUnitFactor("litros","gramos")).toBeNull()
    expect(physicalUnitFactor("unidad","gramos")).toBeNull()
    expect(confirmBarcodeQuantity({...input,currentUnit:"gramos"})).toEqual({ok:false,reason:"unit-incompatible"})
    expect(confirmBarcodeQuantity({...input,presentation:{...p,archived_at:"2026"}})).toEqual({ok:false,reason:"archived"})
    expect(suggestExistingPresentation({unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:300,purchasePrice:10,pricePerUnit:1,lastUpdated:""}})).toMatchObject({content:500,requiresConfirmation:true})
  })
})
