/**
 * Varias recetas en un mismo documento (pedido del dueño, docs/415): un PDF, un .docx
 * pegado, un .txt o una foto con varias recetas se parte en una receta por bloque, para
 * elegir cuáles traer y guardarlas juntas.
 *
 * Es puro: cada bloque sale como texto y se lee con el mismo `parseRecipeText` de siempre
 * (nunca un segundo lector de ingredientes).
 *
 * Cómo se reconoce dónde empieza una receta: cada receta tiene su encabezado de
 * ingredientes («Ingredientes», «Ingredients», «配料»…) y, justo antes, su nombre (y quizá
 * el rendimiento). Un segundo encabezado de ingredientes es otra receta solo si tiene
 * nombre propio delante y además: es un encabezado solo («Ingredientes», no «Ingredientes
 * del relleno»), o el nombre viene con «Receta:», o la receta anterior ya tuvo su
 * preparación. Así las sub-secciones de una misma receta no la parten.
 */

import { headerOf, looksLikeIngredient, parseRecipeText, parseYield, TITLE_PREFIX } from "./parse-recipe"

const PLAIN_INGREDIENT_HEADER = /^(ingredientes?|ingredients?|ingr[eé]dients?|ingredienser|配料|原料|食材|用料)$/i

const clean = (line: string) => line.trim().replace(/^[#*_\s]+|[#*_\s]+$/g, "")

/** Qué encabezado es la línea, con la misma regla que el lector. */
function lineHeader(line: string): "ingredients" | "steps" | "notes" | null {
  const l = clean(line)
  if (!l) return null
  return headerOf(l.split(/[:：]/)[0] + (/[:：]/.test(l) ? ":" : ""))
}

function isPlainIngredientHeader(line: string): boolean {
  const head = clean(line.split(/[:：]/)[0])
  return PLAIN_INGREDIENT_HEADER.test(head) || head.length > 40
}

function isTitleLike(line: string): boolean {
  const l = clean(line)
  if (TITLE_PREFIX.test(l)) return true
  if (l.length < 2 || l.length > 70 || !/\p{L}{3}/u.test(l)) return false
  if (lineHeader(l) || looksLikeIngredient(l)) return false
  if (/^\d+\s*[.)-]/.test(l) || /[.;,:：]$/.test(l)) return false
  return l.split(/\s+/).length <= 8
}

/** Índice de la línea donde empieza la receta del encabezado `h` (su nombre), o -1. */
function titleStart(lines: string[], h: number, floor: number): number {
  for (let j = h - 1; j > floor; j--) {
    const l = lines[j].trim()
    if (!l || parseYield(l)) continue
    return isTitleLike(l) ? j : -1
  }
  return -1
}

interface Split {
  /** Lo que había antes de la primera receta (portada, o pasos que siguen de la página anterior). */
  prefix: string
  recipes: string[]
}

function split(text: string): Split {
  const lines = text.replace(/\r/g, "").split("\n")
  const starts: number[] = []
  let prevHeader = -1 // último encabezado de ingredientes
  let stepsSince = false // hubo preparación desde ese encabezado
  for (let i = 0; i < lines.length; i++) {
    const head = lineHeader(lines[i])
    if (head === "steps" || head === "notes") stepsSince = true
    if (head !== "ingredients") continue
    const floor = Math.max(prevHeader, starts.length ? starts[starts.length - 1] : -1)
    const start = titleStart(lines, i, floor)
    if (!starts.length) {
      starts.push(start >= 0 ? start : i)
    } else if (start >= 0 && (isPlainIngredientHeader(lines[i]) || TITLE_PREFIX.test(clean(lines[start])) || stepsSince)) {
      starts.push(start)
    }
    prevHeader = i
    stepsSince = false
  }
  if (!starts.length) return { prefix: text, recipes: [] }
  const block = (a: number, b: number) => lines.slice(a, b).join("\n").trim()
  return {
    prefix: block(0, starts[0]),
    recipes: starts.map((s, k) => block(s, starts[k + 1] ?? lines.length)).filter(Boolean),
  }
}

/** Bloques del texto: lo de antes de la primera receta (si hay) y una receta por bloque. */
export function splitRecipeText(text: string): string[] {
  const { prefix, recipes } = split(text)
  return [prefix, ...recipes].filter((s) => s.trim())
}

/** ¿El bloque es una receta? Con encabezado, 1 ingrediente con cantidad; sin él, 2 con unidad (como pdf.ts). */
function isRecipe(block: string): boolean {
  const parsed = parseRecipeText(block)
  const hasHeader = block.split("\n").some((l) => lineHeader(l) === "ingredients")
  if (hasHeader && parsed.ingredients.some((i) => i.quantity > 0)) return true
  return parsed.ingredients.filter((i) => i.quantity > 0 && i.dimension && i.unitLabel).length >= 2
}

/**
 * Recetas de un documento, en orden. `chunks` son las partes ya separadas (las páginas de
 * un PDF, o el texto entero). Lo que no es receta antes de la primera se descarta (portada,
 * índice); lo que abre una página sin ser receta sigue la receta de la página anterior.
 */
export function collectRecipes(chunks: string[]): string[] {
  const out: string[] = []
  for (const chunk of chunks) {
    if (!chunk?.trim()) continue
    const { prefix, recipes } = split(chunk)
    if (prefix) {
      if (isRecipe(prefix)) out.push(prefix)
      else if (out.length) out[out.length - 1] = `${out[out.length - 1]}\n${prefix}`
    }
    for (const r of recipes) {
      if (isRecipe(r)) out.push(r)
      else if (out.length) out[out.length - 1] = `${out[out.length - 1]}\n${r}`
    }
  }
  return out
}
