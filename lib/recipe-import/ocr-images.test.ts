// @vitest-environment node
/**
 * El OCR con fotos de verdad (docs/374): las imágenes de __fixtures__/ocr (receta, ticket
 * de dos columnas y conteo con letra «a mano», con defectos de foto de celular; se
 * generan con scripts/ocr-fixtures.mjs) se leen con el mismo Tesseract, modelo y plan de
 * lectura que la app (`readGray`), en Node.
 *
 * «Antes» = el plan con los ajustes de docs/374 apagados (como estaba la app); «después» =
 * como queda. Los números de cada fila son los medidos en docs/374: si una mejora deja de
 * funcionar, la prueba falla.
 */
import { createCanvas, ImageData, loadImage } from "@napi-rs/canvas"
import { readFileSync } from "fs"
import { join } from "path"
import { createWorker, OEM } from "tesseract.js"
import { describe, expect, it } from "vitest"
import { initialScale, readGray, type OcrWorkerLike } from "./ocr-engine"
import { toGray, toRgba, usefulRowCount, type GrayImage } from "./ocr-image"
import type { OcrOptions } from "./ocr-constants"

const DIR = join(__dirname, "__fixtures__", "ocr")
const { textos, imagenes } = JSON.parse(readFileSync(join(DIR, "textos.json"), "utf8")) as {
  textos: Record<string, string>
  imagenes: Record<string, { doc: string; layout: "page" | "receipt" }>
}

const BEFORE: OcrOptions["tuning"] = { flatten: false, deskew: false, receiptRows: false, coverage: false }

async function loadGray(file: string): Promise<GrayImage> {
  const img = await loadImage(readFileSync(join(DIR, file)))
  const scale = initialScale(img.width, img.height)
  const canvas = createCanvas(Math.round(img.width * scale), Math.round(img.height * scale))
  const ctx = canvas.getContext("2d")
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return toGray(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
}

function encode(img: GrayImage): Buffer {
  const canvas = createCanvas(img.width, img.height)
  canvas.getContext("2d").putImageData(new ImageData(toRgba(img), img.width, img.height), 0, 0)
  return canvas.toBuffer("image/png")
}

function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}
const squash = (s: string) => s.replace(/\s+/g, " ").trim()
const numbers = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", "."))

/** % de caracteres equivocados y % de números (cantidades, precios) leídos exactos. */
function score(expected: string, got: string) {
  const errors = (levenshtein(squash(expected), squash(got)) / squash(expected).length) * 100
  const pool = numbers(got)
  let hits = 0
  for (const n of numbers(expected)) {
    const i = pool.indexOf(n)
    if (i >= 0) {
      hits++
      pool.splice(i, 1)
    }
  }
  return { errors: Math.round(errors * 10) / 10, numbers: Math.round((hits / numbers(expected).length) * 100) }
}

// [imagen, antes: % de números bien como mucho, después: % de errores como mucho, % de números bien como mínimo]
const CASES: Array<[string, number, number, number]> = [
  // Receta: torcida o con luz desigual no se leía nada.
  ["receta-limpia.jpg", 100, 2, 100],
  ["receta-torcida-8.jpg", 0, 3, 100],
  ["receta-torcida-15.jpg", 0, 3, 100],
  ["receta-poca-luz.jpg", 20, 3, 100],
  // Ticket: con PSM 4 los precios salían en otra columna, lejos de su producto.
  ["ticket-limpio.jpg", 40, 5, 70],
  ["ticket-torcido-15.jpg", 40, 3, 90],
  ["ticket-perspectiva.jpg", 10, 3, 90],
  ["ticket-poca-luz.jpg", 10, 5, 70],
  ["ticket-termico.jpg", 100, 4, 75],
  // Conteo con letra «a mano»: Tesseract no es para manuscrito; lo que se pide es que
  // la foto torcida o con sombra no se pierda entera.
  ["conteo-limpio.jpg", 100, 10, 60],
  ["conteo-torcido-15.jpg", 0, 13, 60],
  ["conteo-poca-luz.jpg", 0, 12, 60],
]

const languageData = join(process.cwd(), "node_modules", "@tesseract.js-data", "spa", "4.0.0_best_int")

/**
 * Lee con un worker nuevo, como la app (`recognizeRecipeImage` crea uno por foto): un
 * worker de Tesseract reusado entre fotos arrastra estado y cambia los resultados.
 */
async function readWithFreshWorker(base: GrayImage, options: OcrOptions): Promise<string> {
  const worker = await createWorker("spa", OEM.LSTM_ONLY, { langPath: languageData, gzip: true, cacheMethod: "none" })
  try {
    return (await readGray(worker as unknown as OcrWorkerLike, base, encode, options)).text
  } finally {
    await worker.terminate()
  }
}

describe("OCR con fotos reales: antes y después de docs/374", () => {
  it.each(CASES)("%s", async (file, beforeMaxNumbers, afterMaxErrors, afterMinNumbers) => {
    const { doc, layout } = imagenes[file]
    const base = await loadGray(file)
    const beforeText = await readWithFreshWorker(base, { layout, tuning: BEFORE })
    const afterText = await readWithFreshWorker(base, { layout })
    if (process.env.OCR_SHOW) console.log(afterText)
    const before = score(textos[doc], beforeText)
    const after = score(textos[doc], afterText)
    const rows = `filas «nombre … número» ${usefulRowCount(beforeText)} → ${usefulRowCount(afterText)} de ${usefulRowCount(textos[doc])}`
    console.log(`${file}: antes ${before.errors} % de errores, ${before.numbers} % de números bien → después ${after.errors} %, ${after.numbers} %; ${rows}`)
    expect(before.numbers).toBeLessThanOrEqual(beforeMaxNumbers)
    expect(after.errors).toBeLessThanOrEqual(afterMaxErrors)
    expect(after.numbers).toBeGreaterThanOrEqual(afterMinNumbers)
    // P1: en los tickets, cada fila queda entera (el precio junto a su producto). En la letra
    // a mano una fila puede perderse porque un número se lee como letra («8» → «Y»).
    if (doc === "ticket") expect(usefulRowCount(afterText)).toBe(usefulRowCount(textos[doc]))
  }, 120_000)
})
