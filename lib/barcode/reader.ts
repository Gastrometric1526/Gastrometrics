import { prepareZXingModule,readBarcodes,ZXING_WASM_SHA256,type ReadResult } from "zxing-wasm/reader"
import { normalizeBarcode,barcodeIdentityKey,type BarcodeFormat,type BarcodeIdentity,type BarcodeNormalization,type PrivateCodeContext } from "./identity"

export const ZXING_READER_PATH="/barcode/zxing_reader.wasm"
export const ZXING_READER_HASH="98354cd653ca45dd875673c34ab4b0e995672f3eda758d6ab79a1ed8b77811f1"
export const MAX_FRAME_EDGE=1600
export const MAX_FRAME_PIXELS=MAX_FRAME_EDGE*MAX_FRAME_EDGE
export type PixelFrame={width:number;height:number;data:Uint8ClampedArray}
export type BarcodeDecodeResult={kind:"found";identity:BarcodeIdentity}|{kind:"none"|"ambiguous"}|{kind:"invalid";reason:string}
const allowed=["EAN8","EAN13","UPCA","UPCE","ITF14","ITF","Code128","DataMatrix"] as const
const asFormat=(r:Pick<ReadResult,"format"|"contentType"|"symbologyIdentifier">):BarcodeFormat|null=>{
  if((r.format==="Code128"||r.format==="DataMatrix")&&(r.contentType==="GS1"||["]C1","]d2"].includes(r.symbologyIdentifier)))return "GS1"
  return (allowed as readonly string[]).includes(r.format)?r.format as BarcodeFormat:null
}
export function normalizeRead(r:Pick<ReadResult,"format"|"contentType"|"symbologyIdentifier"|"text"|"isValid"|"readerInit"|"sequenceSize"|"extra">,context?:PrivateCodeContext):BarcodeNormalization{
  if(!r.isValid||r.readerInit||r.sequenceSize>=0)return {ok:false,reason:"unsupported"}
  const format=asFormat(r)
  if(!format)return {ok:false,reason:"unsupported"}
  // ZXing may expand UPC-E in its main result and supply the original in extra.
  if(format==="UPCE"&&(r.text.length===12||r.text.length===13&&r.text.startsWith("0"))){
    const expandedFormat=r.text.length===13?"EAN13":"UPCA"
    try{
      const extra=JSON.parse(r.extra||"{}")
      if(extra.UPCE!==undefined){
        const decoded=normalizeBarcode(extra.UPCE,"UPCE",context),expanded=normalizeBarcode(r.text,expandedFormat,context)
        if(!decoded.ok||!expanded.ok||decoded.identity.canonical!==expanded.identity.canonical)return {ok:false,reason:"invalid-checksum"}
        return decoded
      }
    }catch{return {ok:false,reason:"invalid-format"}}
    return normalizeBarcode(r.text,expandedFormat,context)
  }
  if(format==="UPCA"&&r.text.length===13&&r.text.startsWith("0"))return normalizeBarcode(r.text,"EAN13",context)
  return normalizeBarcode(r.text,format,context)
}
export function summarizeReads(results:readonly ReadResult[],context?:PrivateCodeContext):BarcodeDecodeResult{
  if(!results.length)return {kind:"none"}
  if(results.length>=16)return {kind:"ambiguous"} // capped result set cannot prove uniqueness
  const valid=new Map<string,BarcodeIdentity>()
  let invalid:string|null=null
  for(const r of results){
    const value=normalizeRead(r,context)
    if(!value.ok){invalid=value.reason;continue}
    valid.set(barcodeIdentityKey(value.identity),value.identity)
  }
  if(valid.size>1||valid.size&&invalid)return {kind:"ambiguous"}
  if(valid.size===1)return {kind:"found",identity:[...valid.values()][0]}
  return {kind:"invalid",reason:invalid??"unsupported"}
}
export function validateFrame(frame:PixelFrame):void{
  if(!Number.isInteger(frame.width)||!Number.isInteger(frame.height)||frame.width<1||frame.height<1||
    frame.width>MAX_FRAME_EDGE||frame.height>MAX_FRAME_EDGE||frame.width*frame.height>MAX_FRAME_PIXELS||
    !(frame.data instanceof Uint8ClampedArray)||frame.data.length!==frame.width*frame.height*4)throw new Error("invalid-frame")
}
/** Contrast stretch is a second local read attempt only when nothing decoded.
 * Transparent pixels are composited onto white; no content is inferred. */
