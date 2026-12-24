/** Paletas de pantalla (docs/464, actualización de docs/389).
 * Claro explícito: blanco y grises neutros; Sistema en claro: papel clásico;
 * ambos conservan el acento elegido. Oscuro: paletas originales, sin cambios.
 * Los colores semánticos y los datos de PDF no se modifican.
 * Generación: UPDATE_THEME_CSS=1 npx vitest run lib/theme-palette.test.ts.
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

/** Superficies neutras de Claro explícito (docs/464). No tiñen fondo, tarjetas,
 * campos ni navegación: el color elegido queda como acento, jamás como papel. */
export const WHITE_LIGHT_SURFACES: PaletteTokens = {
  "--background": "0 0% 100%",
  "--foreground": "0 0% 12%",
  "--card": "0 0% 100%",
  "--card-foreground": "0 0% 12%",
  "--popover": "0 0% 100%",
  "--popover-foreground": "0 0% 12%",
  "--secondary": "0 0% 94%",
  "--secondary-foreground": "0 0% 12%",
  "--muted": "0 0% 95%",
  "--muted-foreground": "0 0% 38%",
  "--accent": "0 0% 94%",
  "--accent-foreground": "0 0% 12%",
  "--border": "0 0% 84%",
  "--input": "0 0% 55%",
  "--canvas-alt": "0 0% 97%",
  "--hairline": "0 0% 90%",
  "--text-3": "0 0% 38%",
  "--text-4": "0 0% 42%",
  "--sidebar": "0 0% 11.6%",
  "--sidebar-foreground": "0 0% 88%",
  "--sidebar-muted": "0 0% 68%",
  "--sidebar-active": "0 0% 18.5%",
  "--sidebar-border": "0 0% 20%",
}

/** Fondo Clásico del sistema, cuando el OS está en claro; coincide con :root en
 * globals.css. Solo se calculan aquí los acentos, nunca se duplican sus superficies en CSS. */
export const CLASSIC_LIGHT_SURFACES = ["36 60% 96.5%", "40 100% 99%", "35 38% 92%", "35 38% 93%"]

export function lightAccentTokens(theme: Pick<CuratedTheme, "primary" | "primaryForeground">): PaletteTokens {
  const { h, s, l } = parseHsl(theme.primary)
  const primarySoft = hsl(h, Math.min(80, s), 95)
  // Los acentos deben leerse tanto en blanco como sobre el papel clásico.
  const surfaces = [...CLASSIC_LIGHT_SURFACES, ...["--background", "--card", "--popover", "--secondary", "--muted", "--canvas-alt"].map((k) => WHITE_LIGHT_SURFACES[k]), primarySoft]
  const foreground = contrast(theme.primaryForeground, theme.primary) >= 4.5
    ? theme.primaryForeground
    : contrast("0 0% 10%", theme.primary) >= 4.5 ? "0 0% 10%" : "0 0% 100%"
  return {
    "--primary-soft": primarySoft,
    "--primary-text": reach(h, s, l, surfaces, 4.6, "light"),
    // Mantiene el color del botón; solo corrige el contraste de la etiqueta.
    "--primary-foreground": foreground,
    "--sidebar-accent": reach(h, s, l, [WHITE_LIGHT_SURFACES["--sidebar"], WHITE_LIGHT_SURFACES["--sidebar-active"], "22 22% 11.6%", "22 20% 18.5%"], 3.1, "dark"),
  }
}

/** Tokens de un tema. Oscuro conserva exactamente la paleta anterior de docs/389. */
export function themePalette(theme: Pick<CuratedTheme, "primary" | "primaryForeground">, mode: ThemeMode): PaletteTokens {
  const { h, s } = parseHsl(theme.primary)

  if (mode === "light") return { ...WHITE_LIGHT_SURFACES, ...lightAccentTokens(theme) }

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
  const head = `/* GENERADO por lib/theme-palette.ts (docs/464) — no editar a mano.
   UPDATE_THEME_CSS=1 npx vitest run lib/theme-palette.test.ts
   Claro: superficies blancas/neutras. Sistema en claro: papel clásico de globals.css.
   Acento elegido en ambos modos. Oscuro conserva docs/389.
   Marketing no depende de la elección de la cuenta; los PDF siguen leyendo su color. */\n\n`
  return (
    head +
    block('html[data-display-mode="light"]:not(.dark)', WHITE_LIGHT_SURFACES) + "\n" +
    CURATED_THEMES.map((t) =>
      block(`html[data-display-mode="light"][data-theme="${t.slug}"]:not(.dark),\nhtml[data-display-mode="system"][data-theme="${t.slug}"]:not(.dark)`, lightAccentTokens(t)),
    ).join("\n") + "\n" +
    palettedThemes().map((t) => block(`html[data-theme="${t.slug}"].dark`, themePalette(t, "dark"))).join("\n")
  )
}
