/**
 * Receta desde un enlace (docs/393): de la página web (HTML) a una receta. Sin navegador ni
 * librerías: lee, en este orden,
 *  1. JSON-LD de schema.org `Recipe` (también dentro de `@graph`, en listas y en `mainEntity`);
 *  2. microdata (`itemtype=".../Recipe"` con `itemprop`);
 *  3. el texto del contenido principal (`<article>`/`<main>`), solo si se entiende como receta.
 * El resultado se escribe como texto (`recipeToText`) y entra al MISMO camino que el texto
 * pegado (`parseRecipeText` + el emparejamiento de ingredientes del diálogo): aquí no se
 * interpreta ninguna línea de ingrediente.
 */

import { htmlToText } from "@/lib/file-text"
import { parseRecipeText } from "@/lib/recipe-import/parse-recipe"

export interface WebRecipe {
  name: string
  yield: string
  ingredients: string[]
  steps: string[]
  image: string
}

/** Lo que puede salir mal al importar desde un enlace; la pantalla muestra `recipe_url_error_<code>`. */
export type RecipeUrlErrorCode = "auth" | "rate_limited" | "invalid_url" | "blocked" | "unreachable" | "not_html" | "too_large" | "no_recipe"
export const RECIPE_URL_ERROR_CODES: RecipeUrlErrorCode[] = ["auth", "rate_limited", "invalid_url", "blocked", "unreachable", "not_html", "too_large", "no_recipe"]

export type WebRecipeResult = { source: "jsonld" | "microdata"; recipe: WebRecipe } | { source: "text"; text: string } | null

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", frac12: "½", frac14: "¼", frac34: "¾", deg: "°" }

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m
    }
    if (ENTITIES[e.toLowerCase()]) return ENTITIES[e.toLowerCase()]
    // Letras acentuadas: &oacute; &ntilde; &uuml; &ccedil; &agrave; &ecirc; &aring;…
    const accent = e.match(/^([a-z])(acute|grave|tilde|uml|circ|cedil|ring)$/i)
    if (!accent) return m
    const mark = { acute: "́", grave: "̀", tilde: "̃", uml: "̈", circ: "̂", cedil: "̧", ring: "̊" }[accent[2].toLowerCase()]
    return (accent[1] + mark).normalize("NFC")
  })
}

/** Texto limpio de un valor que puede traer etiquetas o entidades. */
function clean(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return ""
  return decode(String(value).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim()
}

// ─── 1. JSON-LD ───

function isRecipeType(type: unknown): boolean {
  const types = Array.isArray(type) ? type : [type]
  return types.some((t) => typeof t === "string" && /(^|[/:])Recipe$/i.test(t.trim()))
}

/** Busca el primer objeto Recipe en cualquier nivel (listas, @graph, mainEntity…). */
function findRecipe(node: unknown, depth = 0): Record<string, unknown> | null {
  if (!node || typeof node !== "object" || depth > 8) return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipe(item, depth + 1)
      if (found) return found
    }
    return null
  }
  const obj = node as Record<string, unknown>
  if (isRecipeType(obj["@type"])) return obj
  for (const value of Object.values(obj)) {
    if (value && typeof value === "object") {
      const found = findRecipe(value, depth + 1)
      if (found) return found
    }
  }
  return null
}

function firstText(value: unknown): string {
  if (Array.isArray(value)) {
    // recipeYield suele venir como ["4", "4 porciones"]: se prefiere el que dice más
    const texts = value.map(firstText).filter(Boolean)
    return texts.find((t) => /\D/.test(t)) ?? texts[0] ?? ""
  }
  if (value && typeof value === "object") return clean((value as Record<string, unknown>).name ?? (value as Record<string, unknown>).text ?? "")
  return clean(value)
}

function imageOf(value: unknown): string {
  if (Array.isArray(value)) return value.map(imageOf).find(Boolean) ?? ""
  if (value && typeof value === "object") return imageOf((value as Record<string, unknown>).url ?? (value as Record<string, unknown>).contentUrl)
  const url = typeof value === "string" ? value.trim() : ""
  return /^https?:\/\//i.test(url) ? url : ""
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(stringList)
  if (value && typeof value === "object") return stringList((value as Record<string, unknown>).text ?? (value as Record<string, unknown>).name)
  const text = clean(value)
  return text ? [text] : []
}

/** recipeInstructions: texto, lista de textos, HowToStep o HowToSection con sus pasos. */
function instructionList(value: unknown, depth = 0): string[] {
  if (depth > 5 || value == null) return []
  if (typeof value === "string") {
    // Un solo texto con varios pasos: se parte por líneas o etiquetas de párrafo
    return value
      .split(/<\/(?:p|li)>|<br\s*\/?>|\n+/i)
      .map(clean)
      .filter(Boolean)
  }
  if (Array.isArray(value)) return value.flatMap((v) => instructionList(v, depth + 1))
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>
    const list = obj.itemListElement ?? obj.steps
    if (list) return instructionList(list, depth + 1)
    return instructionList(obj.text ?? obj.name ?? obj.description, depth + 1)
  }
  return []
}

