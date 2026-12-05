/**
 * Preparación de la imagen para el OCR (docs/374), sin DOM: todo trabaja sobre una imagen
 * en escala de grises (un byte por píxel), así que corre igual en el navegador y en las
 * pruebas con Node. Lo usa `ocr-engine.ts`.
 *
 *  - flattenLight (P3): quita la luz desigual (sombra de la mano, un lado oscuro) dividiendo
 *    cada píxel entre el brillo del papel a su alrededor.
 *  - estimateSkew + rotateGray (P2): endereza una foto torcida unos grados (Tesseract no lee
 *    nada desde ~8°).
 *  - usefulRowCount (P1): cuántas filas «nombre … número» trae un texto, para elegir la
 *    lectura de un ticket o de una hoja de conteo que no separó las columnas.
 *  - inkCoverage: qué parte de los renglones con tinta quedó leída (si es poca, se relee).
 */

export interface GrayImage {
  data: Uint8ClampedArray
  width: number
  height: number
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

/** RGBA (ImageData) → gris por luminancia. */
export function toGray(rgba: Uint8ClampedArray, width: number, height: number): GrayImage {
  const data = new Uint8ClampedArray(width * height)
  for (let i = 0, j = 0; j < data.length; i += 4, j++) data[j] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2])
  return { data, width, height }
}

/** Gris → RGBA, para dibujarla en un lienzo. */
export function toRgba(img: GrayImage): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(img.width * img.height * 4))
  for (let i = 0, j = 0; j < img.data.length; i += 4, j++) {
    out[i] = out[i + 1] = out[i + 2] = img.data[j]
    out[i + 3] = 255
  }
  return out
}

/** Estira el contraste entre los percentiles 1 y 99: papel blanco, tinta negra. */
export function stretchContrast(img: GrayImage): GrayImage {
  const histogram = new Uint32Array(256)
  for (const v of img.data) histogram[v]++
  const total = img.data.length
  let low = 0
  let high = 255
  for (let acc = 0, v = 0; v < 256; v++) {
    acc += histogram[v]
    if (acc >= total * 0.01) {
      low = v
      break
    }
  }
  for (let acc = 0, v = 255; v >= 0; v--) {
    acc += histogram[v]
    if (acc >= total * 0.01) {
      high = v
      break
    }
  }
  const range = Math.max(1, high - low)
  const data = new Uint8ClampedArray(total)
  for (let i = 0; i < total; i++) data[i] = clamp(((img.data[i] - low) * 255) / range)
  return { data, width: img.width, height: img.height }
}

/** Borde blanco alrededor (Tesseract lee mal el texto pegado al borde, docs/154). */
export function padGray(img: GrayImage, pad: number): GrayImage {
  const width = img.width + pad * 2
  const height = img.height + pad * 2
  const data = new Uint8ClampedArray(width * height).fill(255)
  for (let y = 0; y < img.height; y++) data.set(img.data.subarray(y * img.width, (y + 1) * img.width), (y + pad) * width + pad)
  return { data, width, height }
}

/** Interpolación bilineal; fuera de la imagen, blanco. */
function sample(img: GrayImage, x: number, y: number): number {
  if (x < 0 || y < 0 || x > img.width - 1 || y > img.height - 1) return 255
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.min(x0 + 1, img.width - 1)
  const y1 = Math.min(y0 + 1, img.height - 1)
  const fx = x - x0
  const fy = y - y0
  const d = img.data
  const w = img.width
  const top = d[y0 * w + x0] * (1 - fx) + d[y0 * w + x1] * fx
  const bottom = d[y1 * w + x0] * (1 - fx) + d[y1 * w + x1] * fx
  return top * (1 - fy) + bottom * fy
}

/**
 * Gira la imagen `degrees` grados (positivo = en el sentido del reloj, como `ctx.rotate`),
 * agrandando el lienzo para no cortar nada y rellenando de blanco.
 */
