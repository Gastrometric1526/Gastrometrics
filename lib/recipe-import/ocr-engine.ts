/**
 * El plan de lectura del OCR (docs/146, docs/151, docs/154, docs/374), sin DOM ni
 * tesseract.js: recibe un worker ya creado y la imagen en gris, así que la usan igual el
 * navegador (`./ocr`) y las pruebas con fotos reales en Node (`ocr-images.test.ts`).
 *
 * 1. Preparar: aplanar la luz (P3), estirar el contraste (recetas), enderezar (P2) y
 *    agregar el borde blanco.
 * 2. Leer. Tickets y conteos (P1): PSM 6, que deja cada fila «nombre … precio» entera; si
 *    salen pocas filas así, se relee con PSM 4 y gana la lectura con más filas útiles.
 * 3. Casi sin texto: foto de lado → se prueba girada 90° y 270°.
 * 4. Letras muy chicas o muy grandes → se reescala y se relee.
 * 5. Lectura floja (confianza < 70) o con tinta sin leer (P3) → se relee con Sauvola.
 * Nunca se reemplaza una lectura por otra peor: cada intento compite con la mejor.
 */

import { abortOcrWait, throwIfOcrCancelled } from "./ocr-cancel"
import type { OcrLine, OcrOptions, OcrResult } from "./ocr-constants"
import { estimateSkew, flattenLight, inkCoverage, padGray, rotateGray, scaleGray, stretchContrast, usefulRowCount, type GrayImage } from "./ocr-image"

/** Lo que el plan necesita de un worker de tesseract.js. */
export interface OcrWorkerLike {
  setParameters(params: Record<string, string>): Promise<unknown>
  recognize(image: never, options?: object, output?: object): Promise<{ data: RecognizeData }>
}

interface RecognizeData {
  text: string
  confidence: number
  blocks?: Array<{ paragraphs: Array<{ lines: Array<{ text: string; confidence: number; bbox: { y0: number; y1: number; x0?: number; x1?: number } }> }> }> | null
}

/** Convierte la imagen en gris a lo que acepta `worker.recognize` (lienzo o PNG). */
export type EncodeGray = (img: GrayImage) => unknown | Promise<unknown>

// Modos de página de Tesseract (PSM)
const PSM_AUTO = "3"
const PSM_SINGLE_COLUMN = "4"
const PSM_SINGLE_BLOCK = "6"

// Borde blanco alrededor de la imagen (docs/154).
const PAD = 10
// Alto de línea ideal para el motor LSTM (mayúsculas de ~30 px ≈ línea de ~40 px) y
// el rango en que no vale la pena releer.
const IDEAL_LINE = 40
const LINE_OK: [number, number] = [24, 64]
const MAX_SIDE = 4200
const LOW_READ = 70 // confianza bajo la cual se prueba otra variante
const LOW_COVERAGE = 0.6 // parte de la tinta leída bajo la cual se prueba otra variante

const letterCount = (text: string) => (text.match(/\p{L}/gu) ?? []).length

/** Puntaje de una lectura: texto legible × confianza (para elegir entre variantes). */
const readScore = (r: { text: string; confidence: number }) => letterCount(r.text) * r.confidence

const median = (values: number[]) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

/** Lado mayor entre 2000 y 3200 px: amplía las fotos chicas y reduce las enormes. */
export function initialScale(width: number, height: number): number {
  const longSide = Math.max(width, height)
  return longSide < 2000 ? 2000 / longSide : longSide > 3200 ? 3200 / longSide : 1
}

type Tuning = Required<NonNullable<OcrOptions["tuning"]>>

// Tinta desvaída: el 0.5 % más oscuro de la imagen no baja de este gris (papel térmico viejo).
const FADED_INK = 90
// Inclinación desde la que se endereza la foto.
const MIN_DESKEW = 2

/** Gris del 0.5 % más oscuro de la imagen (la tinta). */
function darkestInk(img: GrayImage): number {
  const histogram = new Uint32Array(256)
  for (const v of img.data) histogram[v]++
  for (let acc = 0, v = 0; v < 256; v++) {
    acc += histogram[v]
    if (acc >= img.data.length * 0.005) return v
  }
  return 255
}

/** Paso 1: la imagen que se le da a Tesseract. */
export function prepareGray(base: GrayImage, receipt: boolean, tuning: Tuning): GrayImage {
  let img = base
  if (tuning.flatten) img = flattenLight(img)
  // Tickets: sin estirar el contraste. En las pruebas con tickets reales (docs/151) el
  // estiramiento confundía dígitos del papel térmico (1,37 → 1,32; 2,05 → 2,85). Solo si
  // la tinta quedó desvaída (la más oscura no baja de gris medio) se estira (docs/374).
  if (!receipt || (tuning.flatten && darkestInk(img) > FADED_INK)) img = stretchContrast(img)
  if (tuning.deskew) {
    // Tesseract lee bien hasta ~3° (docs/374); girar una foto casi derecha solo la suaviza.
    const angle = estimateSkew(img)
    if (Math.abs(angle) >= MIN_DESKEW) img = rotateGray(img, angle)
  }
  return tuning.pad ? padGray(img, PAD) : img
}

interface Reading {
  text: string
  lines: OcrLine[]
  ranges: Array<[number, number]>
  confidence: number
  lineHeight: number | null
  image: GrayImage
  psm: string
}

