/**
 * Recetas en Excel (docs/149, docs/152, docs/394) → texto que entiende parseRecipeText. Puro.
 *
 * Dos casos:
 *  1. Ficha técnica / hoja de costeo con tabla: se busca la fila de encabezados con una
 *     columna de nombre del ingrediente y otra de cantidad. Formatos reconocidos (cada uno
 *     con su prueba en spreadsheet.test.ts, docs/394):
 *     - ficha de escuela («# | Categoría | Ingredientes | Cantidad | Medida | Costo |
 *       Costo / Medida | Extensión») con tablas de ganancia y listas a la derecha;
 *     - hoja de costeo de cocina («Ingredient | Qty | Unit | Unit cost | Total cost»), con
 *       AP/EP («AP Qty | EP Qty | APC/Unit | Yield % | EPC/Unit»): se usa la cantidad neta;
 *     - por paquete («Package size | Unit | Price per package | Recipe qty | Recipe unit»):
 *       el costo sale del precio del paquete;
 *     - cantidad con la unidad en el encabezado («Cantidad (g)», «Weight (kg)», «Grams»),
 *       o en columnas Peso / Volumen / Unidades;
 *     - costo por kilo o libra («Precio por kg») con la cantidad en gramos u onzas;
 *     - una sola columna «Costo» que es el total de la línea (lo dice la fila de Total);
 *     - sub-secciones dentro de la tabla («PARA LA SALSA», «Relleno:»);
 *     - pasos en una columna de la tabla («Método») o debajo, con o sin número.
 *     Una columna solo cuenta si tiene datos en la mayoría de las filas de ingredientes:
 *     así las tablas de al lado (ganancias, listas de opciones) no se confunden.
 *     Antes y después de la tabla se leen «Nombre» y «Rendimiento»/«Porciones», en la
 *     celda de al lado o en la misma («Rinde: 12»).
 *  2. Sin tabla reconocible: filas de una celda = líneas (título, "Ingredientes", pasos) y
 *     de varias celdas = "Harina | 500 | g", descartando filas de títulos de columna.
 *
 * Una receta por importación (docs/245): si la hoja trae otra tabla debajo, se lee la primera.
 */
import { unitFromLabel } from "./parse-recipe"

const HEADER_WORDS = new Set(
  [
    "ingrediente", "ingredientes", "insumo", "producto", "cantidad", "cant", "unidad", "medida", "precio", "costo", "nota", "notas", "observaciones",
    "ingredient", "ingredients", "item", "quantity", "qty", "amount", "unit", "units", "price", "cost", "note", "notes",
    "ingrediens", "ingredienser", "maengde", "enhed", "pris", "bemaerkning",
    "quantite", "unite", "prix", "cout", "remarque",
    "quantidade", "unidade", "preco", "custo", "observacao",
    "原料", "配料", "食材", "名称", "数量", "用量", "单位", "价格", "备注",
  ].map((w) => w.normalize("NFD").replace(/[̀-ͯ]/g, "")),
)

