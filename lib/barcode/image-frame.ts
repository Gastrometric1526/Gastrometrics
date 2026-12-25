import type { PixelFrame } from "./reader"
export const BARCODE_FILE_LIMIT=12*1024*1024
export const BARCODE_IMAGE_LIMIT=24_000_000
const MAX_IMAGE_DIMENSION=12000
export type ImageDimensions={width:number;height:number;type:"png"|"jpeg"|"webp"}
function dimensions(width:number,height:number,type:ImageDimensions["type"]):ImageDimensions|null{
  return Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width<=MAX_IMAGE_DIMENSION&&height<=MAX_IMAGE_DIMENSION&&width*height<=BARCODE_IMAGE_LIMIT?{width,height,type}:null
}
const ascii=(x:Uint8Array,i:number,n:number)=>String.fromCharCode(...x.subarray(i,i+n))
/** Inspect raster header before browser decompression. No SVG, remote URL,
 * HTML or arbitrary document decoder. Bounds also guard decompression bombs. */
export function inspectBarcodeImage(bytes:Uint8Array):ImageDimensions|null{
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(bytes.length>=24&&[137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)&&ascii(bytes,12,4)==="IHDR"&&v.getUint32(8)===13)return dimensions(v.getUint32(16),v.getUint32(20),"png")
  if(bytes.length>=4&&bytes[0]===0xff&&bytes[1]===0xd8){
    for(let i=2;i+3<bytes.length;){
      if(bytes[i++]!==0xff)return null
      while(bytes[i]===0xff)i++
      const marker=bytes[i++]
      if(marker===0xda||marker===0xd9)return null
      if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue
      if(i+1>=bytes.length)return null
      const length=v.getUint16(i)
      if(length<2||i+length>bytes.length)return null
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
        return length>=8?dimensions(v.getUint16(i+5),v.getUint16(i+3),"jpeg"):null
      }
      i+=length
    }
    return null
  }
  if(bytes.length>=30&&ascii(bytes,0,4)==="RIFF"&&ascii(bytes,8,4)==="WEBP"){
    const chunk=ascii(bytes,12,4)
    if(chunk==="VP8X")return dimensions(1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16),1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16),"webp")
    if(chunk==="VP8 "&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a)return dimensions(v.getUint16(26,true)&0x3fff,v.getUint16(28,true)&0x3fff,"webp")
    if(chunk==="VP8L"&&bytes[20]===0x2f){const b=v.getUint32(21,true);return dimensions(1+(b&0x3fff),1+((b>>>14)&0x3fff),"webp")}
  }
  return null
}
export function fitFrame(width:number,height:number,maxEdge=1600){
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)throw new Error("invalid-image")
  const scale=Math.min(1,maxEdge/Math.max(width,height))
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))}
}
export function captureFrame(source:CanvasImageSource,width:number,height:number,canvas=document.createElement("canvas"),maxEdge=1600):PixelFrame{
  const size=fitFrame(width,height,maxEdge)
  canvas.width=size.width;canvas.height=size.height
  const ctx=canvas.getContext("2d",{willReadFrequently:true})
  if(!ctx)throw new Error("canvas-unavailable")
  ctx.fillStyle="#fff";ctx.fillRect(0,0,size.width,size.height)
  ctx.drawImage(source,0,0,size.width,size.height)
  const frame=ctx.getImageData(0,0,size.width,size.height)
  return frame
}
function abortCheck(signal?:AbortSignal){if(signal?.aborted)throw new DOMException("Aborted","AbortError")}
export async function frameFromBarcodeFile(file:File,signal?:AbortSignal):Promise<PixelFrame>{
  abortCheck(signal)
  if(!file.size||file.size>BARCODE_FILE_LIMIT)throw new Error("file-size")
  const bytes=new Uint8Array(await file.arrayBuffer());abortCheck(signal)
  const meta=inspectBarcodeImage(bytes)
  if(!meta)throw new Error("invalid-image")
  if(typeof createImageBitmap==="function"){
    let image:ImageBitmap|undefined
    try{
      const size=fitFrame(meta.width,meta.height)
      image=await createImageBitmap(file,{resizeWidth:size.width,resizeHeight:size.height,resizeQuality:"high",imageOrientation:"none"})
      abortCheck(signal)
      return captureFrame(image,image.width,image.height)
    }catch(error){abortCheck(signal);if(error instanceof DOMException&&error.name==="AbortError")throw error}
    finally{image?.close()}
  }
  // Older Safari: bounded raster only, object URL revoked even on abort/error.
  const url=URL.createObjectURL(file),img=new Image()
  try{
    await new Promise<void>((resolve,reject)=>{
      const cleanup=()=>signal?.removeEventListener("abort",cancel)
      const cancel=()=>{cleanup();img.src="";reject(new DOMException("Aborted","AbortError"))}
      img.onload=()=>{cleanup();resolve()}
      img.onerror=()=>{cleanup();reject(new Error("invalid-image"))}
      signal?.addEventListener("abort",cancel,{once:true});if(signal?.aborted){cancel();return}
      img.src=url
    })
    abortCheck(signal)
    return captureFrame(img,img.naturalWidth,img.naturalHeight)
  }finally{img.src="";URL.revokeObjectURL(url)}
}