export async function readGray(
  worker: OcrWorkerLike,
  base: GrayImage,
  encode: EncodeGray,
  options: OcrOptions = {},
): Promise<OcrResult> {
  const signal = options.signal
  throwIfOcrCancelled(signal)
  const receipt = options.layout === "receipt"
  const tuning: Tuning = { pad: true, rescale: true, variants: true, flatten: true, deskew: true, receiptRows: true, coverage: true, ...options.tuning }
  const rowsFirst = receipt && tuning.receiptRows

  const read = async (image: GrayImage, psm: string, thresholding = "0"): Promise<Reading> => {
    throwIfOcrCancelled(signal)
    await abortOcrWait(worker.setParameters({
      tessedit_pageseg_mode: psm,
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
      thresholding_method: thresholding,
    }), signal)
    throwIfOcrCancelled(signal)
    const encoded = await abortOcrWait(Promise.resolve(encode(image)), signal)
    throwIfOcrCancelled(signal)
    const { data } = await abortOcrWait(worker.recognize(encoded as never, {}, { text: true, blocks: true }), signal)
    throwIfOcrCancelled(signal)
    const lines: OcrLine[] = []
    const ranges: Array<[number, number]> = []
    const heights: number[] = []
    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          const text = line.text.replace(/\s+$/, "")
          if (text.trim()) {
            const { x0, y0, x1, y1 } = line.bbox
            const bounds = typeof x0 === "number" && typeof x1 === "number" && [x0, y0, x1, y1].every(Number.isFinite) ? { x0, y0, x1, y1 } : undefined
            lines.push({ text, confidence: Math.round(line.confidence), ...(bounds ? { bounds } : {}) })
            ranges.push([line.bbox.y0, line.bbox.y1])
          }
          if (letterCount(text) >= 3 && line.confidence >= 50) heights.push(line.bbox.y1 - line.bbox.y0)
        }
        lines.push({ text: "", confidence: 100 }) // separa párrafos (secciones de la receta)
      }
    }
    const joined = lines.length ? lines.map((l) => l.text).join("\n").replace(/\n{3,}/g, "\n\n").trim() : data.text.trim()
    // En modo ticket, el texto plano de Tesseract conserva cada fila completa (con los
    // espacios entre columnas); los bloques la partirían.
    return { text: receipt ? data.text.trim() : joined, lines, ranges, confidence: Math.round(data.confidence), lineHeight: median(heights), image, psm }
  }

  // Tickets y conteos: gana la lectura con más filas «nombre … número»; si empatan, la de
  // más texto legible. Recetas: la de más texto legible.
  const better = (a: Reading, b: Reading) => {
    if (rowsFirst) {
      const ra = usefulRowCount(a.text)
      const rb = usefulRowCount(b.text)
      if (ra !== rb) return ra > rb
    }
    return readScore(a) > readScore(b)
  }

  const prepared = prepareGray(base, receipt, tuning)
  let best = await read(prepared, rowsFirst ? PSM_SINGLE_BLOCK : receipt ? PSM_SINGLE_COLUMN : PSM_AUTO)

  // P1: si PSM 6 dejó pocas filas completas, se prueba PSM 4 (docs/151).
  if (rowsFirst) {
    const withLetters = best.text.split("\n").filter((l) => /\p{L}{2}/u.test(l)).length
    if (usefulRowCount(best.text) < Math.max(2, withLetters * 0.6)) {
      const attempt = await read(prepared, PSM_SINGLE_COLUMN)
      if (better(attempt, best)) best = attempt
    }
  }

  // Casi sin texto: puede ser una foto de lado sin orientación EXIF (docs/151). Se prueba
  // girada 90° y 270° (y enderezada otra vez) y se queda con la que más texto legible da.
  if (letterCount(best.text) < 25) {
    for (const degrees of [90, 270]) {
      const attempt = await read(prepareGray(rotateGray(base, degrees), receipt, tuning), best.psm)
      if (readScore(attempt) > readScore(best)) best = attempt
      if (letterCount(best.text) >= 25) break
    }
  }

  // Letras muy chicas o muy grandes para el motor: se reescala la imagen para dejar la
  // línea en ~40 px y se relee (docs/154).
  if (tuning.rescale && best.lineHeight && (best.lineHeight < LINE_OK[0] || best.lineHeight > LINE_OK[1])) {
    const longSide = Math.max(best.image.width, best.image.height)
    const factor = Math.min(IDEAL_LINE / best.lineHeight, MAX_SIDE / longSide)
    if (Math.abs(factor - 1) > 0.2) {
      const attempt = await read(scaleGray(best.image, factor), best.psm)
      if (better(attempt, best)) best = attempt
    }
  }

  // Lectura floja (sombras, luz desigual): se prueba el umbral adaptativo Sauvola y se
  // queda con la mejor. Además de la confianza baja, se relee si quedó tinta sin leer:
  // con media hoja en sombra, lo poco leído puede salir con confianza alta (docs/374).
  // No reemplaza una lectura por basura de confianza baja.
  const weak = best.confidence < LOW_READ || (tuning.coverage && inkCoverage(best.image, best.ranges) < LOW_COVERAGE)
  if (tuning.variants && weak) {
    const attempt = await read(best.image, best.psm, "2")
    if (attempt.confidence >= 50 && better(attempt, best)) best = attempt
  }

  return { text: best.text, lines: best.lines.filter((l) => l.text.trim()), confidence: best.confidence }
}