/** Minúsculas, sin tildes, æ/ø del danés, "$" = costo ("EP$/Unit" → "ep cost unit"). */
const norm = (c: string) =>
  c
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\$/g, " cost ")
    .replace(/[:.()/#%\-_,*[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()

function isColumnHeaderRow(cells: string[]): boolean {
  return cells.length >= 2 && cells.every((c) => HEADER_WORDS.has(norm(c)))
}

const set = (words: string) => new Set(words.split("|").map((w) => norm(w)))

// Encabezados de la tabla, en los 6 idiomas (comparación exacta tras `norm`).
const COL_NAME = set(
  "nombre|nombre del ingrediente|ingrediente|ingredientes|insumo|insumos|producto|productos|descripcion|descripcion del producto|articulo|materia prima|" +
    "name|ingredient|ingredients|ingredient name|item|items|item name|item description|description|product|" +
    "navn|ingrediens|ingredienser|vare|varenavn|nom|produit|nom de l ingredient|nome|produto|nome do ingrediente|原料|名称|食材|品名|配料|材料",
)
const COL_QTY_NET = set(
  "cantidad neta|cant neta|peso neto|peso limpio|cantidad limpia|cantidad utilizada|cantidad usada|cantidad receta|cantidad en receta|cantidad de receta|cantidad requerida|" +
    "ep|ep qty|ep quantity|ep weight|ep amount|edible portion|edible portion quantity|net qty|net quantity|net weight|net amount|recipe qty|recipe quantity|recipe amount|qty used|quantity used|amount used|" +
    "quantite nette|poids net|quantidade liquida|peso liquido|netto|nettovaegt|净重|净料",
)
const COL_QTY = set(
  "cantidad|cant|cantidades|peso|volumen|gramaje|quantity|qty|quantities|amount|amounts|weight|wt|volume|count|" +
    "maengde|vaegt|quantite|poids|quantidade|数量|用量|重量",
)
const COL_QTY_GROSS = set(
  "cantidad bruta|cant bruta|peso bruto|ap|ap qty|ap quantity|ap weight|ap amount|as purchased|as purchased quantity|gross qty|gross quantity|gross weight|" +
    "quantite brute|poids brut|quantidade bruta|brutto|毛重|毛料",
)
const COL_UNIT = set(
  "medida|unidad|unidades|unidad de medida|unidad medida|um|u m|u|unit|units|uom|unit of measure|measure|measurement|enhed|unite|unite de mesure|mesure|unidade|unidade de medida|medida caseira|单位",
)
const COL_RECIPE_UNIT = set("recipe unit|unidad receta|unidad de receta|unidad de uso|unidad en receta|ep unit|unite recette|unidade receita|opskriftsenhed|配方单位")
const COL_PACK_UNIT = set(
  "package unit|pack unit|weight unit|purchase unit|case unit|ap unit|unidad de compra|unidad compra|unidad de presentacion|unidad presentacion|unite d achat|unidade de compra|indkobsenhed|采购单位",
)
const COL_PACK_SIZE = set(
  "package size|package weight|pack size|pack weight|case size|purchase size|purchase quantity|purchase qty|size|" +
    "tamano|tamano del paquete|tamano paquete|presentacion|contenido|contenido neto|taille|conditionnement|tamanho|embalagem|pakningsstorrelse|规格|净含量",
)
const COL_PACK_PRICE = set(
  "price per package|package price|pack price|case price|price per case|purchase price|purchase cost|cost per package|ap price|ap cost|as purchased cost|as purchased price|" +
    "precio de compra|precio compra|costo de compra|precio paquete|precio del paquete|precio por paquete|precio presentacion|" +
    "prix d achat|preco de compra|indkobspris|进价|采购价",
)
const COL_UNIT_COST = set(
  "costo medida|costo unitario|costo por unidad|costo unidad|costo x unidad|costo por medida|costo u|precio unitario|precio por unidad|precio unidad|" +
    "unit cost|cost per unit|cost unit|unit price|price per unit|price unit|ap cost unit|ap unit cost|apc unit|apc per unit|ap cost per unit|apc|" +
    "kostpris|enhedspris|pris pr enhed|cout unitaire|prix unitaire|custo unitario|preco unitario|单价|单位成本",
)
const COL_EP_COST = set("ep cost unit|epc unit|ep unit cost|epc per unit|ep cost per unit|epc|edible portion cost|costo neto unitario")
const COL_TOTAL = set(
  "extension|ext|ext cost|extended cost|costo total|coste total|precio total|costo receta|costo en receta|costo de la cantidad|total cost|total|line cost|line total|item cost|ingredient cost|cost used in recipe|recipe cost|cost in recipe|" +
    "importe|subtotal|monto|valor total|cout total|prix total|custo total|preco total|total pris|samlet pris|pris i alt|总价|金额|小计|合计",
)
const COL_COST = set("costo|coste|cost|precio|price|pris|cout|prix|custo|preco|成本|价格")
const COL_METHOD = set(
  "preparacion|procedimiento|metodo|method|methods|instructions|instrucciones|procedure|directions|elaboracion|modo de preparo|modo de preparacion|preparation|preparo|fremgangsmade|tilberedning|etapes|做法|步骤|制作方法",
)

/** "Precio por kg", "Cost per lb", "$/kg" → costo por esa unidad. */
const COST_PER = /^(?:costo|coste|precio|cost|price|prix|cout|custo|preco|pris)\s*(?:por|per|x|pr|par|a|el|la)?\s*(?:la |el |un |une |um )?(.+)$/

const LABEL_NAME = set(
  "nombre|nombre de la receta|nombre del plato|nombre del platillo|platillo|receta|plato|name|recipe|recipe name|recipe title|dish|dish name|menu item|" +
    "navn|opskrift|nom|recette|nom de la recette|nome|receita|nome da preparacao|nome da receita|菜名|名称",
)
const LABEL_YIELD = set(
  "rendimiento|porciones|raciones|pax|rinde|numero de porciones|no de porciones|n de porciones|cantidad de porciones|porciones por receta|porciones totales|" +
    "yield|servings|portions|number of portions|no of portions|portions per batch|batch yield|recipe yield|yield portions|servings per recipe|total portions|serves|makes|" +
    "udbytte|portioner|antal portioner|rendement|nombre de portions|portions par recette|rendimento|porcoes|numero de porcoes|份数|人份|份量",
)
const END_OF_TABLE = /^(total|subtotal|sub total|gran total|grand total|costo total|total cost|costo de produccion|comentario|comentarios|preparacion|procedimiento|elaboracion|metodo|method|instructions|directions|notas|notes|fremgangsmade|preparation|modo de preparo|做法|步骤)/
const STEP_HEADER = /^(comentarios?|preparacion|procedimiento|elaboracion|metodo|method|instructions|instrucciones|directions|procedure|preparation|modo de preparo|modo de preparacion|pasos|steps|fremgangsmade|tilberedning|etapes|做法|步骤|制作)/
const NOTES_HEADER = /^(notas|notes|observaciones|tips|consejos|remarques|observacoes|bemaerkninger|noter|备注|小贴士)/
const MASS_OR_VOLUME = /\b(kg|g|gr|grs|gramos|grams|l|lt|litros|liters|ml|lb|lbs|oz|libras|onzas)\b/
const COUNT_WORDS = /(unidades|units|pieces|piezas|galletas|cookies|pcs|stk|stuks|pieces|unites|unidades|个)/

/** Encabezado → texto normalizado y unidad entre paréntesis ("Cantidad (g)" → "cantidad", "g"). */
function headerParts(raw: string): { base: string; unit: string; pct: boolean } {
  const pct = raw.includes("%")
  const m = raw.match(/^(.*?)\s*[([]\s*([^)\]]{1,14})\s*[)\]]\s*$/)
  if (m && m[1].trim() && unitFromLabel(m[2])) return { base: norm(m[1]), unit: m[2].trim(), pct }
  return { base: norm(raw), unit: "", pct }
}

