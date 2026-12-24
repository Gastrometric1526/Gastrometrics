import { describe, expect, it } from "vitest"
import { readFileSync, writeFileSync } from "fs"
import path from "path"
import { CLASSIC_LIGHT_SURFACES, WHITE_LIGHT_SURFACES, contrast, lightAccentTokens, palettedThemes, themePalette, themePalettesCss } from "./theme-palette"
import { CURATED_THEMES, DEFAULT_THEME_SLUG } from "./theme-colors"

// docs/389: paleta completa por tema, con contraste WCAG AA en claro y en oscuro.
const CSS_FILE = path.join(__dirname, "..", "app", "theme-palettes.css")
const globals = readFileSync(path.join(__dirname, "..", "app", "globals.css"), "utf8")

/** Valor de un token en :root (claro) o .dark de globals.css: los colores de estado. */
function baseToken(name: string, mode: "light" | "dark"): string {
  const block = mode === "light" ? globals.slice(globals.indexOf(":root {"), globals.indexOf(".dark {")) : globals.slice(globals.indexOf(".dark {"))
  const m = block.match(new RegExp(`${name}:\\s*([^;]+);`))
  if (!m) throw new Error(name)
  return m[1].replace(/\/\*.*$/, "").trim()
}

describe("paleta completa por tema (docs/389)", () => {
  it("el CSS generado está al día con lib/theme-palette.ts", () => {
    const css = themePalettesCss()
    if (process.env.UPDATE_THEME_CSS) writeFileSync(CSS_FILE, css)
    expect(readFileSync(CSS_FILE, "utf8").replace(/\r\n/g, "\n")).toBe(css)
  })

  it("Naranja Brasa conserva paleta oscura clásica y también se combina con Claro blanco", () => {
    expect(palettedThemes().some((t) => t.slug === DEFAULT_THEME_SLUG)).toBe(false)
    expect(themePalettesCss()).not.toContain(`data-theme="${DEFAULT_THEME_SLUG}"].dark`)
    expect(palettedThemes()).toHaveLength(CURATED_THEMES.length - 1)
  })

  it("los colores de estado no se tocan (éxito, advertencia, error, info y sus fondos)", () => {
    const tokens = Object.keys(themePalette(palettedThemes()[0], "light"))
    for (const t of ["--success", "--warning", "--destructive", "--info", "--success-soft", "--warning-soft", "--danger-soft", "--info-soft", "--primary", "--chart-1"])
      expect(tokens).not.toContain(t)
  })

  it("Sistema en claro conserva todas las superficies clásicas, sin tinte de color", () => {
    expect(CLASSIC_LIGHT_SURFACES).toEqual(["--background", "--card", "--secondary", "--muted"].map((t) => baseToken(t, "light")))
    for (const theme of CURATED_THEMES) {
      expect(Object.keys(lightAccentTokens(theme))).toEqual(["--primary-soft", "--primary-text", "--primary-foreground", "--sidebar-accent"])
      expect(themePalettesCss()).toContain(`html[data-display-mode="system"][data-theme="${theme.slug}"]:not(.dark)`)
    }
  })

  for (const theme of CURATED_THEMES) {
    it(`${theme.label} · Claro blanco: superficies sin tinte y acento legible en ambos modos claros`, () => {
      const p = themePalette(theme, "light")
      expect(p["--background"]).toBe("0 0% 100%")
      for (const [k,v] of Object.entries(WHITE_LIGHT_SURFACES)) expect(p[k]).toBe(v)
      const accent = lightAccentTokens(theme)
      expect(contrast(accent["--primary-foreground"], theme.primary)).toBeGreaterThanOrEqual(4.5)
      for (const surface of [p["--sidebar"], p["--sidebar-active"], baseToken("--sidebar", "light"), baseToken("--sidebar-active", "light")]) expect(contrast(accent["--sidebar-accent"], surface)).toBeGreaterThanOrEqual(3)
      for (const surface of [...CLASSIC_LIGHT_SURFACES, ...["--background", "--card", "--muted", "--secondary", "--canvas-alt", "--primary-soft"].map((k) => p[k])]) {
        expect(contrast(accent["--primary-text"], surface)).toBeGreaterThanOrEqual(4.5)
      }
    })
  }

  for (const theme of palettedThemes())
    for (const mode of ["light", "dark"] as const) {
      it(`${theme.label} · ${mode === "light" ? "claro" : "oscuro"}: contraste AA`, () => {
        const p = themePalette(theme, mode)
        const surfaces = [p["--background"], p["--card"], p["--popover"], p["--muted"], p["--secondary"], p["--accent"]]
        const failures: string[] = []
        const need = (fg: string, bgs: string[], min: number, what: string) => {
          for (const bg of bgs) {
            const c = contrast(fg, bg)
            if (c < min) failures.push(`${what} ${fg} sobre ${bg}: ${c.toFixed(2)} < ${min}`)
          }
        }
        need(p["--foreground"], surfaces, 4.5, "texto")
        need(p["--muted-foreground"], [p["--background"], p["--card"], p["--muted"], p["--secondary"]], 4.5, "texto secundario")
        need(p["--text-3"], [p["--background"], p["--card"], p["--muted"]], 4.5, "text-3")
        need(p["--text-4"], [p["--background"], p["--card"], p["--muted"]], 4.5, "text-4")
        need(p["--primary-text"], [p["--background"], p["--card"], p["--muted"], p["--primary-soft"]], 4.5, "texto del tema")
        need(p["--sidebar-foreground"], [p["--sidebar"], p["--sidebar-active"]], 4.5, "menú")
        need(p["--sidebar-muted"], [p["--sidebar"], p["--sidebar-active"]], 4.5, "menú apagado")
        need(p["--input"], [p["--background"], p["--card"]], 3, "borde de campo")
        // La barra del módulo activo (docs/371) se sigue viendo sobre el menú con tinte (≥ 3).
        const accent = globals.match(new RegExp(`html\\[data-theme="${theme.slug}"\\] \\{[^}]*--sidebar-accent:\\s*([^;]+);`))
        expect(accent, `--sidebar-accent de ${theme.slug}`).not.toBeNull()
        need(mode === "light" ? p["--sidebar-accent"] : accent![1].trim(), [p["--sidebar"]], 3, "barra del módulo activo")
        // Sobre el fondo del elemento activo, nunca peor que con el menú café de antes.
        const before = contrast(accent![1].trim(), baseToken("--sidebar-active", "light"))
        if (mode === "dark") expect(contrast(accent![1].trim(), p["--sidebar-active"])).toBeGreaterThanOrEqual(before - 0.15)
        else need(p["--sidebar-accent"], [p["--sidebar-active"]], 3, "barra del módulo activo")
        // Los colores de estado siguen legibles sobre los fondos nuevos.
        for (const s of ["--success", "--warning", "--destructive", "--info"]) need(baseToken(s, mode), [p["--background"], p["--card"]], 4.5, s)
        expect(failures).toEqual([])
      })
    }
})