export function rotateGray(img: GrayImage, degrees: number): GrayImage {
  if (!degrees) return img
  const quarter = ((Math.round(degrees) % 360) + 360) % 360
  if (Math.abs(degrees - Math.round(degrees)) < 1e-9 && quarter % 90 === 0) return rotateQuarter(img, quarter)
  const r = (degrees * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const width = Math.ceil(Math.abs(img.width * cos) + Math.abs(img.height * sin))
  const height = Math.ceil(Math.abs(img.width * sin) + Math.abs(img.height * cos))
  const data = new Uint8ClampedArray(width * height)
  const cx = img.width / 2
  const cy = img.height / 2
  for (let y = 0; y < height; y++) {
    const dy = y + 0.5 - height / 2
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - width / 2
      data[y * width + x] = sample(img, cos * dx + sin * dy + cx - 0.5, -sin * dx + cos * dy + cy - 0.5)
    }
  }
  return { data, width, height }
}

/** Giro exacto de 90°, 180° o 270° (fotos de lado), sin interpolar. */
function rotateQuarter(img: GrayImage, degrees: number): GrayImage {
  if (degrees === 0) return img
  const { width: w, height: h, data: src } = img
  const swap = degrees !== 180
  const width = swap ? h : w
  const height = swap ? w : h
  const data = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = src[y * w + x]
      if (degrees === 90) data[x * width + (h - 1 - y)] = v
      else if (degrees === 180) data[(h - 1 - y) * width + (w - 1 - x)] = v
      else data[(w - 1 - x) * width + y] = v
    }
  return { data, width, height }
}

/** Cambia el tamaño por un factor (bilineal). */
export function scaleGray(img: GrayImage, factor: number): GrayImage {
  const width = Math.max(1, Math.round(img.width * factor))
  const height = Math.max(1, Math.round(img.height * factor))
  const data = new Uint8ClampedArray(width * height)
  const fx = img.width / width
  const fy = img.height / height
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data[y * width + x] = sample(img, Math.min(img.width - 1, (x + 0.5) * fx - 0.5), Math.min(img.height - 1, (y + 0.5) * fy - 0.5))
  return { data, width, height }
}

/** Reduce por bloques de `f`×`f` píxeles con la función dada (promedio o máximo). */
function reduceBlocks(img: GrayImage, f: number, mode: "mean" | "max"): GrayImage {
  const width = Math.ceil(img.width / f)
  const height = Math.ceil(img.height / f)
  const data = new Uint8ClampedArray(width * height)
  for (let by = 0; by < height; by++)
    for (let bx = 0; bx < width; bx++) {
      let acc = 0
      let n = 0
      for (let y = by * f; y < Math.min(img.height, (by + 1) * f); y++)
        for (let x = bx * f; x < Math.min(img.width, (bx + 1) * f); x++) {
          const v = img.data[y * img.width + x]
          if (mode === "max") acc = v > acc ? v : acc
          else acc += v
          n++
        }
      data[by * width + bx] = mode === "max" ? acc : acc / n
    }
  return { data, width, height }
}

/** Filtro de máximo o de promedio de radio `r` sobre una imagen chica. */
function neighborhood(img: GrayImage, r: number, mode: "mean" | "max"): GrayImage {
  const { width, height } = img
  const data = new Uint8ClampedArray(width * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let acc = 0
      let n = 0
      for (let yy = Math.max(0, y - r); yy <= Math.min(height - 1, y + r); yy++)
        for (let xx = Math.max(0, x - r); xx <= Math.min(width - 1, x + r); xx++) {
          const v = img.data[yy * width + xx]
          if (mode === "max") acc = v > acc ? v : acc
          else acc += v
          n++
        }
      data[y * width + x] = mode === "max" ? acc : acc / n
    }
  return { data, width, height }
}

/**
 * P3 — aplanar la luz. Se estima el brillo del papel en cada zona (máximo por bloques, que
 * salta la tinta, y luego suavizado) y se divide cada píxel entre él: el papel queda blanco
 * en toda la hoja y la tinta conserva su contraste aunque una mitad esté en sombra. En una
 * foto pareja casi no cambia nada.
 */
export function flattenLight(img: GrayImage): GrayImage {
  const block = Math.max(16, Math.round(Math.max(img.width, img.height) / 100))
  const small = neighborhood(neighborhood(reduceBlocks(img, block, "max"), 1, "max"), 2, "mean")
  const data = new Uint8ClampedArray(img.width * img.height)
  for (let y = 0; y < img.height; y++) {
    const sy = Math.min(small.height - 1, Math.max(0, (y + 0.5) / block - 0.5))
    for (let x = 0; x < img.width; x++) {
      const bg = sample(small, Math.min(small.width - 1, Math.max(0, (x + 0.5) / block - 0.5)), sy)
      data[y * img.width + x] = clamp((img.data[y * img.width + x] * 255) / Math.max(bg, 1))
    }
  }
  return { data, width: img.width, height: img.height }
}

