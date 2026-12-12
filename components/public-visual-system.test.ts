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
    (f.startsWith("landing-") || f === "home-content.tsx" || f === "marketing-ui.tsx" || f === "not-found-content.tsx" || f === "industry-content.tsx" || ["terminos-de-uso", "politica-privacidad", "aviso-de-responsabilidad"].some((p) => f === `${p}-content.tsx`) || f === "plans-comparison.tsx" ||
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

  // docs/406: sin cuadritos de ícono de adorno (un ícono en un cuadro naranja claro).
  it("no hay íconos de adorno en un cuadro de color", () => {
    for (const f of publicFiles) {
      expect(read(f).match(/className="[^"]*\bw-1[0-2] h-1[0-2]\b[^"]*bg-primary\/10[^"]*"|className="[^"]*\bh-1[0-2] w-1[0-2]\b[^"]*bg-primary\/10[^"]*"/g) ?? [], f).toEqual([])
    }
  })

  // docs/406: un solo estilo de título principal. El /contacto con sesión vive dentro de la app.
  it("todo título principal usa PUBLIC_H1", () => {
    for (const f of publicFiles.filter((x) => x !== "contacto-content.tsx")) {
      expect(read(f).match(/<h1 className="/g) ?? [], f).toEqual([])
    }
  })

  // docs/409 (decisión del dueño): los textos naranjas del sitio usan el tono de texto (≥ 4.5),
  // no el naranja exacto de la marca, que sobre el papel queda en 3.3.
  it("el sitio público no vuelve al naranja exacto en sus textos", () => {
    const css = readFileSync(join(dir, "..", "app", "globals.css"), "utf8")
    expect(css).not.toMatch(/\.gm-landing-root \.text-primary\s*\{/)
  })
})
