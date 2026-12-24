/**
 * Leer una receta, un ticket o una hoja de conteo desde una foto (OCR) — docs/146. Corre
 * 100 % en el navegador con tesseract.js (motor LSTM de Tesseract 5 en WebAssembly); la
 * foto nunca sale del dispositivo. Archivos servidos desde la propia app (public/ocr, ver
 * scripts/copy-ocr-assets.mjs): worker, núcleo solo-LSTM y modelos "best_int".
 *
 * Este archivo solo decodifica la foto (respetando la orientación EXIF de la cámara), la
 * lleva a un tamaño en que Tesseract rinde mejor (lado mayor 2000–3200 px) y crea el
 * worker. Cómo se prepara la imagen (luz, contraste, inclinación) y en qué orden se relee
 * vive en `ocr-engine.ts` y `ocr-image.ts`, sin DOM, para probarlo con fotos reales
 * (docs/374). Las pantallas cargan este archivo con `await import` y toman lo liviano de
 * `ocr-constants.ts`.
 */

import { createWorker, OEM } from "tesseract.js"
import { OCR_LANG, detectRecipeLanguage, type OcrOptions, type OcrResult } from "./ocr-constants"
import { initialScale, readGray } from "./ocr-engine"
import { toGray, toRgba, type GrayImage } from "./ocr-image"
import { abortOcrWait, throwIfOcrCancelled, monotonicOcrProgress } from "./ocr-cancel"
import { planReceiptImageSlices, RECEIPT_MAX_PAGES } from "@/lib/receipt-document-limits"

export { OCR_AVAILABLE, OCR_LANG, LOW_CONFIDENCE, detectRecipeLanguage } from "./ocr-constants"
export type { OcrLine, OcrOptions, OcrResult } from "./ocr-constants"

/**
 * Lee la foto y, si hace falta, vuelve a leerla con otro idioma: con confianza baja se
 * prueba el otro alfabeto (latino ↔ chino), y si el texto delata otro idioma se relee con
 * ese modelo. Se queda con la lectura de mayor confianza. Así una receta en inglés o en
 * chino se lee bien aunque la persona no haya cambiado el idioma (docs/148).
 */
export async function recognizeWithLanguageCheck(
  file: File,
  ocrLang: string,
  fallbackLatin: string,
  onProgress?: (p: number) => void,
  options: OcrOptions = {},
): Promise<OcrResult & { lang: string }> {
  const progress = monotonicOcrProgress(onProgress, options.signal)
  // Decode/scale once for this file. All language workers receive the same
  // immutable gray baseline; preparation and quality-selection are unchanged.
  progress(0.02)
  const base = await photoToGray(file, options.signal)
  progress(0.08)
  return recognizeGrayWithLanguageCheck(base, ocrLang, fallbackLatin, progress, options)
}

async function recognizeGrayWithLanguageCheck(base: GrayImage, ocrLang: string, fallbackLatin: string, progress: (p: number) => void, options: OcrOptions): Promise<OcrResult & { lang: string }> {
  const step = (i: number) => (p: number) => progress(i === 0 ? 0.08 + p * 0.72 : 0.8 + (i - 1) * 0.1 + p * 0.1)
  let best = { ...(await recognizeGray(base, ocrLang, step(0), options)), lang: ocrLang }
  const tried = new Set([ocrLang])
  const tryLang = async (lang: string, i: number) => {
    throwIfOcrCancelled(options.signal)
    if (tried.has(lang)) return
    tried.add(lang)
    const r = await recognizeGray(base, lang, step(i), options)
    if (r.confidence > best.confidence) best = { ...r, lang }
  }
  if (best.confidence < 65) await tryLang(ocrLang === "chi_sim" ? fallbackLatin : "chi_sim", 1)
  const detected = detectRecipeLanguage(best.text)
  if (detected && best.confidence < 90) await tryLang(detected, 2)
  throwIfOcrCancelled(options.signal)
  progress(1)
  return best
}

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void }

/**
 * Decodifica la foto respetando la orientación EXIF. Safari antiguo (iOS < 15) no acepta
 * opciones en createImageBitmap: ahí se usa un <img>, que los navegadores actuales ya
 * dibujan con la orientación EXIF aplicada.
 */
async function decodeImage(file: File): Promise<Decoded> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
  } catch {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) }
  }
}

/** La foto en gris, con el lado mayor entre 2000 y 3200 px. */
async function photoToGray(file: File, signal?: AbortSignal): Promise<GrayImage> {
  throwIfOcrCancelled(signal)
  const decoding = decodeImage(file)
  let bitmap: Decoded
  try {
    bitmap = await abortOcrWait(decoding, signal)
  } catch (error) {
    // The browser decoder itself is not cancellable on every platform.
    // Release a late bitmap/URL even after the caller has stopped waiting.
    if (signal?.aborted) void decoding.then(decoded => decoded.release()).catch(() => {})
    throw error
  }
  try {
    throwIfOcrCancelled(signal)
    const scale = initialScale(bitmap.width, bitmap.height)
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) throw new Error("Canvas no disponible")
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(bitmap.source, 0, 0, width, height)
    return toGray(ctx.getImageData(0, 0, width, height).data, width, height)
  } finally {
    bitmap.release()
  }
}

