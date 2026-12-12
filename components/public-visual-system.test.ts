/**
 * Sistema visual del sitio público (docs/401): los títulos de sección usan PUBLIC_H2 y las
 * etiquetas sobre el título PUBLIC_KICKER (gris). El naranja queda para las acciones, y el
 * título principal no pasa de 56 px en computadora ni de 38 en el celular.
 */
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const dir = join(__dirname)
const publicFiles = readdirSync(dir).filter(
  (f) =>
    /\.tsx$/.test(f) &&
    !f.includes(".test.") &&
    (f.startsWith("landing-") || f === "home-content.tsx" || f === "marketing-ui.tsx" || f === "not-found-content.tsx" || f === "industry-content.tsx" || f === "plans-comparison.tsx" ||
      ["about", "caracteristicas-detail", "contacto", "food-cost-calculator", "planes", "recursos", "resource-article", "reviews-page"].some((p) => f === `${p}-content.tsx`)),
)
const read = (f: string) => readFileSync(join(dir, f), "utf8")

describe("sistema visual del sitio público (docs/401)", () => {
  it("revisa los archivos del sitio público", () => {
    expect(publicFiles).toContain("home-content.tsx")
    expect(publicFiles.length).toBeGreaterThan(10)
  })

  it("ningún título de sección lleva un tamaño grande escrito a mano", () => {
    for (const f of publicFiles) {
      const handSized = read(f).match(/<h2 className="[^"]*md:text-\[(4\d|5\d)px\][^"]*"/g) ?? []
      expect(handSized, f).toEqual([])
    }
  })

  it("ninguna etiqueta sobre un título va en naranja", () => {
    for (const f of publicFiles) {
      expect(read(f).match(/className="text-xs font-semibold text-primary[^"]*"/g) ?? [], f).toEqual([])
    }
  })

  it("el título principal no pasa de 56 px en computadora ni de 38 en el celular", () => {
    for (const f of publicFiles) {
      for (const h1 of read(f).match(/<h1 className="[^"]*"/g) ?? []) {
        for (const [, px] of h1.matchAll(/text-\[(\d+)px\]/g)) expect(Number(px), `${f}: ${h1}`).toBeLessThanOrEqual(56)
        expect(h1, f).not.toMatch(/(^|\s)(md:|lg:|xl:)?text-(6xl|7xl|8xl|9xl)/)
        const mobile = h1.match(/className="(?:[^"]*\s)?text-\[(\d+)px\]/)
        if (mobile) expect(Number(mobile[1]), `${f} celular`).toBeLessThanOrEqual(38)
      }
    }
  })
})
