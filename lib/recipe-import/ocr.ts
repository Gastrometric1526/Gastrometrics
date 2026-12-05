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
  // La primera lectura ocupa el 80 % de la barra; las relecturas (si hacen falta), el resto.
  const step = (i: number) => (p: number) => onProgress?.(i === 0 ? p * 0.8 : 0.8 + (i - 1) * 0.1 + p * 0.1)
  let best = { ...(await recognizeRecipeImage(file, ocrLang, step(0), options)), lang: ocrLang }
  const tried = new Set([ocrLang])
  const tryLang = async (lang: string, i: number) => {
    if (tried.has(lang)) return
    tried.add(lang)
    const r = await recognizeRecipeImage(file, lang, step(i), options)
    if (r.confidence > best.confidence) best = { ...r, lang }
  }
  if (best.confidence < 65) await tryLang(ocrLang === "chi_sim" ? fallbackLatin : "chi_sim", 1)
  const detected = detectRecipeLanguage(best.text)
  if (detected && best.confidence < 90) await tryLang(detected, 2)
  onProgress?.(1)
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
async function photoToGray(file: File): Promise<GrayImage> {
  const bitmap = await decodeImage(file)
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
  bitmap.release()
  return toGray(ctx.getImageData(0, 0, width, height).data, width, height)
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
  const lang = Object.values(OCR_LANG).includes(ocrLang) ? ocrLang : "spa"
  onProgress?.(0.02)
  const base = await photoToGray(file)
  onProgress?.(0.08)
  const worker = await createWorker(lang, OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/core",
    langPath: "/ocr/lang",
    gzip: true,
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === "recognizing text") onProgress?.(0.1 + m.progress * 0.9)
    },
  })
  try {
    const result = await readGray(worker as never, base, grayToCanvas, options)
    onProgress?.(1)
    return result
  } finally {
    await worker.terminate()
  }
}
