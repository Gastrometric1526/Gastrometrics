import {describe,it,expect} from "vitest"
import {productRef} from "@/lib/products"
import {saleLookup,validateSaleScanLines} from "./barcode-sale-adapter"
import type {BarcodeMatch} from "./barcode-catalog-contract"
import type {ScannerLine} from "@/components/barcode/contextual-scanner"
const match:BarcodeMatch={aliasId:"a",label:"Tea",ingredientId:"tea",productId:"product",recipeId:null,presentationId:null,unit:"unidad",content:null,ingredientUnit:"unidad",requiresQuantity:true,archived:false,kind:"gtin",canonical:"00057012345678"}
const line:ScannerLine={identity:{kind:"gtin",canonical:match.canonical,format:"EAN13",requiresQuantity:false},candidate:{id:"sold",label:"Tea",baseUnit:"unidad",factor:null},quantity:2,unitMode:"base",baseQuantity:2}
describe("sale scan restrictions",()=>{
 it("does not infer a product from ingredient or same name",()=>{expect(saleLookup({status:"matched",matches:[{...match,productId:null}]},[{id:"sold",refId:"tea",label:"Tea"}])).toMatchObject({kind:"unavailable"})})
 it("selects exact sale variants explicitly, not first candidate",()=>{expect(saleLookup({status:"matched",matches:[match]},[{id:"a",refId:productRef("product"),label:"Tea",optionLabel:"Menu A"},{id:"b",refId:productRef("product"),label:"Tea",optionLabel:"Menu B"},{id:"c",refId:productRef("product"),label:"Tea",blocked:true}])).toMatchObject({kind:"ambiguous",candidates:[{id:"a"},{id:"b"}]})})
 it("forbids wrong quantity and invalid/revoked candidate",async()=>{const lookup=async()=>({kind:"matched",candidates:[line.candidate]} as const);expect(await validateSaleScanLines([line],lookup,()=>true)).toBe(true);expect(await validateSaleScanLines([{...line,quantity:.5,baseQuantity:.5}],lookup,()=>true)).toBe(false);expect(await validateSaleScanLines([{...line,candidate:{...line.candidate,id:"other"}}],lookup,()=>true)).toBe(false);expect(await validateSaleScanLines([line],lookup,()=>false)).toBe(false)})
})

it("maps stored product IDs to the real sellable recipe adapter, never bare raw IDs; recipe IDs remain unchanged",()=>{
 expect(saleLookup({status:"matched",matches:[match]},[{id:"raw",refId:"product",label:"Tea"},{id:"adapted",refId:productRef("product"),label:"Tea"}])).toMatchObject({kind:"matched",candidates:[{id:"adapted"}]})
 expect(saleLookup({status:"matched",matches:[{...match,productId:null,recipeId:"recipe-id"}]},[{id:"recipe",refId:"recipe-id",label:"Tea"}])).toMatchObject({kind:"matched",candidates:[{id:"recipe"}]})
})
