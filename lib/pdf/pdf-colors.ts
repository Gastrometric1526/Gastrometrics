/**
 * Colores de un PDF (docs/433, pedido del dueño): todo PDF sale con el color elegido —el propio
 * del negocio o, si no tiene, el de la persona (el del Dashboard principal)—, también las
 * gráficas y los fondos. Los generadores no escriben colores de marca a mano: usan esto.
 *
 * `ink` es el mismo color, más hondo si hace falta para leerse sobre blanco (Rosa Pastel);
 * `fill` es el color tal cual, para franjas, con `onFill` como color de su texto.
 */

import { getBusinessThemeRgb, getBusinessThemeTintRgb } from "@/lib/theme-colors"

export type Rgb = [number, number, number]

export interface PdfColors {
  ink: Rgb
  fill: Rgb
  onFill: Rgb
  tint: Rgb
  /** 7 tonos del color para gráficas y, al final, el gris de «Otros». */
  series: Rgb[]
}

/** Mezcla `rgb` con blanco (amount > 0) o con negro (amount < 0). */
export const shade = (rgb: Rgb, amount: number): Rgb =>
  rgb.map((c) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount))) as Rgb

function luminance([r, g, b]: Rgb): number {
  const f = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const WHITE: Rgb = [255, 255, 255]
const DARK: Rgb = [28, 28, 28]
/** Títulos y líneas sobre papel blanco: 3:1. */
const MIN_INK_CONTRAST = 3

export function pdfColorsFrom(fill: Rgb, tint: Rgb): PdfColors {
  let ink = fill
  for (let d = 0.05; contrast(ink, WHITE) < MIN_INK_CONTRAST && d < 1; d += 0.05) ink = shade(fill, -d)
  return {
    ink,
    fill,
    onFill: contrast(WHITE, fill) >= MIN_INK_CONTRAST ? WHITE : DARK,
    tint,
    // Alternan hondo y claro para que dos porciones vecinas no se confundan.
    series: [...[0, 0.5, -0.4, 0.28, 0.72, -0.2, 0.6].map((a) => shade(ink, a)), [190, 190, 190]],
  }
}

export function pdfColors(businessId?: string | null): PdfColors {
  return pdfColorsFrom(getBusinessThemeRgb(businessId), getBusinessThemeTintRgb(businessId))
}
