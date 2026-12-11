/**
 * Lectura tolerante de listas de ingredientes para la importación masiva (docs/148).
 * Pedido del dueño: que migrar sus cosas sea lo más rápido y cómodo posible. Antes
 * una fila con "$1,50", "₡1.500" o "1.250,75" se descartaba (Number() da NaN), un
 * encabezado vacío o la columna "u" emparejaban con cualquier cosa, y una lista
 * pegada sin encabezados no se reconocía. Todo esto es puro (cubierto por pruebas).
 */

import { matchUnitLabel } from "@/lib/ingredient-labels"
import { units, type Unit } from "@/types/ingredient"
import { UNIT_BASE } from "@/lib/recipe-import/match-ingredients"

/** Alias de encabezado por campo, en los 6 idiomas de la app. */
export const INGREDIENT_COLUMN_ALIASES = {
  name: ["nombre", "ingrediente", "insumo", "producto", "articulo", "descripcion", "name", "ingredient", "item", "product", "description", "navn", "ingrediens", "produkt", "vare", "nom", "produit", "ingredient", "article", "nome", "produto", "insumo", "名称", "产品", "食材", "原料", "品名"],
  unit: ["unidad", "medida", "um", "unit", "uom", "measure", "enhed", "unite", "mesure", "unidade", "单位"],
  price: ["precio", "costo", "valor", "importe", "price", "cost", "value", "pris", "kostpris", "prix", "cout", "preco", "custo", "价格", "价钱", "单价", "成本"],
  conversion: ["conversion", "factor", "factor de conversion", "equivalencia", "rendimiento por unidad", "conversion factor", "omregning", "fator de conversao", "换算"],
  recipeUnit: ["unidad receta", "unidad de receta", "unidad de uso", "unidad costo", "recipe unit", "unit of use", "opskriftsenhed", "unite recette", "unidade receita", "配方单位"],
  content: ["contenido", "cantidad", "peso", "volumen", "neto", "presentacion", "content", "quantity", "qty", "weight", "volume", "net", "size", "indhold", "maengde", "vaegt", "contenu", "quantite", "poids", "conteudo", "quantidade", "净含量", "数量", "重量", "规格"],
  category: ["categoria", "rubro", "clasificacion", "familia", "category", "classification", "group", "kategori", "gruppe", "categorie", "famille", "classificacao", "类别", "分类"],
  supplier: ["proveedor", "supplier", "vendor", "leverandor", "fournisseur", "fornecedor", "供应商"],
} as const

export type IngredientField = keyof typeof INGREDIENT_COLUMN_ALIASES

export interface ImportedIngredientRow {
  name: string
  unit: string // unidad canónica de types/ingredient.ts
  price: number // NaN si no se pudo leer
  content: number // contenido neto en esa unidad (1 por defecto)
  category: string
  supplier: string
}

const norm = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ø/gi, "o")
    .replace(/æ/gi, "ae")
    .toLowerCase()
    .trim()

/**
 * Número escrito como lo escribe la gente: "1,50", "1.250,75", "1,250.75", "$ 12",
 * "₡1.500", "12 kr", "1 500". Devuelve NaN si no hay número.
 */
/**
 * Monedas de valor unitario pequeño, donde los precios se escriben sin decimales y con
 * punto de miles ("1.500" = mil quinientos): con ellas un "x.xxx" sin otro separador se
 * lee como miles. Con las demás (USD, EUR, HNL…) "1.500" sigue siendo 1.5.
 */
export const DOT_THOUSANDS_CURRENCIES = new Set(["CRC", "COP", "CLP", "PYG", "ARS"])