interface Header {
  row: number
  name: number
  qty: { col: number; unit: string }[] // en orden de preferencia; por fila, la primera con dato
  unit: number
  unitCost: { col: number; per: string } // per: unidad del costo ("kg") o "" = la de la línea
  total: number
  cost: number // "Costo" a secas: unitario o total de la línea (se decide con la fila Total)
  packPrice: number
  packSize: number
  packUnit: number
  method: number
}

const isNumberCell = (s: string) => /^[^\p{L}]*\d[^\p{L}]*$/u.test(s.trim()) || /^\s*[\p{L}$€₡£¥₲]{0,3}\s*\d[\d.,\s]*\s*$/u.test(s)

function candidateHeader(rows: string[][], r: number): Header | null {
  const parts = rows[r].map(headerParts)
  const find = (s: Set<string>, extra?: (p: ReturnType<typeof headerParts>) => boolean) =>
    parts.map((p, i) => (s.has(p.base) || extra?.(p) ? i : -1)).filter((i) => i >= 0)
  const names = find(COL_NAME)
  if (!names.length) return null
  // Cantidades: neta > general (o una columna que es solo la unidad: «Gramos») > bruta.
  const unitOnly = (p: ReturnType<typeof headerParts>) => !p.unit && !!unitFromLabel(p.base) && !COL_UNIT.has(p.base)
  const qtyCols = [
    ...find(COL_QTY_NET),
    ...find(COL_QTY, unitOnly),
    ...find(COL_QTY_GROSS),
  ].filter((i, k, all) => all.indexOf(i) === k && !names.includes(i))
  if (!qtyCols.length) return null
  const name = names.find((i) => !qtyCols.includes(i)) ?? -1
  if (name < 0) return null

  const numeric = (s: string) => !!s.trim() && isNumberCell(s)
  // Filas de la tabla (hasta un final o una fila vacía de nombre seguida de un final)
  const body = tableRows(rows, r, name)
  const filled = (c: number, test: (s: string) => boolean = (s) => !!s.trim()) => {
    const withName = body.filter((row) => (row[name] ?? "").trim())
    if (!withName.length) return 0
    return withName.filter((row) => test(row[c] ?? "")).length / withName.length
  }
  const valid = (min: number, test?: (s: string) => boolean) => (c: number) => c >= 0 && filled(c, test) >= min
  const first = (cols: number[], min: number, test?: (s: string) => boolean) => cols.find(valid(min, test)) ?? -1

  const qty = qtyCols
    .filter(valid(0.15, (s) => !!s.trim()))
    .map((col) => ({ col, unit: parts[col].unit || (unitFromLabel(parts[col].base) ? rows[r][col].trim() : "") }))
  // «Peso | Volumen | Unidades»: una columna «Unidades» con solo números es una cantidad contable
  for (const col of find(COL_UNIT)) {
    if (col !== name && !qtyCols.includes(col) && filled(col, numeric) >= 0.15 && filled(col, (s) => !!s.trim() && !isNumberCell(s)) === 0) qty.push({ col, unit: "un" })
  }
  if (!qty.length) return null
  const qtySet = new Set(qty.map((q) => q.col))
  const free = (cols: number[]) => cols.filter((c) => c !== name && !qtySet.has(c))

  const recipeUnit = first(free(find(COL_RECIPE_UNIT)), 0.3)
  const packUnit = first(free(find(COL_PACK_UNIT)), 0.3)
  const unitCol = recipeUnit >= 0 ? recipeUnit : first(free(find(COL_UNIT)).filter((c) => c !== packUnit), 0.3, (s) => !!s.trim() && !isNumberCell(s))
  const perCols = parts
    .map((p, i) => {
      const m = p.base.match(COST_PER)
      return m && unitFromLabel(m[1]) && !COL_UNIT_COST.has(p.base) ? { col: i, per: m[1] } : null
    })
    .filter((x): x is { col: number; per: string } => !!x)
  const unitCostCol = first(free(find(COL_UNIT_COST)), 0.3, numeric)
  const epCostCol = first(free(find(COL_EP_COST)), 0.3, numeric)
  const perCol = perCols.find((p) => free([p.col]).length && valid(0.3, numeric)(p.col))
  const unitCost = unitCostCol >= 0 ? { col: unitCostCol, per: "" } : perCol ?? (epCostCol >= 0 ? { col: epCostCol, per: "" } : { col: -1, per: "" })
  const packPrice = first(free(find(COL_PACK_PRICE)), 0.3, numeric)
  return {
    row: r,
    name,
    qty,
    unit: unitCol,
    unitCost,
    total: first(free(find(COL_TOTAL)), 0.3, numeric),
    cost: first(free(find(COL_COST)), 0.3, numeric),
    packPrice,
    packSize: first(free(find(COL_PACK_SIZE)), 0.3),
    packUnit,
    method: first(free(find(COL_METHOD)), 0.01),
  }
}

