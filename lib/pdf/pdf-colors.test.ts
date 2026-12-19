import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import { CURATED_THEMES, getBusinessThemeRgb, themeStorageKey } from "@/lib/theme-colors"
import { generatePosReceiptPDF } from "./pos-receipt-pdf-generator"
import { contrast, pdfColors, type Rgb } from "./pdf-colors"

const DIR = join(process.cwd(), "lib", "pdf")
const generators = readdirSync(DIR).filter((f) => f.endsWith("-pdf-generator.ts"))

describe("colores de los PDF (docs/433)", () => {
  beforeEach(() => localStorage.clear())

  it("cada color se lee sobre papel blanco y sobre su propia franja", () => {
    for (const theme of CURATED_THEMES) {
      localStorage.setItem("main_color_theme", theme.slug)
      const c = pdfColors("main")
      expect(contrast(c.ink, [255, 255, 255]), theme.slug).toBeGreaterThanOrEqual(3)
      expect(contrast(c.onFill, c.fill), theme.slug).toBeGreaterThanOrEqual(3)
      expect(new Set(c.series.map(String)).size, theme.slug).toBe(8)
    }
  })

  it("el negocio usa su color propio y, si no tiene, el de la persona", () => {
    localStorage.setItem("main_color_theme", "azul-acero")
    localStorage.setItem(themeStorageKey("biz"), "verde-albahaca")
    expect(pdfColors("biz").fill).not.toEqual(pdfColors("main").fill)
    expect(pdfColors("sin-color").fill).toEqual(pdfColors("main").fill)
    expect(pdfColors("main").fill).toEqual(getBusinessThemeRgb("main"))
  })

  it("todos los generadores toman sus colores de pdfColors, sin color de marca fijo", () => {
    expect(generators.length).toBeGreaterThanOrEqual(10)
    for (const f of generators) {
      const src = readFileSync(join(DIR, f), "utf8")
      expect(src, f).toContain("pdfColors(")
      expect(src, f).not.toMatch(/41, 98, 255|240, 248, 255|240, 83, 36|124, 58, 237|BRAND_ORANGE|getBusinessThemeRgb/)
    }
  })

  it("el recibo sale con el color del negocio", () => {
    const op = ([r, g, b]: Rgb) => [r, g, b].map((v) => (v / 255).toFixed(3).replace(/\.?0+$/, "")).join(" ")
    const receipt = { paid: true, tableLabel: "Mesa 1", at: "2026-12-18T12:00:00.000Z", lines: [], subtotal: 10, discount: 0, tip: 0, total: 10, taxes: [], taxAdded: 0 } as never
    localStorage.setItem(themeStorageKey("biz"), "verde-albahaca")
    const green = pdfColors("biz").ink
    const out = generatePosReceiptPDF(receipt, { businessId: "biz" }).output()
    const nums = [...out.matchAll(/^([\d.]+) ([\d.]+) ([\d.]+) rg$/gm)].map((m) => m.slice(1).map(Number))
    expect(nums.some((n) => n.every((v, i) => Math.abs(v - green[i] / 255) < 0.01)), op(green)).toBe(true)
  })
})