export function parseLocaleNumber(value: unknown, currency?: string): number {
  if (typeof value === "number") return value
  let s = String(value ?? "").replace(/[\s  ']/g, "")
  s = s.replace(/[^\d.,-]/g, "")
  if (!/\d/.test(s)) return NaN
  const lastComma = s.lastIndexOf(",")
  const lastDot = s.lastIndexOf(".")
  if (lastComma >= 0 && lastDot >= 0) {
    // El último separador es el decimal; el otro, de miles.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")
  } else if (lastComma >= 0) {
    // Solo comas: "1,50" decimal; "1,500" o "1,500,000" miles.
    s = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".")
  } else if (lastDot >= 0 && /^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, "") // "1.500.000"
  } else if (lastDot >= 0 && /^-?[1-9]\d{0,2}\.\d{3}$/.test(s) && (/[₡₲₩]|CRC|COP|CLP|PYG|ARS/i.test(String(value)) || DOT_THOUSANDS_CURRENCIES.has(currency ?? ""))) {
    s = s.replace(".", "") // "₡1.500": monedas sin decimales
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : NaN
}

/** Encabezado que corresponde a un campo: primero igualdad exacta, luego contiene (≥ 3 letras). */
export function findColumn(headers: string[], field: IngredientField, taken: Set<string> = new Set()): string | null {
  const aliases = INGREDIENT_COLUMN_ALIASES[field].map(norm)
  const candidates = headers.filter((h) => norm(h) && !taken.has(h))
  const exact = candidates.find((h) => aliases.includes(norm(h)))
  if (exact) return exact
  for (const alias of aliases) {
    if (alias.length < 3 && !/[一-鿿]/.test(alias)) continue
    const found = candidates.find((h) => norm(h).includes(alias))
    if (found) return found
  }
  return null
}

/** "5 kg", "saco 25 kg", "kg" → unidad canónica y contenido. */
export function readUnitCell(raw: unknown): { unit: string | null; content: number | null } {
  const text = String(raw ?? "").trim()
  if (!text) return { unit: null, content: null }
  const direct = units.includes(text.toLowerCase() as (typeof units)[number]) ? text.toLowerCase() : matchUnitLabel(text)
  if (direct) return { unit: direct, content: null }
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*([^\d\s][^\d]*)$/)
  if (m) {
    const unit = matchUnitLabel(m[2].trim())
    if (unit) return { unit, content: parseLocaleNumber(m[1]) }
  }
  return { unit: null, content: null }
}

/**
 * Lista pegada (de Excel/Google Sheets, un correo o WhatsApp) → filas. Separador: tabulador
 * (copiar celdas), punto y coma, o coma seguida de espacio — así "Tomate, 2 kg, 3,50"
 * no parte el precio decimal en dos.
 */
export function splitPastedList(text: string): string[][] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, "").trim()).filter(Boolean)
  const all = lines.join("\n")
  const sep = all.includes("\t") ? /\t/ : all.includes(";") ? /;/ : /,\s+|\s+[-–|]\s+|\s{2,}/.test(all) ? /,\s+|\s+[-–|]\s+|\s{2,}/ : /,/
  // Sin separadores sobrantes al final de la celda ("Cilantro, 1 unidad, " → "1 unidad").
  return lines.map((l) => l.split(sep).map((c) => c.trim().replace(/[,;]+$/, "").trim()))
}

function looksLikeHeaderRow(cells: string[]): boolean {
  // Un título de una sola celda («Lista de precios — diciembre») no es encabezado (docs/394).
  if (cells.filter((c) => c.trim()).length < 2) return false
  const taken = new Set<string>()
  const name = findColumn(cells, "name", taken)
  const price = findColumn(cells, "price", taken)
  return Boolean(name || price)
}

/**
 * Filas crudas (primera fila = encabezados o datos) → ingredientes. Si la primera fila
 * no parece de encabezados (lista pegada sin títulos), se deduce: la primera columna
 * con texto es el nombre, la primera con números el precio, la que tenga unidades la
 * unidad, y una segunda numérica el contenido.
 */
/** Fila de encabezados entre las primeras 15 (en muchos libros reales no es la primera). */
function findHeaderRow(rows: string[][]): number {
  let best = -1
  let bestScore = 0
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const taken = new Set<string>()
    let score = 0
    for (const field of ["name", "price", "unit", "content", "category", "supplier"] as IngredientField[]) {
      const h = findColumn(rows[r], field, taken)
      if (h) {
        taken.add(h)
        score++
      }
    }
    if (score > bestScore) {
      bestScore = score
      best = r
    }
  }
  return bestScore >= 2 ? best : -1
}