function fromJsonLd(html: string): WebRecipe | null {
  const blocks = html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)
  for (const block of blocks) {
    const raw = block[1]
      .trim()
      .replace(/^<!\[CDATA\[|\]\]>$/g, "")
      .replace(/^<!--|-->$/g, "")
      .trim()
    let data: unknown
    try {
      data = JSON.parse(raw)
    } catch {
      try {
        data = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " ")) // saltos de línea sin escapar dentro de textos
      } catch {
        continue
      }
    }
    const recipe = findRecipe(data)
    if (!recipe) continue
    const ingredients = stringList(recipe.recipeIngredient ?? recipe.ingredients)
    if (!ingredients.length) continue
    return {
      name: firstText(recipe.name ?? recipe.headline),
      yield: firstText(recipe.recipeYield ?? recipe.yield),
      ingredients,
      steps: instructionList(recipe.recipeInstructions),
      image: imageOf(recipe.image),
    }
  }
  return null
}

// ─── 2. Microdata ───

/** Valores de un itemprop: el atributo content/src de la etiqueta o su contenido. */
function itemprops(html: string, prop: string): string[] {
  const out: string[] = []
  const re = new RegExp(`<([a-z][a-z0-9]*)\\b([^>]*\\bitemprop\\s*=\\s*["'][^"']*\\b${prop}\\b[^"']*["'][^>]*)>`, "gi")
  for (const m of html.matchAll(re)) {
    const [, tag, attrs] = m
    const attr = attrs.match(/\b(?:content|src|href)\s*=\s*["']([^"']*)["']/i)
    if (attr && (/^(meta|link|img)$/i.test(tag) || /\bcontent\s*=/i.test(attrs))) {
      out.push(decode(attr[1]).trim())
      continue
    }
    const start = (m.index ?? 0) + m[0].length
    const close = html.slice(start).search(new RegExp(`</${tag}\\s*>`, "i"))
    const inner = close >= 0 ? html.slice(start, start + close) : ""
    out.push(inner)
  }
  return out
}

function fromMicrodata(html: string): WebRecipe | null {
  const at = html.search(/itemtype\s*=\s*["'][^"']*schema\.org\/Recipe["']/i)
  if (at < 0) return null
  const scope = html.slice(at)
  const ingredients = [...itemprops(scope, "recipeIngredient"), ...itemprops(scope, "ingredients")].map(clean).filter(Boolean)
  if (!ingredients.length) return null
  const steps = itemprops(scope, "recipeInstructions").flatMap((inner) => {
    const items = [...inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((li) => clean(li[1])).filter(Boolean)
    return items.length ? items : instructionList(inner)
  })
  return {
    name: clean(itemprops(scope, "name")[0] ?? ""),
    yield: clean(itemprops(scope, "recipeYield")[0] ?? ""),
    ingredients,
    steps,
    image: imageOf(itemprops(scope, "image")[0] ?? ""),
  }
}

// ─── 3. Texto del contenido principal ───

function mainText(html: string): string {
  const body = html.replace(/<(script|style|noscript|template|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, "")
  const main = body.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? body
  const title = clean(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "")
  const text = htmlToText(main)
  return title && !text.startsWith(title) ? `${title}\n${text}` : text
}

/** Lee la receta de una página. `null` si la página no tiene una receta reconocible. */
export function extractRecipeFromHtml(html: string): WebRecipeResult {
  const jsonld = fromJsonLd(html)
  if (jsonld) return { source: "jsonld", recipe: jsonld }
  const micro = fromMicrodata(html)
  if (micro) return { source: "microdata", recipe: micro }
  const text = mainText(html)
  // Solo se acepta si el lector de texto encuentra una receta (ingredientes con cantidad)
  const parsed = parseRecipeText(text)
  const withQuantity = parsed.ingredients.filter((i) => i.quantity > 0)
  return withQuantity.length >= 2 ? { source: "text", text: text.slice(0, 20000) } : null
}

// ─── Texto para el importador ───

/** Encabezados que `parseRecipeText` reconoce, en el idioma de la persona. */
const LABELS: Record<string, { ingredients: string; steps: string; yield: string }> = {
  es: { ingredients: "Ingredientes", steps: "Preparación", yield: "Rinde" },
  en: { ingredients: "Ingredients", steps: "Instructions", yield: "Yield" },
  da: { ingredients: "Ingredienser", steps: "Fremgangsmåde", yield: "Portioner" },
  fr: { ingredients: "Ingrédients", steps: "Préparation", yield: "Portions" },
  pt: { ingredients: "Ingredientes", steps: "Modo de preparo", yield: "Rendimento" },
  zh: { ingredients: "配料", steps: "做法", yield: "份数" },
}

export function recipeToText(recipe: WebRecipe, language = "es"): string {
  const l = LABELS[language] ?? LABELS.es
  const colon = language === "zh" ? "：" : ":"
  const lines: string[] = []
  if (recipe.name) lines.push(recipe.name)
  // Solo un rendimiento con número: «Rinde: 4 porciones»
  if (/\d/.test(recipe.yield)) lines.push(`${l.yield}${colon} ${recipe.yield}`)
  lines.push("", `${l.ingredients}${colon}`, ...recipe.ingredients)
  if (recipe.steps.length) lines.push("", `${l.steps}${colon}`, ...recipe.steps.map((s, i) => `${i + 1}. ${s}`))
  return lines.join("\n")
}

/** Texto final para el importador, sea cual sea la forma en que vino la receta. */
export function webRecipeText(result: Exclude<WebRecipeResult, null>, language = "es"): string {
  return result.source === "text" ? result.text : recipeToText(result.recipe, language)
}
