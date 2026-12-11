/**
 * Paleta completa de cada tema (docs/389, pedido del dueño): el color del tema ya no cambia solo
 * botones y acentos, también el fondo general, las tarjetas, el menú lateral, las superficies
 * secundarias, los bordes, los campos y lo seleccionado — con los MISMOS tokens de globals.css
 * (--background, --card, --sidebar…), sin otro sistema.
 *
 * - Naranja Brasa (el predeterminado) conserva el papel color hueso de docs/371: no se genera
 *   nada para él y manda :root / .dark de globals.css.
 * - Los demás temas toman el matiz de su --primary con poca saturación: fondos suaves, cálidos y
 *   profesionales, en claro y en oscuro.
 * - Los colores de estado (éxito, advertencia, error, info, inventario, finanzas) no se tocan.
 * - Cada texto llega a contraste AA (≥ 4.5) y cada borde de campo a ≥ 3 sobre su fondo: lo
 *   comprueba lib/theme-palette.test.ts para todos los temas en los dos modos.
 *
 * El CSS que lo aplica es app/theme-palettes.css, generado desde aquí:
 *   UPDATE_THEME_CSS=1 npx vitest run lib/theme-palette.test.ts
 * (la prueba falla si el archivo no coincide con esta función).
 */

import { CURATED_THEMES, DEFAULT_THEME_SLUG, type CuratedTheme } from "./theme-colors"

export type ThemeMode = "light" | "dark"
export type PaletteTokens = Record<string, string>

interface Hsl {
  h: number
  s: number
  l: number
}

export function parseHsl(triplet: string): Hsl {
  const [h, s, l] = triplet.split(/\s+/).map((v) => Number.parseFloat(v))
  return { h, s, l }
}

const fmt = (n: number) => String(Math.round(n * 10) / 10)
const hsl = (h: number, s: number, l: number) => `${fmt(h)} ${fmt(Math.max(0, Math.min(100, s)))}% ${fmt(l)}%`

