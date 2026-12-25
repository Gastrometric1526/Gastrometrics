import {describe,it,expect} from "vitest"
import {normalizeBarcode,expandUPCE,gtinCheckDigit,validGTIN,generateInternalBarcode,gtinScope} from "./identity"
const context={providerId:"00000000-0000-0000-0000-000000000001",market:"DK"}
const gtin=(body:string)=>body+gtinCheckDigit(body)
describe("exact barcode identity",()=>{
  it("normalizes the same UPC-A/EAN-13/GTIN-14 without losing zeros or packaging indicators",()=>{
    for(const [text,format] of [["123456789012","UPCA"],["0123456789012","EAN13"],["00123456789012","GTIN"]] as const){
      const value=normalizeBarcode(text,format)
      expect(value).toMatchObject({ok:true,identity:{kind:"gtin",canonical:"00123456789012"}})
    }
    const a=normalizeBarcode(gtin("1570123456789"),"ITF14")
    expect(a).toMatchObject({ok:true,identity:{canonical:"1570123456789"+gtinCheckDigit("1570123456789")}})
  })
  it("validates all supported checksums and rejects malformed or numeric coercion",()=>{
    for(const raw of ["5701234567899","7501234567893","7891234567895","0123456789050","8480012345672","12345670","96385074"]){
      expect(validGTIN(raw)).toBe(true)
      expect(validGTIN(raw.slice(0,-1)+String((Number(raw.at(-1))+1)%10))).toBe(false)
    }
    expect(normalizeBarcode("5701234567890","EAN13")).toEqual({ok:false,reason:"invalid-checksum"})
    expect(normalizeBarcode("00000000","EAN8")).toEqual({ok:false,reason:"invalid-checksum"})
    expect(normalizeBarcode("５７０１２３４５６７８９９","EAN13")).toEqual({ok:false,reason:"invalid-format"})
    expect(normalizeBarcode(12345670 as unknown as string)).toEqual({ok:false,reason:"invalid-format"})
  })
  it("expands UPC-E using each suppression pattern and validates printed check digit",()=>{
    const cases:[string,string][]=[["0123450","01200000345"],["0123451","01210000345"],["0123452","01220000345"],["0123453","01230000045"],["0123454","01234000005"],["0123455","01234500005"]]
    for(const [compressed,expanded] of cases){
      const check=gtinCheckDigit(expanded)!
      expect(expandUPCE(compressed+check)).toBe(expanded+check)
      expect(expandUPCE(compressed+String((Number(check)+1)%10))).toBeNull()
    }
    expect(expandUPCE("01234558")).toBe("012345000058")
    expect(expandUPCE("0123455")).toBeNull()
    expect(expandUPCE("21234558")).toBeNull()
    expect(normalizeBarcode("01234558","UPCE")).toMatchObject({ok:true,identity:{canonical:"00012345000058"}})
  })
  it("refuses ambiguous manual 8-digit format",()=>{
    const candidate=Array.from({length:100000},(_,i)=>"0"+String(i).padStart(6,"0")).map(x=>x+gtinCheckDigit(x)).find(x=>validGTIN(x)&&expandUPCE(x)&&x.padStart(14,"0")!==expandUPCE(x)!.padStart(14,"0"))
    expect(candidate).toBeTruthy()
    expect(normalizeBarcode(candidate!,"manual",context)).toEqual({ok:false,reason:"ambiguous-format"})
  })
  it("never treats restricted/private, variable measure or coupons as an ordinary globally registered pack",()=>{
    for(const raw of [gtin("020123456789"),gtin("040123456789"),gtin("200123456789"),gtin("0123456"),gtin("2123456")]){
      const canonical=raw.padStart(14,"0")
      expect(gtinScope(canonical)).toBe("restricted")
      const format=raw.length===8?"EAN8":"EAN13"
      expect(normalizeBarcode(raw,format)).toEqual({ok:false,reason:"context-required"})
      expect(normalizeBarcode(raw,format,context)).toMatchObject({ok:true,identity:{kind:"private",canonical,providerId:context.providerId,market:"DK",requiresQuantity:true}})
    }
    expect(normalizeBarcode(gtin("050123456789"),"EAN13")).toEqual({ok:false,reason:"coupon"})
    expect(normalizeBarcode(gtin("9570123456789"),"GTIN")).toMatchObject({ok:true,identity:{requiresQuantity:true}})
    expect(normalizeBarcode("ABC-001","Code128",context)).toMatchObject({ok:true,identity:{kind:"private",canonical:"ABC-001"}})
    expect(normalizeBarcode("abc-001","Code128",context)).toMatchObject({ok:true,identity:{kind:"private",canonical:"abc-001"}})
    expect(normalizeBarcode("ABC-001","Code128",{...context,market:"dk"})).toEqual({ok:false,reason:"context-required"})
  })
  it("opaque labels are generated randomly, never customer data, and QR/count labels cannot be confused with items",()=>{
    const generated=Array.from({length:20},()=>generateInternalBarcode("ingredient"))
    expect(new Set(generated).size).toBe(20)
    for(const label of generated)expect(normalizeBarcode(label,"Code128")).toMatchObject({ok:true,identity:{kind:"internal",entity:"ingredient",canonical:label}})
    expect(normalizeBarcode("GM-I-raw-ingredient-id","Code128",context)).toEqual({ok:false,reason:"invalid-format"})
    expect(normalizeBarcode("GMCOUNT:42","manual",context)).toEqual({ok:false,reason:"count-sheet"})
    expect(normalizeBarcode("https://example.test/","Code128",context)).toEqual({ok:false,reason:"unsupported"})
    expect(normalizeBarcode("5701234567899","QRCode",context)).toEqual({ok:false,reason:"unsupported"})
  })
  it("extracts only validated GS1 AIs and never guesses fields",()=>{
    const canonical="05701234567899"
    expect(normalizeBarcode("]C101"+canonical+"31030015001727123110LOT-001","GS1")).toMatchObject({ok:true,identity:{canonical,requiresQuantity:true,gs1:{weight:{value:1.5,unit:"kilogramos"},expiry:"271231",lot:"LOT-001"}}})
    expect(normalizeBarcode("(01)"+canonical+"(10)LOT(30)5","manual")).toMatchObject({ok:true,identity:{gs1:{lot:"LOT",count:5}}})
    expect(normalizeBarcode("]d201"+canonical+"10LOT17271231","GS1")).toMatchObject({ok:true,identity:{gs1:{lot:"LOT17271231"}}})
    expect(normalizeBarcode("(01)"+canonical+"(17)270231","GS1")).toEqual({ok:false,reason:"invalid-format"})
    expect(normalizeBarcode("(01)"+canonical+"(99)untrusted","GS1")).toEqual({ok:false,reason:"unsupported-gs1"})
  })
})