export function contrastFrame(frame:PixelFrame):PixelFrame{
  validateFrame(frame)
  const gray=new Uint8Array(frame.width*frame.height),filtered=new Uint8Array(gray.length),hist=new Uint32Array(256)
  for(let i=0;i<gray.length;i++){
    const a=frame.data[4*i+3]/255
    gray[i]=Math.round((0.299*frame.data[4*i]+0.587*frame.data[4*i+1]+0.114*frame.data[4*i+2])*a+255*(1-a))
  }
  // 3×3 median removes isolated sensor noise without inventing code bars.
  // Scratch storage is reused, and all dimensions were bounded before reading.
  const values=new Uint8Array(9)
  for(let y=0;y<frame.height;y++){
    const y0=Math.max(0,y-1)*frame.width,y1=y*frame.width,y2=Math.min(frame.height-1,y+1)*frame.width
    for(let x=0;x<frame.width;x++){
      const l=Math.max(0,x-1),r=Math.min(frame.width-1,x+1)
      values[0]=gray[y0+l];values[1]=gray[y0+x];values[2]=gray[y0+r]
      values[3]=gray[y1+l];values[4]=gray[y1+x];values[5]=gray[y1+r]
      values[6]=gray[y2+l];values[7]=gray[y2+x];values[8]=gray[y2+r]
      // Insertion sort nine bytes, no per-pixel allocation.
      for(let j=1;j<9;j++){const v=values[j];let k=j-1;while(k>=0&&values[k]>v){values[k+1]=values[k];k--}values[k+1]=v}
      const median=values[4];filtered[y1+x]=median;hist[median]++
    }
  }
  let low=0,high=255,sum=0
  const trim=Math.floor(gray.length*.005)
  for(;low<255;low++){sum+=hist[low];if(sum>trim)break}
  sum=0;for(;high>0;high--){sum+=hist[high];if(sum>trim)break}
  if(high-low<12){low=0;high=255}
  const out=new Uint8ClampedArray(frame.data.length),scale=255/(high-low)
  for(let i=0;i<gray.length;i++){const value=(filtered[i]-low)*scale;out[4*i]=out[4*i+1]=out[4*i+2]=value;out[4*i+3]=255}
  return {width:frame.width,height:frame.height,data:out}
}
let ready:Promise<unknown>|undefined
export function prepareReader(wasm?:Uint8Array):Promise<unknown>{
  if(!ready)ready=(async()=>{
    if(ZXING_WASM_SHA256!==ZXING_READER_HASH)throw new Error("reader-version-mismatch")
    // Never use the package's built-in CDN fallback. The byte array is verified
    // at runtime as well as install/build, redirects refused, credentials omitted.
    const response=wasm?null:await fetch(ZXING_READER_PATH,{credentials:"omit",redirect:"error",cache:"force-cache"})
    if(response&&!response.ok)throw new Error("reader-unavailable")
    const bytes=wasm??new Uint8Array(await response!.arrayBuffer())
    if(bytes.byteLength!==958792)throw new Error("reader-integrity")
    const hash=await crypto.subtle.digest("SHA-256",new Uint8Array(bytes))
    const hex=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("")
    if(hex!==ZXING_READER_HASH)throw new Error("reader-integrity")
    return prepareZXingModule({overrides:{wasmBinary:new Uint8Array(bytes).buffer,locateFile:name=>{if(name==="zxing_reader.wasm")return ZXING_READER_PATH;throw new Error("unexpected-reader-asset")}},fireImmediately:true})
  })().catch(error=>{ready=undefined;throw error})
  return ready
}
export async function decodeBarcodePixels(frame:PixelFrame,context?:PrivateCodeContext,wasm?:Uint8Array):Promise<BarcodeDecodeResult>{
  validateFrame(frame);await prepareReader(wasm)
  const options={formats:[...allowed],tryHarder:true,tryRotate:true,tryInvert:true,returnErrors:false,maxNumberOfSymbols:16,validateOptionalChecksum:true,textMode:"Plain" as const}
  const scan=async(f:PixelFrame)=>summarizeReads(await readBarcodes(f as ImageData,options),context)
  const first=await scan(frame)
  return first.kind==="none"?scan(contrastFrame(frame)):first
}
