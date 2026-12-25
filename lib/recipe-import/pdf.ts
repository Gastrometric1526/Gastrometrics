/**
 * Recetas en PDF (docs/149, docs/151). Con pdf.js (Mozilla), servido desde /ocr/pdf (la
 * CSP no permite CDNs, ver scripts/copy-ocr-assets.mjs).
 *
 * En las pruebas con PDFs reales de fichas técnicas (docs/151) los PDF resultaron ser
 * recetarios de 20 a 70 páginas, con portada, introducción e índice primero. Por eso:
 *   - se extrae el texto de todas las páginas (hasta MAX_TEXT_PAGES; es instantáneo);
 *   - se elige sola la primera página que de verdad tiene una receta (2+ ingredientes),
 *     y el diálogo deja cambiar de página con el título de cada una;
 *   - una página sin texto (escaneada) se dibuja a buena resolución y pasa por el mismo
 *     OCR de las fotos, con detección de idioma, solo cuando se elige.
 */

import { abortOcrWait, throwIfOcrCancelled } from "./ocr-cancel"
import { recognizeWithLanguageCheck } from "./ocr"
import type { OcrLine, OcrOptions } from "./ocr-constants"
import { parseRecipeText } from "./parse-recipe"

const MAX_TEXT_PAGES = 120
const BASE = "/ocr/pdf"

export interface PdfPageInfo {
  number: number // 1..n
  text: string | null // null: página escaneada (necesita OCR)
  title: string // para el selector de páginas
  ingredientCount: number // ingredientes con cantidad y unidad
}

export interface PdfDocumentInfo {
  pages: PdfPageInfo[]
  totalPages: number
  suggested: number // página sugerida (1..n)
  /** "sheet": hojas de un libro de Excel con una receta cada una (docs/152) */
  kind?: "pdf" | "sheet"
}

export interface PdfOcrPage {
  text: string
  lines: OcrLine[]
  confidence: number
  lang: string
  preview: Blob
}

type PdfJs = typeof import("pdfjs-dist")

let pdfjsPromise: Promise<PdfJs> | null = null
function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    // Versión "legacy": funciona también en Safari/Chrome de celulares no tan nuevos.
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.min.mjs").then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = `${BASE}/pdf.worker.min.mjs`
      return mod
    })
  }
  return pdfjsPromise
}

async function openTask(file: File, signal?: AbortSignal, receipt=false) {
  throwIfOcrCancelled(signal)
  const pdfjs = await abortOcrWait(loadPdfJs(), signal)
  const data = await abortOcrWait(file.arrayBuffer(), signal)
  throwIfOcrCancelled(signal)
  return pdfjs.getDocument({
    data: new Uint8Array(data),
    cMapUrl: `${BASE}/cmaps/`,
    cMapPacked: true,
    wasmUrl: `${BASE}/wasm/`,
    enableXfa: false,
    ...(receipt ? {maxImageSize: 50_000_000} : {}),
  })
}

/** Texto de una página, respetando los saltos de línea de pdf.js. */
function pageText(items: Array<{ str?: string; hasEOL?: boolean }>): string {
  let out = ""
  for (const item of items) {
    if (typeof item.str !== "string") continue
    out += item.str
    if (item.hasEOL) out += "\n"
  }
  return out.replace(/[ \t]+\n/g, "\n").trim()
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"))
}