function findHeader(rows: string[][]): Header | null {
  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    const h = candidateHeader(rows, r)
    if (h) return h
  }
  return null
}

/** Filas de ingredientes debajo del encabezado: hasta «Total», los pasos u otra tabla. */
function tableRows(rows: string[][], headerRow: number, nameCol: number): string[][] {
  const out: string[][] = []
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r]
    const first = norm(row.find((c) => c.trim()) ?? "")
    if (END_OF_TABLE.test(first) && !(row[nameCol] ?? "").trim()) break
    if (END_OF_TABLE.test(norm(row[nameCol] ?? "")) && row.filter((c) => c.trim()).length <= 2) break
    // Otra tabla con encabezados (otra receta en la misma hoja): se lee solo la primera.
    if (COL_NAME.has(headerParts(row[nameCol] ?? "").base) && row.some((c, i) => i !== nameCol && (COL_QTY.has(norm(c)) || COL_QTY_NET.has(norm(c))))) {
      // La fila de una celda justo antes es el título de la otra receta
      while (out.length && out[out.length - 1].filter((c) => c.trim()).length === 1) out.pop()
      break
    }
    out.push(row)
  }
  return out
}

/** Monto de una celda: "L1,575.00", "1.575,00", "0.1936", "$ 12". */
const money = (s: string): number | null => {
  const raw = s.replace(/[^\d.,-]/g, "")
  if (!/\d/.test(raw)) return null
  const lastComma = raw.lastIndexOf(",")
  const lastDot = raw.lastIndexOf(".")
  let n: number
  if (lastComma >= 0 && lastDot >= 0) n = Number(lastComma > lastDot ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, ""))
  else if (lastComma >= 0) n = Number(/^\d{1,3}(,\d{3})+$/.test(raw) ? raw.replace(/,/g, "") : raw.replace(",", "."))
  else n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Cantidad de una celda: "250", "0,5", "1/2", "1 1/2". null si no es solo un número. */
