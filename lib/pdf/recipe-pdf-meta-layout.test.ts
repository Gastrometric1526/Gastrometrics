import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest"
import { readFileSync } from "fs"
import path from "path"
import { jsPDF } from "jspdf"
import { generateRecipePDF, paxPreviewFactor } from "./recipe-pdf-generator"
import { __setCjkFontBinaryForTests, setPdfCjkMode } from "./pdf-cjk-font"
import { getPdfLabels } from "@/lib/i18n/pdf-labels"
import type { Recipe } from "@/types/recipe"

// Bloque de datos de la copia administrativa (docs/373): en portugués «Rendimento em peso
// (est.):» quedaba montada sobre «450 g» porque el valor iba a una distancia fija.
// Aquí se registra cada doc.text del generador real con su ancho real y se comprueba,
// en los 6 idiomas, que ninguna etiqueta llega a la x de su valor y que el valor no
// pasa a la columna de al lado.

type Call = { text: string; x: number; y: number; width: number }
let calls: Call[] = []

const recorder = function (this: jsPDF) {
  const original = this.text.bind(this)
  const doc = this
  ;(doc as unknown as { text: unknown }).text = (text: unknown, x: number, y: number, ...rest: unknown[]) => {
    if (typeof text === "string") calls.push({ text, x, y, width: doc.getTextWidth(text) })
    return (original as (...a: unknown[]) => jsPDF)(text, x, y, ...rest)
  }
}
const events = (jsPDF.API as unknown as { events: unknown[] }).events
const entry = ["initialized", recorder]
beforeAll(() => {
  events.push(entry)
})
afterAll(() => {
  events.splice(events.indexOf(entry), 1)
})
afterEach(() => {
  localStorage.removeItem("app_language")
  setPdfCjkMode(false)
  __setCjkFontBinaryForTests(null)
})