/**
 * P2 — ángulo para enderezar la foto, en grados (para `rotateGray`), por perfil de
 * proyección: se prueban giros de −25° a 25° y se queda con el que deja los renglones más
 * marcados (más diferencia entre filas con tinta y filas de papel). Se calcula sobre una
 * copia de ~900 px: 15–35 ms. Sin tinta suficiente devuelve 0.
 */
export function estimateSkew(img: GrayImage, maxDegrees = 25): number {
  const f = Math.max(1, Math.ceil(Math.max(img.width, img.height) / 900))
  const small = f > 1 ? reduceBlocks(img, f, "mean") : img
  let sum = 0
  for (const v of small.data) sum += v
  const threshold = (sum / small.data.length) * 0.75
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i < small.data.length; i++)
    if (small.data[i] < threshold) {
      xs.push(i % small.width)
      ys.push(Math.floor(i / small.width))
    }
  if (xs.length < 50) return 0
  const offset = small.width + 1
  const bins = new Float64Array(small.height + small.width * 2 + 2)
  const score = (deg: number) => {
    const r = (deg * Math.PI) / 180
    const cos = Math.cos(r)
    const sin = Math.sin(r)
    bins.fill(0)
    for (let k = 0; k < xs.length; k++) bins[Math.round(ys[k] * cos - xs[k] * sin) + offset]++
    let v = 0
    for (let b = 1; b < bins.length; b++) {
      const d = bins[b] - bins[b - 1]
      v += d * d
    }
    return v
  }
  let best = 0
  let bestScore = score(0)
  const flat = bestScore
  for (let a = -maxDegrees; a <= maxDegrees; a += 1) {
    const s = score(a)
    if (s > bestScore) {
      bestScore = s
      best = a
    }
  }
  const coarse = best
  for (let a = coarse - 1; a <= coarse + 1.0001; a += 0.1) {
    const s = score(a)
    if (s > bestScore) {
      bestScore = s
      best = a
    }
  }
  // Sin un pico claro (manchas, una foto sin renglones) no se gira.
  if (Math.abs(best) < 0.4 || bestScore < flat * 1.05) return 0
  return -Math.round(best * 10) / 10
}

/** Filas con tinta: más de unos pocos píxeles oscuros. */
function inkRows(img: GrayImage): boolean[] {
  const min = Math.max(3, Math.round(img.width * 0.004))
  const rows: boolean[] = []
  for (let y = 0; y < img.height; y++) {
    let n = 0
    for (let x = 0, i = y * img.width; x < img.width; x++, i++) if (img.data[i] < 128) n++
    rows.push(n >= min)
  }
  return rows
}

/**
 * Qué parte (0–1) de las filas con tinta cae dentro de algún renglón leído (`lines`: alto
 * de cada renglón como [y0, y1] en la misma imagen). Si la luz dejó media hoja sin leer,
 * la confianza de lo leído puede salir alta (docs/374): esto lo nota.
 */
export function inkCoverage(img: GrayImage, lines: Array<[number, number]>): number {
  const rows = inkRows(img)
  let ink = 0
  let covered = 0
  const margin = 4
  for (let y = 0; y < rows.length; y++) {
    if (!rows[y]) continue
    ink++
    if (lines.some(([y0, y1]) => y >= y0 - margin && y <= y1 + margin)) covered++
  }
  return ink ? covered / ink : 1
}

/**
 * P1 — filas útiles de un ticket o de una hoja de conteo: con nombre (2+ letras) y un
 * número al final («ARROZ 38.50», «Harina 25 kg»). Si la lectura separó los nombres de sus
 * precios, quedan pocas.
 */
export function usefulRowCount(text: string): number {
  const end = /\d(?:[\d.,]*\d)?[.,]?\s*(?:\p{L}{1,3}\.?)?\s*$/u
  return text.split("\n").filter((line) => /\p{L}{2}/u.test(line) && end.test(line.trim())).length
}
