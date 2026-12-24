// @vitest-environment node
import {describe,it,expect,beforeAll} from "vitest"
import {readFileSync} from "node:fs"
import {createRequire} from "node:module"
import {resolve} from "node:path"
import {createCanvas,loadImage} from "@napi-rs/canvas"
import {prepareZXingModule as prepareWriter,writeBarcode,type WriterOptions} from "zxing-wasm/writer"
import {decodeBarcodePixels,prepareReader,validateFrame,type PixelFrame} from "./reader"
import {gtinCheckDigit,normalizeBarcode} from "./identity"
const require=createRequire(import.meta.url)
const wasm=readFileSync(require.resolve("zxing-wasm/reader/zxing_reader.wasm"))
const dir=resolve(process.cwd(),"lib/barcode/__fixtures__")
async function frame(input:Buffer|string):Promise<PixelFrame>{
  const image=await loadImage(input)
  const canvas=createCanvas(image.width,image.height),ctx=canvas.getContext("2d")
  ctx.fillStyle="#fff";ctx.fillRect(0,0,image.width,image.height);ctx.drawImage(image,0,0)
  return ctx.getImageData(0,0,image.width,image.height) as PixelFrame
}
async function encode(value:string,options:WriterOptions){
  const result=await writeBarcode(value,{scale:3,...options})
  if(result.error||!result.image)throw Error(result.error||"no-image")
  return Buffer.from(await result.image.arrayBuffer())
}
describe("actual pinned ZXing-WASM decoder (local bytes only)",()=>{
  beforeAll(async()=>{
    await expect(prepareReader(new Uint8Array(958792))).rejects.toThrow("reader-integrity")
    await prepareReader(wasm)
    const writer=readFileSync(require.resolve("zxing-wasm/writer/zxing_writer.wasm"))
    await prepareWriter({overrides:{wasmBinary:new Uint8Array(writer).buffer,locateFile:name=>{if(name==="zxing_writer.wasm")return name;throw Error("unexpected writer asset")}},fireImmediately:true})
  })
  it("rejects all wrong/negative reads over deterministic 63-image retail corpus",async()=>{
    const fixtures=JSON.parse(readFileSync(resolve(dir,"manifest.json"),"utf8")) as Array<{file:string;expected:string|null;kind:string}>
    let correct=0,negative=0,miss=0
    for(const f of fixtures){
      const result=await decodeBarcodePixels(await frame(resolve(dir,f.file)))
      if(!f.expected){expect(result.kind,f.file).not.toBe("found");negative++;continue}
      const expected=normalizeBarcode(f.expected,f.expected.length===8?"EAN8":"EAN13")
      if(!expected.ok)throw Error(f.file)
      if(result.kind==="found"){
        expect(result.identity.canonical,f.file).toBe(expected.identity.canonical)
        expect(result.identity.kind,f.file).toBe("gtin")
        correct++
      }else miss++
    }
    expect(negative).toBe(10);expect(correct+miss).toBe(63)
    expect(correct).toBeGreaterThanOrEqual(58)
    process.stdout.write("Pinned production decoder synthetic retail: "+JSON.stringify({correct,miss,negative})+"\n")
  },30000)
  it("decodes actual UPC-E, GTIN-14 ITF and Code128 opaque internal labels",async()=>{
    for(const [text,format,canonical] of [
      ["01234558","UPCE","00012345000058"],
      ["1570123456789"+gtinCheckDigit("1570123456789"),"ITF","1570123456789"+gtinCheckDigit("1570123456789")],
      ["GM-I-ABCDEFGHIJKLMNOPQRSTUVWXYZ","Code128","GM-I-ABCDEFGHIJKLMNOPQRSTUVWXYZ"],
      ["GM-P-ABCDEFGHIJKLMNOPQRSTUVWXYZ","Code128","GM-P-ABCDEFGHIJKLMNOPQRSTUVWXYZ"],
      ["GM-R-ABCDEFGHIJKLMNOPQRSTUVWXYZ","Code128","GM-R-ABCDEFGHIJKLMNOPQRSTUVWXYZ"],
      ["GM-L-ABCDEFGHIJKLMNOPQRSTUVWXYZ","Code128","GM-L-ABCDEFGHIJKLMNOPQRSTUVWXYZ"],
    ] as const){
      const png=await encode(text,{format})
      const found=await decodeBarcodePixels(await frame(png))
      expect(found,text).toMatchObject({kind:"found",identity:{canonical}})
    }
  })
  it("explicit GS1 DataMatrix and GS1 Code128, no arbitrary QR link or non-GS1 DataMatrix",async()=>{
    for(const format of ["DataMatrix","Code128"] as const){
      const png=await encode("(01)05701234567899(3103)001500(17)271231(10)LOT",{format,options:"gs1"})
      const found=await decodeBarcodePixels(await frame(png))
      expect(found).toMatchObject({kind:"found",identity:{canonical:"05701234567899",gs1:{weight:{value:1.5,unit:"kilogramos"},expiry:"271231",lot:"LOT"},requiresQuantity:true}})
    }
    for(const format of ["QRCode","DataMatrix","Code128"] as const){
      const png=await encode("https://example.test/evil",{format})
      expect((await decodeBarcodePixels(await frame(png))).kind).not.toBe("found")
    }
  })
  it("rejects distinct simultaneous barcodes, not an arbitrary first result",async()=>{
    const a=await loadImage(resolve(dir,"fixtures/5701234567899-clean.png")),b=await loadImage(resolve(dir,"fixtures/7501234567893-clean.png"))
    const canvas=createCanvas(a.width+b.width+40,Math.max(a.height,b.height)),ctx=canvas.getContext("2d")
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(a,0,0);ctx.drawImage(b,a.width+40,0)
    expect(await decodeBarcodePixels(ctx.getImageData(0,0,canvas.width,canvas.height) as PixelFrame)).toEqual({kind:"ambiguous"})
  })
  it("invalid or oversize frame never reaches the decoder",()=>{
    expect(()=>validateFrame({width:2000,height:100,data:new Uint8ClampedArray(4)})).toThrow("invalid-frame")
    expect(()=>validateFrame({width:1,height:1,data:new Uint8ClampedArray(3)})).toThrow("invalid-frame")
  })
})