/** Lee el texto de todas las páginas y sugiere la primera con una receta. */
export async function openRecipePdf(file: File, onProgress?: (p: number) => void, signal?: AbortSignal): Promise<PdfDocumentInfo> {
  const task = await openTask(file, signal)
  try {
    const doc = await abortOcrWait(task.promise, signal)
    const count = Math.min(doc.numPages, MAX_TEXT_PAGES)
    const pages: PdfPageInfo[] = []
    for (let n = 1; n <= count; n++) {
      throwIfOcrCancelled(signal)
      const page = await abortOcrWait(doc.getPage(n), signal)
      let text: string
      try {
        text = pageText((await abortOcrWait(page.getTextContent(), signal)).items as Array<{ str?: string; hasEOL?: boolean }>)
      } finally { page.cleanup() }
      if (text.replace(/\s/g, "").length < 20) {
        pages.push({ number: n, text: null, title: "", ingredientCount: 0 })
      } else {
        const parsed = parseRecipeText(text)
        const firstLine = text.split("\n").find((l) => l.trim())?.trim() ?? ""
        // Ingredientes "reales": con cantidad y unidad. Las páginas de explicación o índice
        // también dan líneas sueltas que parecen ingredientes, pero sin unidad.
        const real = parsed.ingredients.filter((i) => i.quantity > 0 && i.dimension && i.unitLabel).length
        pages.push({ number: n, text, title: (parsed.name || firstLine).slice(0, 60), ingredientCount: real })
      }
      onProgress?.(n / count)
    }
    const withRecipe = pages.find((p) => p.ingredientCount >= 3) ?? [...pages].sort((a, b) => b.ingredientCount - a.ingredientCount).find((p) => p.ingredientCount > 0)
    const withText = pages.find((p) => p.text)
    return { pages, totalPages: doc.numPages, suggested: (withRecipe ?? withText ?? pages[0])?.number ?? 1 }
  } finally {
    try { await task.destroy() } catch (error) { if (!signal?.aborted) throw error }
  }
}

/** OCR de una página escaneada (se dibuja con el lado mayor cerca de 2400 px). */
export async function ocrPdfPage(
  file: File,
  number: number,
  ocrLang: string,
  fallbackLatin: string,
  onProgress?: (p: number) => void,
  options: OcrOptions = {},
): Promise<PdfOcrPage> {
  const signal = options.signal
  const task = await openTask(file, signal)
  try {
    const doc = await abortOcrWait(task.promise, signal)
    const page = await abortOcrWait(doc.getPage(number), signal)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(4, 2400 / Math.max(base.width, base.height))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Canvas no disponible")
    throwIfOcrCancelled(signal)
    const render = page.render({ canvas, canvasContext: ctx, viewport })
    const cancelRender = () => render.cancel()
    signal?.addEventListener("abort", cancelRender, { once: true })
    try { await abortOcrWait(render.promise, signal) }
    finally { signal?.removeEventListener("abort", cancelRender); page.cleanup() }
    const preview = await abortOcrWait(canvasToBlob(canvas), signal)
    throwIfOcrCancelled(signal)
    const image = new File([preview], `page-${number}.png`, { type: "image/png" })
    const result = await recognizeWithLanguageCheck(image, ocrLang, fallbackLatin, onProgress, options)
    return { text: result.text, lines: result.lines, confidence: result.confidence, lang: result.lang, preview }
  } finally {
    try { await task.destroy() } catch (error) { if (!signal?.aborted) throw error }
  }
}

/** Read each page of a receipt in one local PDF.js task. The recipe PDF reader above
 * remains unchanged; no first-page-only fallback or 120-page silent truncation. */