const numberOf = (s: string): number | null => {
  const t = s.trim().replace(",", ".")
  const mixed = t.match(/^(\d+)\s+(\d+)\/(\d+)$/)
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
  const frac = t.match(/^(\d+)\/(\d+)$/)
  if (frac) return Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) : null
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Costo con cifras suficientes ("0.0237", no "0.02"), sin notación científica. */
const fmtCost = (n: number) => String(Number(n.toPrecision(6)))

/** ¿La columna «Costo» es el total de cada línea? Sí, si la fila Total es su suma. */
function costIsLineTotal(rows: string[][], h: Header, body: string[][]): boolean {
  if (h.cost < 0) return false
  const sum = body.reduce((acc, row) => acc + (money(row[h.cost] ?? "") ?? 0), 0)
  if (!(sum > 0)) return false
  for (let r = h.row + body.length + 1; r < Math.min(rows.length, h.row + body.length + 6); r++) {
    const row = rows[r] ?? []
    if (!/^(total|sub ?total|gran total|grand total|costo total|total cost)/.test(norm(row.find((c) => c.trim()) ?? ""))) continue
    const value = money(row[h.cost] ?? "")
    return value !== null && Math.abs(value - sum) <= sum * 0.01
  }
  return false
}

/** Valor y celda siguiente de un campo «Etiqueta | valor» o «Etiqueta: valor». */
function fieldsOf(row: string[]): { label: string; value: string; after: string }[] {
  const out: { label: string; value: string; after: string }[] = []
  row.forEach((cell, i) => {
    if (!cell.trim()) return
    const inline = cell.match(/^\s*([^:：]{2,40})[:：]\s*(\S.*)$/)
    if (inline) out.push({ label: headerParts(inline[1]).base, value: inline[2].trim(), after: row.slice(i + 1).find((c) => c.trim()) ?? "" })
    const rest = row.slice(i + 1).filter((c) => c.trim())
    out.push({ label: headerParts(cell).base, value: rest[0] ?? "", after: rest[1] ?? "" })
    // "Rendimiento (porciones)": la unidad del encabezado
    const unit = headerParts(cell).unit
    if (unit) out[out.length - 1].after = unit
  })
  return out
}

function readYield(rows: string[][]): string {
  for (const row of rows) {
    for (const f of fieldsOf(row)) {
      if (!LABEL_YIELD.has(f.label)) continue
      const num = f.value.match(/^\s*(\d+(?:[.,]\d+)?)\s*(.*)$/)
      if (!num) continue
      const amount = Number(num[1].replace(",", "."))
      if (!(amount >= 1)) continue
      const unitText = norm(num[2] || (f.after.length <= 15 ? f.after : ""))
      if (MASS_OR_VOLUME.test(unitText) && !num[2].trim().startsWith("porc")) continue // «Rinde 2 kg»: peso, no porciones
      return COUNT_WORDS.test(unitText) ? `Rinde: ${amount} unidades` : `Porciones: ${amount}`
    }
  }
  return ""
}

const GENERIC_TITLE = /^(ficha|recipe card|recipe costing|costing|costeo|standard recipe|receta estandar|plantilla|template|hoja|sheet|escuela|school|restaurante?|restaurant|cocina|kitchen)/

