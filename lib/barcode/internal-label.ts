import {prepareZXingModule,writeBarcode,ZXING_WASM_SHA256} from "zxing-wasm/writer"
import {normalizeBarcode} from "./identity"
const PATH="/barcode/zxing_writer.wasm"
const HASH="360244f0ae18bbdb285f89f76e93ae4cc9c1983c1accec73e2b2bbea59a4486c"
let ready:Promise<unknown>|undefined
export function prepareBarcodeWriter(wasm?:Uint8Array):Promise<unknown>{
 if(!ready)ready=(async()=>{
  if(ZXING_WASM_SHA256!==HASH)throw Error("writer-integrity")
  const response=wasm?null:await fetch(PATH,{credentials:"omit",redirect:"error",cache:"force-cache"})
  if(response&&!response.ok)throw Error("writer-unavailable")
  const bytes=new Uint8Array(wasm??await response!.arrayBuffer())
  if(bytes.length!==554550)throw Error("writer-integrity")
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("")
  if(hash!==HASH)throw Error("writer-integrity")
  return prepareZXingModule({overrides:{wasmBinary:bytes.buffer,locateFile:name=>{if(name=== "zxing_writer.wasm")return PATH;throw Error("unexpected writer asset")}},fireImmediately:true})
 })().catch(error=>{ready=undefined;throw error})
 return ready
}
/** Produces actual Code128 only for the server-issued opaque ingredient code.
 * The label is never a fabricated QR, GTIN or raw database identifier. */
export async function encodeIngredientLabel(code:string,wasm?:Uint8Array):Promise<Blob>{
 const identity=normalizeBarcode(code,"Code128")
 if(!identity.ok||identity.identity.kind!=="internal"||identity.identity.entity!=="ingredient")throw Error("invalid-internal-code")
 await prepareBarcodeWriter(wasm)
 const result=await writeBarcode(code,{format:"Code128",scale:3,addQuietZones:true,addHRT:false})
 if(result.error||!result.image||result.image.size===0)throw Error("label-unavailable")
 return result.image
}
