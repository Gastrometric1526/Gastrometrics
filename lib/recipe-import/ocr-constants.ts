/**
 * Lo liviano del OCR (docs/374): idiomas, umbral de confianza, tipos y detección de idioma.
 * Las pantallas lo importan sin cargar tesseract.js; el motor (`./ocr`) se carga con
 * `await import` solo al leer una foto.
 */

export const OCR_AVAILABLE = true

/** Idioma del OCR (código de Tesseract) para cada idioma de la app. */
export const OCR_LANG: Record<string, string> = { es: "spa", en: "eng", pt: "por", fr: "fra", da: "dan", zh: "chi_sim" }

export interface OcrLine {
  text: string
  confidence: number // 0–100
  /** Coordinates in the selected OCR image variant (not the original camera pixels). */
  bounds?: { x0: number; y0: number; x1: number; y1: number }
}

export interface OcrResult {
  text: string
  lines: OcrLine[]
  confidence: number // promedio de la página, 0–100
}

/** Líneas que conviene revisar (confianza baja). */
export const LOW_CONFIDENCE = 70

export interface OcrOptions {
  /** Optional cancellation for a single file read. No shared worker. */
  signal?: AbortSignal
  /**
   * "receipt": tickets, hojas de conteo y cierres de caja, que se leen por filas. Desde
   * docs/374 se lee primero con PSM 6 (un bloque de texto parejo), que deja cada fila
   * completa «nombre … precio»; si salen pocas filas así, se relee con PSM 4 (una
   * columna, el modo de docs/151) y se queda con la lectura con más filas útiles.
   * Por defecto, el análisis de página de siempre, que en recetas separa bien las columnas.
   */
  layout?: "page" | "receipt"
  /**
   * Ajustes de la preparación y de las relecturas, todos activos por defecto; se pueden
   * apagar para medir antes/después con el mismo material (docs/154, docs/374):
   *  - pad: borde blanco de 10 px;
   *  - rescale: si las letras quedan fuera del tamaño en que Tesseract rinde mejor (línea
   *    de ~40 px), se reescala y se relee;
   *  - variants: si la lectura sale floja, se relee con umbral adaptativo (Sauvola);
   *  - flatten (P3): aplanar la luz desigual antes de leer;
   *  - deskew (P2): enderezar la foto torcida antes de leer;
   *  - receiptRows (P1): tickets con PSM 6 y relectura con PSM 4 si hace falta;
   *  - coverage (P3): releer también cuando quedó tinta sin leer, no solo con confianza baja.
   */
  tuning?: { pad?: boolean; rescale?: boolean; variants?: boolean; flatten?: boolean; deskew?: boolean; receiptRows?: boolean; coverage?: boolean }
}

// Palabras típicas de receta por idioma, para notar que la foto está en otro idioma
// del elegido (docs/148). Sin tildes y en minúsculas.
const LANG_WORDS: Record<string, string[]> = {
  spa: ["ingredientes", "preparacion", "procedimiento", "porciones", "cucharada", "cucharadas", "taza", "tazas", "cebolla", "ajo", "sal", "pimienta", "agregar", "cocinar", "minutos", "y", "con", "del"],
  por: ["ingredientes", "preparo", "porcoes", "colher", "colheres", "xicara", "xicaras", "cebola", "alho", "sal", "acrescente", "cozinhe", "minutos", "e", "com", "do", "da"],
  eng: ["ingredients", "method", "directions", "serves", "cup", "cups", "tbsp", "tsp", "onion", "garlic", "salt", "add", "cook", "minutes", "and", "the", "with"],
  fra: ["ingredients", "preparation", "personnes", "cuillere", "soupe", "tasse", "oignon", "ail", "sel", "ajouter", "cuire", "minutes", "et", "le", "la", "les", "avec"],
  dan: ["ingredienser", "fremgangsmade", "portioner", "spsk", "tsk", "dl", "log", "hvidlog", "salt", "tilsaet", "kog", "minutter", "og", "med", "i"],
}

/**
 * Idioma más probable del texto leído (código de Tesseract), o null si no hay señales
 * claras. El chino se reconoce por la proporción de caracteres chinos.
 */
export function detectRecipeLanguage(text: string): string | null {
  const cjk = (text.match(/[一-鿿]/g) ?? []).length
  const letters = (text.match(/\p{L}/gu) ?? []).length
  if (letters > 10 && cjk / letters > 0.3) return "chi_sim"
  const words = new Set(
    text
      .toLowerCase()
      .replace(/ø/g, "o")
      .replace(/æ/g, "ae")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z]+/)
      .filter(Boolean),
  )
  let best: string | null = null
  let bestScore = 0
  let second = 0
  for (const [lang, list] of Object.entries(LANG_WORDS)) {
    const score = list.filter((w) => words.has(w)).length
    if (score > bestScore) {
      second = bestScore
      bestScore = score
      best = lang
    } else if (score > second) second = score
  }
  return bestScore >= 3 && bestScore >= second + 2 ? best : null
}