/** Columna con más textos distintos (el nombre, cuando el encabezado no dice "nombre"). */
function guessNameColumn(headers: string[], data: string[][], used: Set<number>): number {
  let best = -1
  let bestCount = 0
  headers.forEach((_, i) => {
    if (used.has(i)) return
    const values = new Set(data.slice(0, 200).map((r) => r[i] ?? "").filter((v) => /\p{L}{3}/u.test(v) && !/^\d/.test(v)))
    if (values.size > bestCount) {
      bestCount = values.size
      best = i
    }
  })
  return bestCount >= 2 ? best : -1
}

export function mapIngredientRows(matrix: unknown[][], options: { currency?: string } = {}): ImportedIngredientRow[] {
  const rows = matrix.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some(Boolean))
  if (!rows.length) return []
  let headers: string[]
  let data: string[][]
  const headerRow = looksLikeHeaderRow(rows[0]) ? 0 : findHeaderRow(rows)
  if (headerRow >= 0) {
    headers = rows[headerRow]
    data = rows.slice(headerRow + 1)
  } else {
    headers = guessHeaders(rows)
    data = rows
  }
  const taken = new Set<string>()
  const col = {} as Record<IngredientField, number>
  for (const field of ["name", "price", "unit", "conversion", "recipeUnit", "content", "category", "supplier"] as IngredientField[]) {
    const h = findColumn(headers, field, taken)
    if (h) taken.add(h)
    col[field] = h ? headers.indexOf(h) : -1
  }
  if (col.name < 0) {
    col.name = guessNameColumn(headers, data, new Set(Object.values(col).filter((i) => i >= 0)))
  }
  const at = (row: string[], field: IngredientField) => (col[field] >= 0 ? row[col[field]] ?? "" : "")

  const out: ImportedIngredientRow[] = []
  for (const row of data) {
    const name = at(row, "name")
    const priceRaw = at(row, "price")
    if (!name && !priceRaw) continue
    // Libro de costeo (docs/152): "Unidad compra: LITRO · Precio: 586.56 · Conversión: 1000 ·
    // Unidad receta: ml" → 1000 ml a 586.56 (precio por ml correcto para las recetas).
    const conversion = parseLocaleNumber(at(row, "conversion"))
    const recipeUnit = readUnitCell(at(row, "recipeUnit")).unit
    if (recipeUnit && conversion > 0) {
      out.push({
        name,
        unit: recipeUnit,
        price: parseLocaleNumber(priceRaw, options.currency),
        content: conversion,
        category: at(row, "category"),
        supplier: at(row, "supplier"),
      })
      continue
    }
    // Columna «Conversión» con la UNIDAD de receta, no un número (docs/394, libro real de
    // escuela): «LITRO · Precio 586.56 · Contenido neto 1000 · Conversión ml» = 1000 ml a
    // 586.56. Antes entraba como 1000 LITROS: el precio por litro quedaba 1000 veces bajo.
    const conversionUnit = !(conversion > 0) ? readUnitCell(at(row, "conversion")).unit : null
    const usageUnit = recipeUnit ?? conversionUnit
    const usageContent = parseLocaleNumber(at(row, "content"))
    if (usageUnit && usageContent > 0) {
      const purchase = readUnitCell(at(row, "unit")).unit
      const from = purchase ? UNIT_BASE[purchase as Unit] : null
      const to = UNIT_BASE[usageUnit as Unit]
      const factor = from && to && from.dimension === to.dimension ? from.factor / to.factor : 1
      out.push({
        name,
        unit: usageUnit,
        price: parseLocaleNumber(priceRaw, options.currency),
        // «LITRO · 1 · ml»: un contenido chico en la unidad grande es 1 litro, no 1 ml.
        content: factor > 1 && usageContent <= 10 ? usageContent * factor : usageContent,
        category: at(row, "category"),
        supplier: at(row, "supplier"),
      })
      continue
    }
    const unitCell = readUnitCell(at(row, "unit"))
    const contentRaw = at(row, "content")
    // "Contenido" puede traer la unidad pegada ("5 kg") si no hay columna de unidad.
    const contentCell = readUnitCell(contentRaw)
    const contentNum = contentRaw ? parseLocaleNumber(contentRaw) : NaN
    out.push({
      name,
      unit: unitCell.unit ?? contentCell.unit ?? recipeUnit ?? "gramos",
      price: parseLocaleNumber(priceRaw, options.currency),
      content: Number.isFinite(contentNum) && contentNum > 0 ? contentNum : unitCell.content ?? 1,
      category: at(row, "category"),
      supplier: at(row, "supplier"),
    })
  }
  return out
}

