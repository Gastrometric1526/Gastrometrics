/** Fail-closed limits: split the original in groups; never read only the first pages. */
export const RECEIPT_MAX_FILES = 20
export const RECEIPT_MAX_PAGES = 20
export const RECEIPT_MAX_FILE_BYTES = 20 * 1024 * 1024
export const RECEIPT_MAX_BATCH_BYTES = 50 * 1024 * 1024
export const RECEIPT_MAX_DECODED_PIXELS = 50_000_000
export type ReceiptReadErrorCode = "file_limit"|"page_limit"|"file_size_limit"|"batch_size_limit"|"image_size_limit"|"unsupported_file"|"text_limit"|"read_failed"
export class ReceiptReadError extends Error {
  constructor(public readonly code:ReceiptReadErrorCode, public readonly fileIndex?:number,public readonly pageNumber?:number) {
    super(code);this.name="ReceiptReadError"
  }
}

/** Long vertical/horizontal receipt strips: keep readable resolution and overlap. */
export interface ReceiptImageSlice {x:number;y:number;width:number;height:number}
export function planReceiptImageSlices(width:number,height:number,maxSections=RECEIPT_MAX_PAGES):ReceiptImageSlice[]{
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width*height>RECEIPT_MAX_DECODED_PIXELS)throw new ReceiptReadError("image_size_limit")
  if(maxSections<1)throw new ReceiptReadError("page_limit")
  const vertical=height>=width,long=Math.max(width,height),short=Math.min(width,height)
  const chunk=Math.min(long,Math.max(1,Math.floor(short*3)))
  if(long<=chunk)return [{x:0,y:0,width,height}]
  const stride=Math.max(1,Math.floor(chunk*.84))
  const slices:ReceiptImageSlice[]=[]
  for(let offset=0;offset<long;offset+=stride){
    const end=Math.min(long,offset+chunk)
    slices.push(vertical?{x:0,y:offset,width,height:end-offset}:{x:offset,y:0,width:end-offset,height})
    if(slices.length>maxSections)throw new ReceiptReadError("page_limit")
    if(end===long)break
  }
  return slices
}