function hslToRgb({ h, s, l }: Hsl): [number, number, number] {
  const S = s / 100
  const L = l / 100
  const k = (n: number) => (n + h / 30) % 12
  const a = S * Math.min(L, 1 - L)
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

function luminance(rgb: [number, number, number]): number {
  const c = rgb.map((v) => {
    const x = v / 255
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

/** Contraste WCAG entre dos tripletes HSL de los tokens. */
export function contrast(a: string, b: string): number {
  const la = luminance(hslToRgb(parseHsl(a)))
  const lb = luminance(hslToRgb(parseHsl(b)))
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/**
 * Mueve la luminosidad del color (mismo matiz y saturación) hasta llegar a `min` de contraste
 * sobre todos los fondos: hacia oscuro en modo claro y hacia claro en modo oscuro.
 */
function reach(h: number, s: number, l: number, backgrounds: string[], min: number, mode: ThemeMode): string {
  let light = l
  for (let i = 0; i < 200; i++) {
    const c = hsl(h, s, light)
    if (backgrounds.every((bg) => contrast(c, bg) >= min)) return c
    light += mode === "light" ? -0.5 : 0.5
    if (light <= 0 || light >= 100) break
  }
  return hsl(h, s, mode === "light" ? 0 : 100)
}

/**
 * Mismo matiz y saturación, con la luminosidad que da la MISMA luminancia que `target`: el menú
 * lateral con tinte se ve igual de hondo que el café original (un verde a 19 % se ve más claro que
 * un café a 19 %), así la barra del módulo activo y los textos del menú no pierden contraste.
 */
function sameLuminance(h: number, s: number, target: string): string {
  const want = luminance(hslToRgb(parseHsl(target)))
  let lo = 0
  let hi = 60
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (luminance(hslToRgb({ h, s, l: mid })) < want) lo = mid
    else hi = mid
  }
  return hsl(h, s, lo)
}

/** Tokens de un tema en un modo. Naranja Brasa no lleva: usa el papel hueso de globals.css. */
export function themePalette(theme: Pick<CuratedTheme, "primary">, mode: ThemeMode): PaletteTokens {
  const { h, s } = parseHsl(theme.primary)
  // Tinte: suave aun con colores muy saturados; casi gris con Carbón.
  const tint = Math.max(6, Math.min(40, s * 0.45))
  const ink = Math.min(24, s * 0.3)

  if (mode === "light") {
    const background = hsl(h, tint, 96.5)
    const card = hsl(h, tint * 0.9, 99)
    const muted = hsl(h, tint * 0.75, 93)
    const secondary = hsl(h, tint * 0.75, 92)
    const surfaces = [background, card, muted, secondary]
    const foreground = reach(h, ink, 14, surfaces, 7, mode)
    // Luminancia del menú café de globals.css (:root): --sidebar y --sidebar-active.
    const sidebar = sameLuminance(h, Math.min(28, s * 0.35), "22 22% 11.6%")
    const sidebarActive = sameLuminance(h, Math.min(24, s * 0.3), "22 20% 18.5%")
    const primarySoft = hsl(h, Math.min(80, s), 95)
    return {
      "--background": background,
      "--foreground": foreground,
      "--card": card,
      "--card-foreground": foreground,
      "--popover": card,
      "--popover-foreground": foreground,
      "--secondary": secondary,
      "--secondary-foreground": foreground,
      "--muted": muted,
      "--muted-foreground": reach(h, Math.min(16, tint * 0.5), 40, surfaces, 4.6, mode),
      "--accent": secondary,
      "--accent-foreground": foreground,
      "--border": hsl(h, tint * 0.6, 84),
      "--input": reach(h, Math.min(16, tint * 0.5), 62, [background, card], 3, mode),
      "--canvas-alt": hsl(h, tint * 0.85, 94.5),
      "--hairline": hsl(h, tint * 0.7, 90),
      "--text-3": reach(h, Math.min(14, tint * 0.45), 40, surfaces, 4.6, mode),
      "--text-4": reach(h, Math.min(12, tint * 0.4), 44, surfaces, 4.6, mode),
      "--sidebar": sidebar,
      "--sidebar-foreground": reach(h, Math.min(30, s * 0.4), 88, [sidebar, sidebarActive], 7, "dark"),
      "--sidebar-muted": reach(h, Math.min(14, s * 0.2), 66, [sidebar, sidebarActive], 4.6, "dark"),
      "--sidebar-active": sidebarActive,
      "--sidebar-border": sameLuminance(h, Math.min(22, s * 0.28), "22 18% 20%"),
      "--primary-soft": primarySoft,
      "--primary-text": reach(h, s, parseHsl(theme.primary).l, [...surfaces, primarySoft], 4.6, mode),
    }
  }

  const background = hsl(h, Math.min(20, s * 0.25), 8)
  const card = hsl(h, Math.min(18, s * 0.22), 10.5)
  const popover = hsl(h, Math.min(16, s * 0.2), 12.5)
  const muted = hsl(h, Math.min(14, s * 0.18), 14)
  const secondary = hsl(h, Math.min(14, s * 0.18), 15)
  const accent = hsl(h, Math.min(14, s * 0.18), 16)
  const surfaces = [background, card, popover, muted, secondary, accent]
  const foreground = reach(h, Math.min(28, s * 0.35), 92, surfaces, 7, mode)
  const sidebar = hsl(h, Math.min(22, s * 0.28), 5.5)
  const sidebarActive = hsl(h, Math.min(18, s * 0.24), 12)
  const primarySoft = hsl(h, Math.min(45, s * 0.6), 14)
  return {
    "--background": background,
    "--foreground": foreground,
    "--card": card,
    "--card-foreground": foreground,
    "--popover": popover,
    "--popover-foreground": foreground,
    "--secondary": secondary,
    "--secondary-foreground": foreground,
    "--muted": muted,
    "--muted-foreground": reach(h, Math.min(14, s * 0.18), 66, surfaces, 4.6, mode),
    "--accent": accent,
    "--accent-foreground": foreground,
    "--border": hsl(h, Math.min(14, s * 0.18), 20),
    "--input": reach(h, Math.min(12, s * 0.15), 36, [background, card], 3, mode),
    "--canvas-alt": hsl(h, Math.min(18, s * 0.22), 10),
    "--hairline": hsl(h, Math.min(14, s * 0.18), 15),
    "--text-3": reach(h, Math.min(12, s * 0.15), 64, surfaces, 4.6, mode),
    "--text-4": reach(h, Math.min(10, s * 0.13), 60, surfaces, 4.6, mode),
    "--sidebar": sidebar,
    "--sidebar-foreground": reach(h, Math.min(25, s * 0.3), 86, [sidebar, sidebarActive], 7, mode),
    "--sidebar-muted": reach(h, Math.min(12, s * 0.15), 62, [sidebar, sidebarActive], 4.6, mode),
    "--sidebar-active": sidebarActive,
    "--sidebar-border": hsl(h, Math.min(16, s * 0.2), 12),
    "--primary-soft": primarySoft,
    "--primary-text": reach(h, Math.min(s, 75), Math.max(parseHsl(theme.primary).l, 55), [...surfaces, primarySoft], 4.6, mode),
  }
}

/** Temas que llevan paleta propia: todos menos el predeterminado (papel hueso). */
export function palettedThemes(): CuratedTheme[] {
  return CURATED_THEMES.filter((t) => t.slug !== DEFAULT_THEME_SLUG)
}

/** El CSS de app/theme-palettes.css. */
export function themePalettesCss(): string {
  const block = (selector: string, tokens: PaletteTokens) =>
    `${selector} {\n${Object.entries(tokens)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join("\n")}\n}\n`
  const head = `/* GENERADO por lib/theme-palette.ts (docs/389) — no editar a mano.
   UPDATE_THEME_CSS=1 npx vitest run lib/theme-palette.test.ts
   Paleta completa de cada tema sobre los mismos tokens de globals.css. Naranja Brasa no
   aparece: conserva el papel color hueso. Las páginas públicas fuerzan Naranja Brasa
   (app/layout.tsx) y los PDF solo leen --primary, así que no cambian. */\n\n`
  return (
    head +
    palettedThemes()
      .map((t) => block(`html[data-theme="${t.slug}"]:not(.dark)`, themePalette(t, "light")) + "\n" + block(`html[data-theme="${t.slug}"].dark`, themePalette(t, "dark")))
      .join("\n")
  )
}