/**
 * Hoja de un libro que mejor parece una lista de ingredientes (docs/152): por el nombre
 * de la hoja ("Ingredientes", "Insumos", "Inventario"…) y por cuántas columnas reconoce.
 */
export function pickIngredientSheet(sheets: { name: string; rows: unknown[][] }[]): number {
  let best = 0
  let bestScore = -1
  sheets.forEach((sheet, i) => {
    const rows = sheet.rows.map((r) => r.map((c) => String(c ?? "").trim()))
    const headerRow = findHeaderRow(rows)
    let score = headerRow >= 0 ? 2 : 0
    if (/ingred|insumo|producto|inventar|base de datos|materia|ingredient|item|product|stock|vare|produit|estoque|原料|库存/i.test(sheet.name)) score += 3
    if (/ficha|receta|recipe|opskrift|recette|receita|配方/i.test(sheet.name)) score -= 2
    score += Math.min(rows.length, 500) / 500
    if (score > bestScore) {
      bestScore = score
      best = i
    }
  })
  return best
}

function guessHeaders(rows: string[][]): string[] {
  const width = Math.max(...rows.map((r) => r.length))
  const sample = rows.slice(0, 20)
  // Número o precio: sin letras salvo un símbolo/código de moneda ("$12", "₡1.500", "12 kr").
  const isNum = (c: string) =>
    /\d/.test(c) && !/\p{L}/u.test(c.replace(/\b(?:kr|dkk|usd|eur|crc|cop|mxn|brl|rmb|cny|lps?|q)\b|r\$|元/gi, ""))
  const isUnit = (c: string) => readUnitCell(c).unit !== null && !isNum(c)
  const share = (i: number, test: (c: string) => boolean) => sample.filter((r) => r[i] && test(r[i])).length / sample.length
  const headers = Array.from({ length: width }, () => "")
  const free = new Set(Array.from({ length: width }, (_, i) => i))
  const pick = (label: string, test: (c: string) => boolean) => {
    for (const i of free) {
      if (share(i, test) >= 0.5) {
        headers[i] = label
        free.delete(i)
        return
      }
    }
  }
  pick("unidad", isUnit)
  pick("precio", isNum)
  pick("contenido", isNum)
  pick("nombre", (c) => !isNum(c) && !isUnit(c))
  return headers
}

/**
 * Contenido neto sospechosamente chico para un producto que se compra por peso o volumen
 * (docs/156): "Salsa sweet chili, L 825, 1 g" deja el gramo a L 825 y dispara el costo de
 * cualquier receta que la use. Casi nunca se compra un paquete de menos de 5 g o 5 ml;
 * suele ser un "1" leído donde iba "1000" o la unidad equivocada. Solo es un aviso.
 */
export function hasSuspiciousContent(row: Pick<ImportedIngredientRow, "unit" | "content" | "price">): boolean {
  return (row.unit === "gramos" || row.unit === "mililitros") && row.price > 0 && row.content > 0 && row.content < 5
}

/**
 * ¿La hoja es una lista de ingredientes con precio? (docs/394: un libro puede traer la
 * receta y la base de ingredientes). Devuelve los campos reconocidos y cuántas filas con
 * nombre tiene, o null si no tiene encabezados de lista.
 */
export function ingredientListInfo(matrix: unknown[][]): { fields: IngredientField[]; rows: number } | null {
  const rows = matrix.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some(Boolean))
  const headerRow = findHeaderRow(rows)
  if (headerRow < 0) return null
  const taken = new Set<string>()
  const fields: IngredientField[] = []
  for (const field of ["name", "price", "unit", "conversion", "recipeUnit", "content", "category", "supplier"] as IngredientField[]) {
    const h = findColumn(rows[headerRow], field, taken)
    if (h) {
      taken.add(h)
      fields.push(field)
    }
  }
  const named = mapIngredientRows(rows.slice(headerRow)).filter((r) => r.name && /\p{L}{2}/u.test(r.name)).length
  return { fields, rows: named }
}