export async function readReceiptPdfPages(
  file: File,
  options: {
    documentId: string; fileIndex: number; ocrLang: string; fallbackLatin: string
    maxPages: number; signal?: AbortSignal
    onProgress?: (p: { pageNumber: number; totalPages: number; sectionNumber: number; sectionCount: number; phase: "text" | "ocr"; fraction: number }) => void
  },
): Promise<import("@/lib/receiving-receipt").ReceiptSourcePage[]> {
  const { receiptPdfText,receiptPdfNeedsOcr }=await import("@/lib/receipt-pdf-layout")
  const { ReceiptReadError,planReceiptImageSlices }=await import("@/lib/receipt-document-limits")
  const { RECEIPT_MAX_TEXT_LINES,RECEIPT_MAX_TEXT_CHARS }=await import("@/lib/receiving-receipt")
  const {signal}=options
  const task=await openTask(file,signal,true)
  try {
    const doc=await abortOcrWait(task.promise,signal)
    if(doc.numPages>options.maxPages)throw new ReceiptReadError("page_limit",options.fileIndex)
    const out:import("@/lib/receiving-receipt").ReceiptSourcePage[]=[]
    let chars=0,lines=0
    const accountText=(text:string,n:number)=>{
      chars+=text.length;lines+=text.split("\n").length
      if(chars>RECEIPT_MAX_TEXT_CHARS||lines>RECEIPT_MAX_TEXT_LINES)throw new ReceiptReadError("text_limit",options.fileIndex,n)
    }
    const pdfjs=await abortOcrWait(loadPdfJs(),signal)
    for(let n=1;n<=doc.numPages;n++){
      throwIfOcrCancelled(signal)
      const page=await abortOcrWait(doc.getPage(n),signal)
      try{
        options.onProgress?.({pageNumber:n,totalPages:doc.numPages,sectionNumber:1,sectionCount:1,phase:"text",fraction:0})
        const content=await abortOcrWait(page.getTextContent(),signal)
        if(content.items.length>50_000)throw new ReceiptReadError("text_limit",options.fileIndex,n)
        const digital=receiptPdfText(content.items as Array<{str?:string;hasEOL?:boolean;transform?:number[];width?:number;height?:number}>)
        accountText(digital.text,n)
        const view=page.getViewport({scale:1})
        let needsOcr=true
        try{
          const operators=await abortOcrWait(page.getOperatorList(),signal)
          needsOcr=Boolean(digital.orientationUncertain)||receiptPdfNeedsOcr({text:digital.text,width:view.width,height:view.height,fnArray:operators.fnArray,argsArray:operators.argsArray,ops:pdfjs.OPS as unknown as Record<string,number>})
        }catch(error){throwIfOcrCancelled(signal);needsOcr=true}
        const base={documentId:options.documentId,fileIndex:options.fileIndex,pageNumber:n}
        if(!needsOcr){
          out.push({...base,id:`f${options.fileIndex}:p${n}`,source:"pdf-text",text:digital.text,lines:digital.lines,confidence:null})
          options.onProgress?.({pageNumber:n,totalPages:doc.numPages,sectionNumber:1,sectionCount:1,phase:"text",fraction:1})
        }else{
          // Render inches/pages at usable resolution. Very tall scanned strips are
          // tiled on the PDF canvas so the long receipt isn't reduced to tiny text.
          const short=Math.min(view.width,view.height),long=Math.max(view.width,view.height)
          const scale=Math.min(4,long/short>3?1100/short:2600/long)
          if(!Number.isFinite(scale)||scale<=0)throw new ReceiptReadError("read_failed",options.fileIndex,n)
          const viewport=page.getViewport({scale})
          // Reserve at least one section for every later PDF page.
          const remaining=options.maxPages-out.length-(doc.numPages-n)
          const slices=planReceiptImageSlices(Math.max(1,Math.round(viewport.width)),Math.max(1,Math.round(viewport.height)),remaining)
          for(let i=0;i<slices.length;i++){
            throwIfOcrCancelled(signal)
            const s=slices[i],canvas=document.createElement("canvas")
            canvas.width=s.width;canvas.height=s.height
            const ctx=canvas.getContext("2d")
            if(!ctx)throw new Error("Canvas no disponible")
            const render=page.render({canvas,canvasContext:ctx,viewport,transform:[1,0,0,1,-s.x,-s.y]})
            const cancel=()=>render.cancel()
            signal?.addEventListener("abort",cancel,{once:true})
            let blob:Blob
            try{
              await abortOcrWait(render.promise,signal)
              blob=await abortOcrWait(canvasToBlob(canvas),signal)
            }finally{signal?.removeEventListener("abort",cancel);canvas.width=0;canvas.height=0}
            const image=new File([blob],`page-${n}-section-${i+1}.png`,{type:"image/png"})
            const reading=await recognizeWithLanguageCheck(image,options.ocrLang,options.fallbackLatin,p=>options.onProgress?.({
              pageNumber:n,totalPages:doc.numPages,sectionNumber:i+1,sectionCount:slices.length,phase:"ocr",fraction:(i+p)/slices.length,
            }),{signal,layout:"receipt"})
            accountText(reading.text,n)
            out.push({...base,id:`f${options.fileIndex}:p${n}${slices.length>1?`:s${i+1}`:""}`,sectionNumber:i+1,source:"ocr",text:reading.text,lines:reading.lines,confidence:reading.confidence,
              ...(digital.text?{textLayer:digital.text,textLayerLines:digital.lines,issues:["uncertain_page" as const]}:{}),
            })
          }
          options.onProgress?.({pageNumber:n,totalPages:doc.numPages,sectionNumber:slices.length,sectionCount:slices.length,phase:"ocr",fraction:1})
        }
      }finally{page.cleanup()}
    }
    throwIfOcrCancelled(signal)
    return out
  }finally{try{await task.destroy()}catch(error){if(!signal?.aborted)throw error}}
}