function structuredRecipe(rows: string[][], h: Header): string {
  const out: string[] = []
  const body = tableRows(rows, h.row, h.name)
  const before = rows.slice(0, h.row)
  const after = rows.slice(h.row + 1 + body.length)

  // Nombre: campo «Nombre | Brownies» o, si no hay, la primera fila de una celda antes de la tabla
  let title = ""
  for (const row of before) {
    for (const f of fieldsOf(row)) {
      if (!title && LABEL_NAME.has(f.label) && f.value && !/^\d+([.,]\d+)?$/.test(f.value)) title = f.value.trim()
    }
  }
  if (!title) {
    const singles = before
      .map((row) => row.filter((c) => c.trim()))
      .filter((cells) => cells.length === 1 && /\p{L}{3}/u.test(cells[0]) && !LABEL_YIELD.has(headerParts(cells[0]).base))
      .map((cells) => cells[0].trim())
    title = singles.find((s) => !GENERIC_TITLE.test(norm(s))) ?? singles[0] ?? ""
  }
  const servings = readYield(before) || readYield(after)
  if (title) out.push(`Nombre: ${title}`)
  if (servings) out.push(servings)
  out.push("Ingredientes:")

  const lineTotals = h.total < 0 && costIsLineTotal(rows, h, body)
  const methodSteps: string[] = []
  for (const row of body) {
    if (h.method >= 0 && (row[h.method] ?? "").trim()) methodSteps.push(row[h.method].trim())
    const name = (row[h.name] ?? "").trim().replace(/\s*\|\s*/g, " / ")
    if (!name || /^[-–—.]+$/.test(name) || /^#?(n\/a|#n\/a|#ref!?)$/i.test(name)) continue
    const q = h.qty.find((c) => (row[c.col] ?? "").trim()) ?? null
    const qtyText = q ? row[q.col].trim() : ""
    const unitText = (h.unit >= 0 ? (row[h.unit] ?? "").trim() : "") || (q?.unit ?? "")
    const hasCost = [h.unitCost.col, h.total, h.cost, h.packPrice].some((c) => c >= 0 && money(row[c] ?? "") !== null)
    // Sub-sección dentro de la tabla: «PARA LA SALSA», «Relleno:», «For the dough»
    if (!qtyText && !hasCost && name.length <= 40 && (/[:：]$/.test(name) || (name === name.toUpperCase() && /\p{Lu}{3}/u.test(name)) || /^(para|for|pour|til|para o|para a)\s/i.test(name))) {
      out.push(`${name.replace(/[:：]\s*$/, "")}:`)
      continue
    }
    const qty = numberOf(qtyText) ?? numberOf(qtyText.match(/^\d[\d.,/ ]*?(?=\s*\p{L}|$)/u)?.[0] ?? "")
    const lineUnit = unitFromLabel(unitText) ?? (qtyText ? unitFromLabel(qtyText.replace(/^[\d.,/\s]+/, "")) : null)
    let cost: number | null = null
    const total = h.total >= 0 ? money(row[h.total] ?? "") : lineTotals ? money(row[h.cost] ?? "") : null
    if (total !== null && qty) cost = total / qty
    else if (h.unitCost.col >= 0 && money(row[h.unitCost.col] ?? "") !== null) {
      const value = money(row[h.unitCost.col])!
      const per = h.unitCost.per ? unitFromLabel(h.unitCost.per) : null
      // «Precio por kg» con la cantidad en g: se lleva al costo por la unidad de la línea
      cost = per && lineUnit && per.dimension === lineUnit.dimension ? (value / per.factor) * lineUnit.factor : value
    } else if (h.cost >= 0 && !lineTotals && money(row[h.cost] ?? "") !== null) cost = money(row[h.cost])
    else if (h.packPrice >= 0 && h.packSize >= 0) {
      const price = money(row[h.packPrice] ?? "")
      const sizeText = (row[h.packSize] ?? "").trim()
      const size = numberOf(sizeText.match(/^[\d.,]+/)?.[0] ?? "")
      const packUnit = unitFromLabel(h.packUnit >= 0 ? (row[h.packUnit] ?? "") : sizeText.replace(/^[\d.,\s]+/, "")) ?? lineUnit
      if (price && size && packUnit && lineUnit && packUnit.dimension === lineUnit.dimension) cost = (price / (size * packUnit.factor)) * lineUnit.factor
    }
    const amount = qtyText ? `${qtyText} ${unitText}`.trim() : ""
    if (!amount || !/\d/.test(amount)) {
      out.push(`${name} ${amount}`.trim()) // «Sal al gusto»: sin cantidad
      continue
    }
    out.push([name, amount, cost && cost > 0 ? `$${fmtCost(cost)}` : ""].filter(Boolean).join(" | "))
  }

  // Pasos: columna «Método» de la tabla y, después de la tabla, filas de texto
  const steps: string[] = [...methodSteps]
  const notes: string[] = []
  let mode: "steps" | "notes" = "steps"
  for (const row of after) {
    const cells = row.map((c) => c.trim()).filter(Boolean)
    if (!cells.length) continue
    const text = [...cells].sort((a, b) => b.length - a.length)[0]
    const plain = norm(text)
    if (cells.length <= 2 && text.length <= 40 && NOTES_HEADER.test(plain) && !/[.;]/.test(text.replace(/[:：]$/, ""))) {
      mode = "notes"
      continue
    }
    if (cells.length <= 2 && text.length <= 40 && STEP_HEADER.test(plain)) {
      mode = "steps"
      continue
    }
    if (/^(total|sub ?total|gran total|comentario)/.test(norm(cells[0]))) continue
    // Campos «Costo por porción | 31.03», «Precio de venta | 65»: no son pasos
    if (cells.some((c) => c !== cells[0] && isNumberCell(c)) && text.length <= 40) continue
    if (isNumberCell(text) || !/\p{L}{2}/u.test(text) || text.length < 8 || !/\s/.test(text.trim())) continue
    if (fieldsOf(row).some((f) => LABEL_YIELD.has(f.label) || LABEL_NAME.has(f.label))) continue
    const clean = text.replace(/^\s*\d+\s*[.)-]\s*/, "")
    if (mode === "notes") notes.push(clean)
    else steps.push(clean)
  }
  if (steps.length) out.push("", "Preparación:", ...steps.map((s, i) => `${i + 1}. ${s}`))
  if (notes.length) out.push("", "Notas:", ...notes)
  return out.join("\n")
}