const recipe = {
  id: "r1",
  name: "Costilla de cerdo glaseada con salsa de tamarindo y chile ancho",
  classification: "Carnes y asados (Rôtisseur)",
  plate: "Limpieza de paladar",
  step: "Intermedio vegetal",
  servings: 4,
  yieldAmount: 4,
  yieldUnit: "porciones",
  ingredients: [
    { id: "l1", ingredientId: "i1", name: "Costilla", category: "CARNES", quantity: 450, unit: "gramos", measure: "g", cost: 0, unitCost: 0.02, costPerMeasure: 0.02, extension: 9 },
  ],
  procedure: ["Glasear"],
  totalCost: 9,
  costPerServing: 2.25,
  unitPrice: 8,
  businessId: "main",
  metadata: { createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", version: 1 },
} as unknown as Recipe

// Mismas medidas que generateRecipePDF (margen 12; la copia administrativa es apaisada):
// bordes de las 3 columnas según el ancho real de la página.
const margin = 12
const columnsFor = (pageWidth: number) => {
  const contentWidth = pageWidth - margin * 2
  return [0, 1, 2].map((i) => {
    const x = margin + (i * contentWidth) / 3
    return { x, right: x + contentWidth / 3 - 4 }
  })
}

const fontBinary = readFileSync(path.join(__dirname, "../../public/fonts/NotoSansSC-Regular-subset.ttf")).toString("binary")

describe("bloque de datos de la Ficha administrativa: etiqueta y valor sin montarse (docs/373)", () => {
  for (const lang of ["es", "en", "da", "fr", "pt", "zh"] as const) {
    it(lang, () => {
      localStorage.setItem("app_language", lang)
      if (lang === "zh") {
        __setCjkFontBinaryForTests(fontBinary)
        setPdfCjkMode(true)
      }
      calls = []
      const doc = generateRecipePDF(recipe, { type: "administrative" } as never)
      const columns = columnsFor(doc.internal.pageSize.getWidth())
      const labels = getPdfLabels()
      const metaLabels = [labels.clasificacion, labels.plato, labels.etapaEstacion, labels.rendimiento, labels.rendPesoEstimado]
      for (const label of metaLabels) {
        const i = calls.findIndex((c) => c.text === label)
        expect(i, `${lang}: falta la etiqueta «${label}»`).toBeGreaterThanOrEqual(0)
        const lab = calls[i]
        const value = calls[i + 1]
        const column = columns.find((c) => Math.abs(c.x - lab.x) < 0.01)
        expect(column, `${lang}: «${label}» fuera de las columnas`).toBeDefined()
        expect(value.y).toBe(lab.y)
        expect(value.text.length).toBeGreaterThan(0)
        // La etiqueta termina antes de que empiece el valor…
        expect(lab.x + lab.width, `${lang}: «${label}» pisa «${value.text}»`).toBeLessThan(value.x)
        // …y el valor no invade la columna de al lado.
        expect(value.x + value.width, `${lang}: «${value.text}» se sale de su celda`).toBeLessThanOrEqual(column!.right + 0.01)
      }
      expect(calls.some(c => c.text === labels.porciones)).toBe(false) // same yield is not repeated as portions
      // El caso del hallazgo: el rendimiento en peso sale completo.
      const weight = calls[calls.findIndex((c) => c.text === labels.rendPesoEstimado) + 1]
      expect(weight.text).toBe("450 g")
    })
  }
})

  it("uses compact physical yield, with no misleading servings or cross-dimension warning", () => {
    localStorage.setItem("app_language", "es")
    calls = []
    const physical = {...recipe, yieldAmount: .875, yieldUnit: "kg", servings: 1, ingredients: [{...recipe.ingredients[0], unit: "unidad", quantity: 50}]}
    generateRecipePDF(physical, {type:"administrative"} as never)
    const labels = getPdfLabels()
    const value = calls[calls.findIndex(c => c.text === labels.rendimiento) + 1]
    expect(value.text).toContain("0.88")
    expect(calls.some(c => c.text === labels.porciones)).toBe(false)
    expect(calls.some(c => c.text === labels.rendPesoEstimado)).toBe(false)
  })

describe("Pax multiplier in active recipe export only", () => {
  for (const lang of ["es", "en", "da", "fr", "pt", "zh"] as const) {
    it(`${lang}: actual factor in both PDF variants and no factor inferred from ordinary names`, () => {
      localStorage.setItem("app_language", lang)
      if (lang === "zh") {
        __setCjkFontBinaryForTests(fontBinary)
        setPdfCjkMode(true)
      }
      const scaled = {...recipe, yieldAmount: 12, servings: 12}
      calls = []
      const doc = generateRecipePDF(scaled, {type:"administrative", previewBaseYield:10})
      const labels = getPdfLabels()
      const i = calls.findIndex(c => c.text === labels.multiplicadorPax)
      expect(i).toBeGreaterThanOrEqual(0)
      const lab = calls[i], value = calls[i+1]
      expect(value.text).toBe("×1.2")
      const col = columnsFor(doc.internal.pageSize.getWidth()).find(c => Math.abs(c.x - lab.x) < 0.01)
      expect(col).toBeDefined()
      expect(lab.x + lab.width).toBeLessThan(value.x)
      expect(value.x + value.width).toBeLessThanOrEqual(col!.right + 0.01)
      calls = []
      generateRecipePDF(scaled, {type:"employee", previewBaseYield:10})
      expect(calls.some(c => c.text === labels.multiplicadorPax + " ×1.2")).toBe(true)
      calls = []
      generateRecipePDF({...scaled, name: "Sauce ×5"}, {type:"administrative"})
      expect(calls.some(c => c.text === labels.multiplicadorPax)).toBe(false)
    })
  }
  it("uses physical yield, rejects missing/invalid or unchanged preview base", () => {
    const mass = {...recipe, yieldAmount:.875, yieldUnit:"kg"}
    expect(paxPreviewFactor(mass, {type:"employee", previewBaseYield:.5})).toBe("×1.75")
    expect(paxPreviewFactor(mass, {type:"employee", previewBaseYield:.875})).toBe("")
    expect(paxPreviewFactor(mass, {type:"employee", previewBaseYield:Infinity})).toBe("")
    expect(paxPreviewFactor(mass, {type:"employee"})).toBe("")
  })
})