/** Imagen en gris → lienzo, que es lo que se le pasa a Tesseract. */
function grayToCanvas(img: GrayImage): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = img.width
  canvas.height = img.height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas no disponible")
  ctx.putImageData(new ImageData(toRgba(img), img.width, img.height), 0, 0)
  return canvas
}

export async function recognizeRecipeImage(
  file: File,
  ocrLang: string,
  onProgress?: (p: number) => void,
  options: OcrOptions = {},
): Promise<OcrResult> {
  const progress = monotonicOcrProgress(onProgress, options.signal)
  progress(0.02)
  const base = await photoToGray(file, options.signal)
  progress(0.08)
  return recognizeGray(base, ocrLang, p => progress(0.08 + 0.92 * p), options)
}

async function recognizeGray(
  base: GrayImage, ocrLang: string, onProgress: (p: number) => void, options: OcrOptions,
): Promise<OcrResult> {
  const signal = options.signal
  throwIfOcrCancelled(signal)
  const lang = Object.values(OCR_LANG).includes(ocrLang) ? ocrLang : "spa"
  const progress = monotonicOcrProgress(onProgress, signal)
  const creating = createWorker(lang, OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/core",
    langPath: "/ocr/lang",
    gzip: true,
    workerBlobURL: false,
    logger: m => {
      if (m.status === "recognizing text") progress(0.1 + m.progress * 0.84)
      else if (m.status === "loading language traineddata") progress(0.03 + m.progress * 0.05)
    },
  })
  let worker: Awaited<typeof creating>
  try {
    worker = await abortOcrWait(creating, signal)
  } catch (error) {
    // createWorker does not expose a handle until initialization completes.
    // Terminate a late worker immediately; never reuse it across files/users.
    if (signal?.aborted) void creating.then(w => w.terminate()).catch(() => {})
    throw error
  }
  try {
    const result = await abortOcrWait(readGray(worker as never, base, grayToCanvas, options), signal)
    throwIfOcrCancelled(signal)
    progress(1)
    return result
  } finally {
    try { await worker.terminate() } catch (error) { if (!signal?.aborted) throw error }
  }
}

/** Receipt-only local path: very long photos are read in ordered overlapping parts.
 * Decode once, scale each crop independently to maintain legible lines. Each OCR
 * worker is terminated as before. No page is silently omitted and no overlap is
 * deleted here; the receipt parser proposes overlap review.
 */
export async function recognizeReceiptPhotoSections(
  file: File,
  ocrLang: string,
  fallbackLatin: string,
  options: OcrOptions & {
    maxSections?: number
    onSectionProgress?: (sectionNumber: number, sectionCount: number, fraction: number) => void
  } = {},
): Promise<Array<OcrResult & { lang: string; sectionNumber: number; orientationUncertain?:boolean }>> {
  const signal=options.signal
  throwIfOcrCancelled(signal)
  const decoding=decodeImage(file)
  let decoded:Decoded
  try { decoded=await abortOcrWait(decoding,signal) }
  catch(error){
    if(signal?.aborted)void decoding.then(d=>d.release()).catch(()=>{})
    throw error
  }
  try{
    const slices=planReceiptImageSlices(decoded.width,decoded.height,options.maxSections??RECEIPT_MAX_PAGES)
    const result:Array<OcrResult & {lang:string;sectionNumber:number;orientationUncertain?:boolean}>=[]
    for(let i=0;i<slices.length;i++){
      throwIfOcrCancelled(signal)
      const slice=slices[i], scale=initialScale(slice.width,slice.height)
      const canvas=document.createElement("canvas")
      canvas.width=Math.max(1,Math.round(slice.width*scale))
      canvas.height=Math.max(1,Math.round(slice.height*scale))
      const context=canvas.getContext("2d",{willReadFrequently:true})
      if(!context)throw new Error("Canvas no disponible")
      context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height)
      context.imageSmoothingQuality="high"
      context.drawImage(decoded.source,slice.x,slice.y,slice.width,slice.height,0,0,canvas.width,canvas.height)
      const base=toGray(context.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)
      canvas.width=0;canvas.height=0
      const progress=monotonicOcrProgress(p=>options.onSectionProgress?.(i+1,slices.length,p),signal)
      progress(.08)
      const reading=await recognizeGrayWithLanguageCheck(base,ocrLang,fallbackLatin,progress,{...options,layout:"receipt"})
      result.push({...reading,sectionNumber:i+1,...(decoded.width>decoded.height*3?{orientationUncertain:true}:{})})
    }
    throwIfOcrCancelled(signal)
    return result
  }finally{decoded.release()}
}
