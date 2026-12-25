import { describe, expect, it } from "vitest"
import { parsePublicProductHint, publicLookupCode, publicProductUrl } from "./public-product-hint"
import { gtinCheckDigit } from "./identity"
const canonical = "04006381333931"
const payload = { code:"4006381333931", status:1, product:{ code:"4006381333931", product_name:"Test oil", brands:"Example", quantity:"2 × 500 ml", product_quantity:"1000", product_quantity_unit:"ml",
  price:123, supplier:"never", ingredients_text:"never", image_front_url:"https://bad.example" } }
describe("public product hints",()=>{
  it("uses only the normalized GTIN and exact returned product",()=>{
    expect(publicLookupCode(canonical)).toBe("4006381333931")
    const url=publicProductUrl(canonical)!
    expect(url.origin).toBe("https://world.openfoodfacts.org")
    expect(url.pathname).toBe("/api/v3.6/product/4006381333931.json")
    expect(parsePublicProductHint(payload,canonical)).toEqual({status:"found",hint:{source:"open-food-facts",code:canonical,name:"Test oil",brand:"Example",quantityLabel:"2 × 500 ml",content:{amount:1000,unit:"mililitros"}}})
    expect(parsePublicProductHint({...payload,code:"5701234567899"},canonical)).toEqual({status:"unavailable"})
  })
  it("rejects malformed, private, internal, coupon, variable-weight and invalid checksums",()=>{
    const check=(s:string)=>s+gtinCheckDigit(s)
    for(const code of ["GM-I-ABC","https://example.test", "04006381333930", check("0020123456789"),check("0050123456789"),check("9570123456789"),"00000000000000"])expect(publicLookupCode(code)).toBeNull()
  })
  it("never guesses physical amount from loose label text or incompatible information",()=>{
    const p=(product:object)=>parsePublicProductHint({code:payload.code,product:{...payload.product,...product}},canonical)
    for(const changes of [{product_quantity_unit:"oz"},{product_quantity:"unknown"},{product_quantity:"-500"},{product_quantity:Infinity},{quantity:""}])expect(p(changes)).toMatchObject({status:"found",hint:{content:null}})
    expect(parsePublicProductHint({status:0},canonical)).toEqual({status:"not_found"})
    expect(p({obsolete:"1"})).toEqual({status:"not_found"})
  })
})