export function spreadsheetToRecipeText(matrix: unknown[][]): string {
  const rows = matrix.map((row) => row.map((c) => String(c ?? "").trim()))
  const header = findHeader(rows)
  if (header) return structuredRecipe(rows, header)

  const lines: string[] = []
  for (const row of rows) {
    const cells = row.filter(Boolean)
    if (!cells.length) {
      lines.push("")
      continue
    }
    if (isColumnHeaderRow(cells)) continue
    lines.push(cells.length === 1 ? cells[0] : cells.join(" | "))
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()
}

/** true si la hoja tiene una tabla de ficha técnica reconocible (para elegir la hoja). */
export function hasRecipeTable(matrix: unknown[][]): boolean {
  return findHeader(matrix.map((row) => row.map((c) => String(c ?? "").trim()))) !== null
}

/**
 * Tabla de receta de la hoja: cuántas filas de ingredientes tiene y si trae campos de receta
 * («Nombre», «Rendimiento», «Porciones») antes o después de la tabla. null si no hay tabla.
 * Sirve para no confundir una lista de precios («Producto | Cantidad | Precio») con una receta.
 */
export function recipeTableInfo(matrix: unknown[][]): { rows: number; labeled: boolean } | null {
  const rows = matrix.map((row) => row.map((c) => String(c ?? "").trim()))
  const h = findHeader(rows)
  if (!h) return null
  const body = tableRows(rows, h.row, h.name)
  const outside = [...rows.slice(0, h.row), ...rows.slice(h.row + 1 + body.length)]
  const labeled = outside.some((row) => fieldsOf(row).some((f) => (LABEL_YIELD.has(f.label) || LABEL_NAME.has(f.label)) && !!f.value))
  return { rows: body.filter((row) => (row[h.name] ?? "").trim()).length, labeled }
}
