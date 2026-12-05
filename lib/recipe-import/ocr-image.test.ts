import { describe, expect, it } from "vitest"
import {
  estimateSkew,
  flattenLight,
  inkCoverage,
  padGray,
  rotateGray,
  stretchContrast,
  toGray,
  usefulRowCount,
  type GrayImage,
} from "./ocr-image"

/** Hoja blanca con renglones de «texto» (barras con huecos), como una receta. */
function page(width = 800, height = 600, paper = 245, ink = 30): GrayImage {
  const data = new Uint8ClampedArray(width * height).fill(paper)
  for (let line = 0; line < 12; line++) {
    const y0 = 60 + line * 40
    for (let y = y0; y < y0 + 14; y++)
      for (let x = 60; x < width - 60; x++) if (x % 23 < 15) data[y * width + x] = ink
  }
  return { data, width, height }
}

const mean = (img: GrayImage, x0: number, y0: number, x1: number, y1: number) => {
  let sum = 0
  let n = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) (sum += img.data[y * img.width + x]), n++
  return sum / n
}

describe("toGray", () => {
  it("convierte RGBA a luminancia", () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255])
    const g = toGray(rgba, 3, 1)
    expect(Array.from(g.data)).toEqual([255, 0, 76])
  })
})

describe("estimateSkew (P2, enderezar)", () => {
  it("una hoja derecha da 0°", () => {
    expect(Math.abs(estimateSkew(page()))).toBeLessThan(0.3)
  })

  it.each([3, -8, 15, -20])("encuentra la inclinación de %s° y la corrige", (deg) => {
    const tilted = rotateGray(page(), deg)
    const correction = estimateSkew(tilted)
    expect(correction).toBeCloseTo(-deg, 0)
    expect(Math.abs(estimateSkew(rotateGray(tilted, correction)))).toBeLessThan(0.5)
  })

  it("una imagen sin texto no se gira", () => {
    const blank: GrayImage = { data: new Uint8ClampedArray(400 * 300).fill(250), width: 400, height: 300 }
    expect(estimateSkew(blank)).toBe(0)
  })
})

describe("rotateGray", () => {
  it("rellena de blanco lo que queda fuera y agranda el lienzo", () => {
    const r = rotateGray(page(400, 300), 10)
    expect(r.width).toBeGreaterThan(400)
    expect(r.height).toBeGreaterThan(300)
    expect(r.data[0]).toBe(255)
  })
})

describe("flattenLight (P3, aplanar la luz)", () => {
  it("deja el papel parejo aunque un lado esté oscuro", () => {
    const img = page()
    // luz desigual: de 35 % (izquierda) a 95 % (derecha)
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++) img.data[y * img.width + x] *= 0.35 + 0.6 * (x / img.width)
    const flat = flattenLight(img)
    const left = mean(flat, 5, 5, 50, 50)
    const right = mean(flat, img.width - 50, 5, img.width - 5, 50)
    expect(Math.abs(left - right)).toBeLessThan(20)
    expect(left).toBeGreaterThan(200)
    // la tinta sigue oscura frente al papel
    expect(mean(flat, 69, 60, 84, 74)).toBeLessThan(left - 100)
  })

  it("no cambia una foto que ya está pareja", () => {
    const img = page()
    const flat = flattenLight(img)
    expect(Math.abs(mean(flat, 5, 5, 50, 50) - mean(img, 5, 5, 50, 50))).toBeLessThan(15)
  })
})

describe("stretchContrast y padGray", () => {
  it("lleva el papel a blanco y la tinta a negro", () => {
    const s = stretchContrast(page(800, 600, 180, 90))
    expect(mean(s, 5, 5, 50, 50)).toBeGreaterThan(245)
    expect(mean(s, 69, 60, 84, 74)).toBeLessThan(10)
  })

  it("agrega el borde blanco", () => {
    const p = padGray(page(100, 80), 10)
    expect([p.width, p.height]).toEqual([120, 100])
    expect(p.data[0]).toBe(255)
  })
})

describe("inkCoverage (disparador de relectura por poco texto)", () => {
  it("cuenta qué parte de los renglones con tinta quedó leída", () => {
    const img = page()
    const lines = Array.from({ length: 12 }, (_, i) => [60 + i * 40, 74 + i * 40] as [number, number])
    expect(inkCoverage(img, lines)).toBeGreaterThan(0.95)
    expect(inkCoverage(img, lines.slice(-1))).toBeLessThan(0.15)
  })

  it("una hoja en blanco cuenta como cubierta", () => {
    const blank: GrayImage = { data: new Uint8ClampedArray(200 * 100).fill(250), width: 200, height: 100 }
    expect(inkCoverage(blank, [])).toBe(1)
  })
})

describe("usefulRowCount (P1, filas «nombre … cantidad»)", () => {
  it("cuenta las filas con nombre y número al final", () => {
    const rows = "ARROZ PROGRESO 2LB      38.50\nACEITE 750ML 72.00\nHarina 25 kg\nAzúcar 12\nSUBTOTAL"
    expect(usefulRowCount(rows)).toBe(4)
  })

  it("no cuenta los precios ni los nombres sueltos (columnas separadas)", () => {
    const split = "POLLO ENTERO KG\nCEBOLLA BLANCA\n38.\n72.\n>0\n00"
    expect(usefulRowCount(split)).toBe(0)
  })
})
