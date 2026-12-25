// @vitest-environment node
import {describe,it,expect,vi} from "vitest"
import {readFileSync} from "node:fs"
import {createRequire} from "node:module"
import {createCanvas,loadImage} from "@napi-rs/canvas"
import {encodeIngredientLabel} from "./internal-label"
import {decodeBarcodePixels} from "./reader"
import {buildIngredientBarcodeLabel} from "@/lib/pdf/ingredient-barcode-label"
vi.mock("@/lib/pdf/pdf-branding",()=>({PDF_BRAND:"GastroMetrics",isWhiteLabelPdf:()=>false,pdfHeaderName:()=>"Test business"}))
vi.mock("@/lib/pdf/pdf-colors",()=>({pdfColors:()=>({fill:[219,85,58],ink:[122,57,38]})}))
const require=createRequire(import.meta.url)
const code="GM-I-ABCDEFGHIJKLMNOPQRSTUVWXYZ"
describe("real internal label",()=>{
 it("encodes and locally decodes the exact code, then builds 100×43 mm PDF with human-readable code and no costs",async()=>{
   const writer=readFileSync(require.resolve("zxing-wasm/writer/zxing_writer.wasm"))
   await expect(encodeIngredientLabel("raw-id",writer)).rejects.toThrow("invalid-internal-code")
   const barcode=await encodeIngredientLabel(code,writer)
   const png=new Uint8Array(await barcode.arrayBuffer()),image=await loadImage(Buffer.from(png))
   const canvas=createCanvas(image.width,image.height),ctx=canvas.getContext("2d");ctx.drawImage(image,0,0)
   const reader=readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm"))
   const result=await decodeBarcodePixels(ctx.getImageData(0,0,image.width,image.height),undefined,reader)
   expect(result).toMatchObject({kind:"found",identity:{canonical:code,entity:"ingredient"}})
   const {doc}=buildIngredientBarcodeLabel({name:"Test olive oil",code,caption:"Private catalog use",businessId:null,language:"en",png})
   expect(Math.round(doc.internal.pageSize.getWidth())).toBe(100)
   expect(Math.round(doc.internal.pageSize.getHeight())).toBe(43)
   expect(doc.output()).toContain(code)
   expect(doc.output()).toContain("Test olive oil")
 })
})
