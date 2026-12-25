import { documentKind,looksLikeText } from "@/lib/file-text"
import { abortOcrWait,throwIfOcrCancelled } from "@/lib/recipe-import/ocr-cancel"
import type { ReceiptSourcePage } from "./receiving-receipt"
import { RECEIPT_MAX_TEXT_LINES,RECEIPT_MAX_TEXT_CHARS } from "./receiving-receipt"
import { RECEIPT_MAX_FILES,RECEIPT_MAX_FILE_BYTES,RECEIPT_MAX_BATCH_BYTES,RECEIPT_MAX_PAGES,ReceiptReadError } from "./receipt-document-limits"

export { RECEIPT_MAX_FILES,RECEIPT_MAX_FILE_BYTES,RECEIPT_MAX_BATCH_BYTES,RECEIPT_MAX_PAGES,ReceiptReadError } from "./receipt-document-limits"
export type { ReceiptSourcePage } from "./receiving-receipt"

export interface ReceiptReadProgress{
  fileIndex:number
  pageNumber:number
  sectionNumber:number
  completedPages:number
  /** Known only at the end for a batch containing PDFs and segmented photos. */
  totalPages?:number
  fraction:number
  phase:"inspect"|"text"|"ocr"|"complete"
}
export interface ReceiptReadOptions{
  ocrLang:string
  fallbackLatin:string
  signal?:AbortSignal
  onProgress?:(progress:ReceiptReadProgress)=>void
  /** Optional explicit grouping when photos are pages of the SAME receipt.
   * In absence of grouping each file remains a separate document. */
  documentGroupByFile?:readonly string[]
}

/**
 * Local read-only ingestion. No OCR image, file name, raw text or account data
 * is sent to a service or persisted by this module. Files are read in selected
 * order; a failing/cancelled batch returns no partial receipt. Split a batch
 * beyond the explicit 20-page/section or byte limits and review each part.
 */
export async function readReceiptDocuments(files:readonly File[],options:ReceiptReadOptions):Promise<ReceiptSourcePage[]>{
  const {signal}=options
  throwIfOcrCancelled(signal)
  if(files.length===0)return []
  if(files.length>RECEIPT_MAX_FILES)throw new ReceiptReadError("file_limit")
  if(options.documentGroupByFile&&(options.documentGroupByFile.length!==files.length||options.documentGroupByFile.some(id=>!id||id.length>120)))throw new ReceiptReadError("read_failed")
  let bytes=0
  for(let i=0;i<files.length;i++){
    const file=files[i]
    if(file.size<=0||file.size>RECEIPT_MAX_FILE_BYTES)throw new ReceiptReadError("file_size_limit",i)
    bytes+=file.size
  }
  if(bytes>RECEIPT_MAX_BATCH_BYTES)throw new ReceiptReadError("batch_size_limit")
  const out:ReceiptSourcePage[]=[]
  let chars=0,lines=0,lastFraction=0
  const report=(value:ReceiptReadProgress)=>{
    if(signal?.aborted)return
    lastFraction=Math.max(lastFraction,Math.min(value.phase==="complete"?1:.99,Math.max(0,value.fraction)))
    options.onProgress?.({...value,fraction:lastFraction})
  }
  for(let fileIndex=0;fileIndex<files.length;fileIndex++){
    throwIfOcrCancelled(signal)
    const file=files[fileIndex], documentId=options.documentGroupByFile?.[fileIndex]??`document-${fileIndex+1}`
    // Reserve room for each later selected file instead of reading a partial batch.
    const maxPages=RECEIPT_MAX_PAGES-out.length-(files.length-fileIndex-1)
    if(maxPages<1)throw new ReceiptReadError("page_limit",fileIndex)
    let pages:ReceiptSourcePage[]=[]
    const progress=(phase:ReceiptReadProgress["phase"],pageNumber:number,sectionNumber:number,fraction:number,completed:number)=>{
      report({fileIndex,pageNumber,sectionNumber,phase,completedPages:out.length+completed,fraction:(fileIndex+fraction)/files.length})
    }
    progress("inspect",1,1,0,0)
    try{
      const kind=documentKind(file)
      if(kind==="pdf"){
        const {readReceiptPdfPages}=await import("@/lib/recipe-import/pdf")
        let finishedSections=0
        const seen=new Set<string>()
        pages=await readReceiptPdfPages(file,{
          documentId,fileIndex,ocrLang:options.ocrLang,fallbackLatin:options.fallbackLatin,maxPages,signal,
          onProgress:p=>{
            // A completed PDF page can have several OCR sections. Count each
            // exactly once; aggregate progress may be conservative while reading.
            const key=`${p.pageNumber}:${p.sectionNumber}`
            const sectionDone=p.phase==="text"?p.fraction===1:p.fraction>=(p.sectionNumber/p.sectionCount)
            if(sectionDone&&!seen.has(key)){seen.add(key);finishedSections++}
            progress(p.phase,p.pageNumber,p.sectionNumber,((p.pageNumber-1)+p.fraction)/p.totalPages,finishedSections)
          },
        })
      }else if(kind==="image"){
        const {recognizeReceiptPhotoSections}=await import("@/lib/recipe-import/ocr")
        const read=await recognizeReceiptPhotoSections(file,options.ocrLang,options.fallbackLatin,{signal,maxSections:maxPages,
          onSectionProgress:(section,total,fraction)=>progress("ocr",1,section,(section-1+fraction)/total,section-1+(fraction===1?1:0)),
        })
        pages=read.map(r=>({id:`f${fileIndex}:p1${read.length>1?`:s${r.sectionNumber}`:""}`,documentId,fileIndex,pageNumber:1,sectionNumber:r.sectionNumber,source:"ocr",text:r.text,lines:r.lines,confidence:r.confidence,...(r.orientationUncertain?{issues:["uncertain_page" as const]}:{})}))
      }else if(kind==="text"&&(file.type==="text/plain"||/\.txt$/i.test(file.name))){
        const text=await abortOcrWait(file.text(),signal)
        if(!looksLikeText(text))throw new ReceiptReadError("read_failed",fileIndex,1)
        pages=[{id:`f${fileIndex}:p1`,documentId,fileIndex,pageNumber:1,source:"text",text,confidence:null}]
        progress("text",1,1,1,1)
      }else throw new ReceiptReadError("unsupported_file",fileIndex)
      throwIfOcrCancelled(signal)
      if(pages.length<1)throw new ReceiptReadError("read_failed",fileIndex)
      if(pages.length>maxPages)throw new ReceiptReadError("page_limit",fileIndex)
      for(const p of pages){
        chars+=p.text.length+(p.textLayer?.length??0)
        lines+=p.text.split("\n").length+(p.textLayer?.split("\n").length??0)
        if(chars>RECEIPT_MAX_TEXT_CHARS||lines>RECEIPT_MAX_TEXT_LINES)throw new ReceiptReadError("text_limit",fileIndex,p.pageNumber)
      }
      out.push(...pages)
    }catch(error){
      throwIfOcrCancelled(signal)
      if(error instanceof ReceiptReadError)throw new ReceiptReadError(error.code,error.fileIndex??fileIndex,error.pageNumber)
      // No raw provider error or original filename enters logs or UI.
      throw new ReceiptReadError("read_failed",fileIndex)
    }
  }
  throwIfOcrCancelled(signal)
  const last=out[out.length-1]
  report({fileIndex:files.length-1,pageNumber:last.pageNumber,sectionNumber:last.sectionNumber??1,completedPages:out.length,totalPages:out.length,fraction:1,phase:"complete"})
  return out
}
