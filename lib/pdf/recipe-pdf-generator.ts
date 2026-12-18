import { jsPDF } from "jspdf"
import { isWhiteLabelPdf, pdfFooterPrefix, pdfHeaderName } from "./pdf-branding"
import { estimateYieldWeightGrams, formatYieldWeight } from "@/lib/yield-weight"
import { safeFilePart } from "@/lib/pdf/pdf-filename"
import autoTable from "jspdf-autotable"
import type { Recipe, PDFExportType, PDFExportOptions } from "@/types/recipe"
import { formatCurrency } from "@/lib/utils/consolidated-utils"
import { getPdfLabels, getCurrentPdfLanguage } from "@/lib/i18n/pdf-labels"
import { getRecipeStepLabel } from "@/lib/recipe-step-labels"
import { drawBusinessLogo } from "./pdf-logo"
import { PDF_LOGO_SIZE } from "./pdf-header"
import { drawImageFit } from "./pdf-image"
import { getBusinessThemeRgb, getBusinessThemeTintRgb } from "@/lib/theme-colors"
import { getYieldUnitLabelFor, getUnitLabelFor, getCategoryLabel } from "@/lib/ingredient-labels"
import { getClassificationLabel } from "@/lib/classification-labels"
import type { Classification } from "@/types/recipe"
import { trackEvent } from "@/lib/analytics/track-event"
import { formatDate, fileDate } from "@/lib/date-format"
import { suggestedUnitPrice, unitCostPercent, unitMarginAmount, unitMarginPercent } from "@/lib/recipe-pricing"
import { formatMepAmount } from "@/lib/mep"
import { recordPdfExport } from "@/lib/pdf/track-export"
import { isBarClassification } from "@/lib/beverage"
import { drawDishTags } from "./dish-tags-pdf"
import { getIngredients } from "@/lib/storage/ingredients"
import { getRecipes } from "@/lib/storage/recipes"
import { getBusinessById } from "@/lib/storage/businesses"
import { fixedCostPerPlateOf } from "@/types/business"
import { getCurrentCurrencyCode } from "@/lib/currency"
import { priceLines, subRecipeIdOf, subRecipeSections, wastePercent, type PriceLine } from "./recipe-pdf-data"
import { withCurrentLineCosts } from "@/lib/recipe-lines"

// ============== HELPERS ==============

/**
 * Sanitize text to remove emojis and control characters that cause issues in jsPDF
 */
const sanitizeText = (input: string | undefined | null): string =>
  (input ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, "")
    .replace(/[\u{2600}-\u{26FF}]/gu, "")
    .replace(/[\u{2700}-\u{27BF}]/gu, "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()

// Rendimiento traducido al idioma del PDF (ver types/recipe.ts#yieldUnits) — antes se
// imprimía recipe.yieldUnit crudo; fallback a "g" para recetas guardadas antes de que
// este selector existiera (el default histórico, ver docs/115).
// En singular cuando el rendimiento es 1 («1 porción», docs/209).
const yieldUnitLabel = (recipe: Recipe, amount: number = recipe.yieldAmount): string =>
  sanitizeText(getYieldUnitLabelFor(recipe.yieldUnit || "g", getCurrentPdfLanguage(), amount))

// Unidad, categoría y clasificación en el idioma del PDF (docs/141): se guardan como claves
// en español ("gramos", "CARNES", "Plato fuerte") y se imprimían crudas en los 6 idiomas.
const unitLabel = (unit: string | undefined, quantity: number): string =>
  sanitizeText(getUnitLabelFor(unit || "", getCurrentPdfLanguage(), quantity))
const categoryLabel = (category: string | undefined): string =>
  sanitizeText(getCategoryLabel(category || "", getCurrentPdfLanguage()))
const classificationLabel = (recipe: Recipe): string =>
  sanitizeText(getClassificationLabel((recipe.classification || "") as Classification, getCurrentPdfLanguage()))

/**
 * NOTA (ver documento de continuidad): existía aquí una copia local de formatCurrency
 * fijada a "HNL" que ignoraba la moneda elegida en Configuración. Se elimina — todas
 * las llamadas usan ahora el formatCurrency importado arriba, que sí respeta la moneda.
 */
const formatCurrency2 = formatCurrency
/**
 * Format percentage
 */
const formatPercent = (value: number): string => `${(value || 0).toFixed(2)}%`

/**
 * BUG CORREGIDO (hallazgo de uso real): las celdas de la fila de resumen de costos y
 * la caja de "Ganancia Neta" imprimen el valor con un tamano de fuente fijo sin
 * chequear si cabe en el ancho disponible — con datos de entrada fuera de rango (o
 * simplemente un negocio con montos altos) el numero se sale de su celda y queda
 * montado sobre la celda vecina. En vez de truncar el numero (perderia un digito sin
 * avisar), se reduce el tamano de fuente hasta que quepa, con un piso legible.
 * Devuelve el tamano usado y deja el fontSize del doc en ese valor.
 */
const fitFontSize = (doc: jsPDF, text: string, maxWidth: number, baseFontSize: number, minFontSize = 5.5): number => {
  let size = baseFontSize
  doc.setFontSize(size)
  while (size > minFontSize && doc.getTextWidth(text) > maxWidth) {
    size -= 0.5
    doc.setFontSize(size)
  }
  return size
}

/**
 * Celda «Etiqueta: valor» del bloque de datos de la copia administrativa (docs/373).
 * El valor empieza en `minOffset` (la alineación de siempre) o, si la etiqueta es más
 * larga, justo después de ella. La etiqueta se achica si ocupa más del 62 % de la celda;
 * el valor se achica y, como último recurso, se corta con "..." para no pasar de `cellRight`.
 */
export const META_LABEL_GAP = 2
export function drawMetaField(
  doc: jsPDF,
  label: string,
  value: string,
  x: number,
  y: number,
  minOffset: number,
  cellRight: number,
): { labelRight: number; valueX: number; valueRight: number } {
  const cellWidth = cellRight - x
  doc.setFont("helvetica", "normal")
  doc.setTextColor(...MUTED)
  fitFontSize(doc, label, cellWidth * 0.62, 9, 6.5)
  doc.text(label, x, y)
  const labelRight = x + doc.getTextWidth(label)

  doc.setFont("helvetica", "normal")
  doc.setTextColor(...INK)
  const valueX = Math.max(x + minOffset, labelRight + META_LABEL_GAP)
  const maxValueWidth = Math.max(1, cellRight - valueX)
  fitFontSize(doc, value, maxValueWidth, 9, 7)
  let shown = value
  if (doc.getTextWidth(shown) > maxValueWidth) {
    while (shown.length > 1 && doc.getTextWidth(shown + "...") > maxValueWidth) shown = shown.slice(0, -1)
    shown = shown.trimEnd() + "..."
  }
  doc.text(shown, valueX, y)
  const valueRight = valueX + doc.getTextWidth(shown)
  doc.setFontSize(9)
  return { labelRight, valueX, valueRight }
}

// ============== COLORS ==============
const COLORS = {
  primary: [41, 98, 255] as [number, number, number],
  secondary: [100, 100, 100] as [number, number, number],
  text: [40, 40, 40] as [number, number, number],
  lightGray: [245, 245, 245] as [number, number, number],
  darkGray: [60, 60, 60] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  tableHeader: [51, 51, 51] as [number, number, number],
  tableBorder: [200, 200, 200] as [number, number, number],
  highlightBg: [240, 248, 255] as [number, number, number],
}

// ============== GRAFICOS (barra horizontal y pastel) ==============
// jsPDF no trae gráficas: se dibujan a mano con rect(), lines() y circle().

interface ChartDatum {
  label: string
  value: number
  color: [number, number, number]
}

type Rgb = [number, number, number]

// Estilo minimalista de las copias de cocina y administrativa (docs/429): fondo blanco, un solo
// tipo de letra, negro y gris, y el color del negocio solo en la línea del encabezado y las gráficas.
const INK: Rgb = [28, 28, 28]
const MUTED: Rgb = [110, 110, 110]
const HAIRLINE: Rgb = [225, 225, 225]

/** Mezcla `rgb` con blanco (amount > 0) o con negro (amount < 0). */
const shade = (rgb: Rgb, amount: number): Rgb =>
  rgb.map((c) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount))) as Rgb

/** Tonos del color del negocio para las porciones, de la que más pesa a la que menos. */
const SLICE_SHADES = [-0.4, 0, 0.35, 0.58, 0.76]
const OTHERS_GRAY: Rgb = [205, 205, 205]

/** «DESGLOSE DEL PRECIO» → «Desglose del precio». */
const sentenceCase = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()

/** Corta con «…» lo que no cabe en `maxWidth` con la letra actual. */
const truncateToWidth = (doc: jsPDF, text: string, maxWidth: number): string => {
  if (doc.getTextWidth(text) <= maxWidth) return text
  let out = text
  while (out.length > 1 && doc.getTextWidth(out + "…") > maxWidth) out = out.slice(0, -1)
  return out.trimEnd() + "…"
}

/** Logo y negocio a la izquierda; tipo de copia y fechas, en gris, a la derecha. Devuelve la Y del nombre. */
function drawCopyHeader(doc: jsPDF, recipe: Recipe, options: PDFExportOptions, rightLines: string[], margin: number): number {
  const right = doc.internal.pageSize.getWidth() - margin
  const logoSpace = options.businessLogo ? PDF_LOGO_SIZE + 4 : 0
  if (options.businessLogo) drawBusinessLogo(doc, options.businessLogo, margin, margin, PDF_LOGO_SIZE, PDF_LOGO_SIZE)
  const textY = margin + (options.businessLogo ? PDF_LOGO_SIZE / 2 + 1 : 4)

  doc.setFont("helvetica", "normal")
  doc.setFontSize(8)
  doc.setTextColor(...MUTED)
  const firstY = textY - (rightLines.length - 1) * 2
  rightLines.forEach((line, i) => doc.text(line, right, firstY + i * 4, { align: "right" }))
  const rightWidth = Math.max(...rightLines.map((line) => doc.getTextWidth(line)))

  const name = sanitizeText(pdfHeaderName(recipe.businessId, options.businessName))
  doc.setTextColor(...INK)
  fitFontSize(doc, name, right - margin - logoSpace - rightWidth - 6, 10, 7)
  doc.text(name, margin + logoSpace, textY)

  const lineY = margin + (options.businessLogo ? PDF_LOGO_SIZE : 6) + 4
  doc.setDrawColor(...COLORS.primary)
  doc.setLineWidth(0.3)
  doc.line(margin, lineY, right, lineY)
  return lineY + 13
}

/** Nombre de la receta, en varias líneas si es largo. Devuelve la Y siguiente. */
function drawRecipeName(doc: jsPDF, recipe: Recipe, x: number, y: number, width: number): number {
  doc.setFont("helvetica", "bold")
  doc.setFontSize(22)
  doc.setTextColor(...INK)
  const lines: string[] = doc.splitTextToSize(sanitizeText(recipe.name), width)
  doc.text(lines, x, y)
  return y + lines.length * 9 - 2
}

function drawSectionTitle(doc: jsPDF, text: string, x: number, y: number) {
  doc.setFont("helvetica", "bold")
  doc.setFontSize(11)
  doc.setTextColor(...INK)
  doc.text(text, x, y)
}

/**
 * Procedimiento y observaciones en una sola lista numerada (las observaciones también llevan notas
 * útiles: sustituciones, reposos). Sin líneas no dibuja nada. Devuelve la Y siguiente.
 */
function drawProcedure(doc: jsPDF, recipe: Recipe, x: number, y: number, width: number, fontSize: number): number {
  const labels = getPdfLabels()
  const pageHeight = doc.internal.pageSize.getHeight()
  const steps = (recipe.procedure || []).filter((s) => sanitizeText(s))
  const notes = (recipe.observations || []).filter((s) => sanitizeText(s))
  const all = [...steps, ...notes]
  if (all.length === 0) return y

  y += 2
  if (y > pageHeight - 40) {
    doc.addPage()
    y = x + 4
  }
  drawSectionTitle(doc, notes.length > 0 ? `${labels.procedimiento} ${labels.y} ${labels.observaciones}` : labels.procedimiento, x, y)
  y += 8

  const lineHeight = fontSize * 0.473
  all.forEach((step, index) => {
    doc.setFontSize(fontSize)
    doc.setFont("helvetica", "normal")
    const wrapped: string[] = doc.splitTextToSize(sanitizeText(step), width - 9)
    const height = wrapped.length * lineHeight + 3
    if (y + height > pageHeight - 20) {
      doc.addPage()
      y = x + 4
    }
    doc.setTextColor(...MUTED)
    doc.text(String(index + 1), x, y)
    doc.setTextColor(...INK)
    doc.text(wrapped, x + 9, y, { lineHeightFactor: 1.34 })
    y += height
  })
  return y
}

/** Notas de la receta, si tiene. */
function drawNotes(doc: jsPDF, recipe: Recipe, x: number, y: number, width: number, fontSize: number) {
  if (!sanitizeText(recipe.notes)) return
  doc.setFont("helvetica", "normal")
  doc.setFontSize(fontSize)
  const lines: string[] = doc.splitTextToSize(sanitizeText(recipe.notes), width)
  y += 5
  if (y + 7 + lines.length * fontSize * 0.473 > doc.internal.pageSize.getHeight() - 20) {
    doc.addPage()
    y = x + 4
  }
  drawSectionTitle(doc, getPdfLabels().notas, x, y)
  doc.setFont("helvetica", "normal")
  doc.setFontSize(fontSize)
  doc.text(lines, x, y + 7, { lineHeightFactor: 1.34 })
}

function drawBarChart(doc: jsPDF, data: ChartDatum[], x: number, y: number, width: number, formatValue: (n: number) => string): number {
  const labelWidth = width * 0.34
  const barX = x + labelWidth
  const barAreaWidth = width * 0.42
  const rowHeight = 7
  const maxValue = Math.max(...data.map((d) => d.value), 0.01)

  data.forEach((d, i) => {
    const rowY = y + i * rowHeight
    doc.setFontSize(8)
    doc.setFont("helvetica", "normal")
    doc.setTextColor(...INK)
    doc.text(truncateToWidth(doc, d.label, labelWidth - 3), x, rowY)
    doc.setFillColor(...d.color)
    doc.rect(barX, rowY - 2.3, Math.max(0.5, (d.value / maxValue) * barAreaWidth), 2.4, "F")
    const value = formatValue(d.value)
    fitFontSize(doc, value, width - labelWidth - barAreaWidth - 3, 8)
    doc.text(value, x + width, rowY, { align: "right" })
  })
  return y + data.length * rowHeight
}

function drawDonutChart(doc: jsPDF, data: ChartDatum[], x: number, y: number, width: number, formatValue: (n: number) => string): number {
  const radius = 15
  const cx = x + radius
  const cy = y + radius - 3
  const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0) || 1
  let angle = -Math.PI / 2
  const edges: number[] = []
  data.forEach((d) => {
    const slice = (Math.max(0, d.value) / total) * Math.PI * 2
    if (slice <= 0.001) return
    edges.push(angle)
    doc.setFillColor(...d.color)
    // jsPDF no trae arcos: cada porción es un solo polígono (con triángulos sueltos se veían rayitas).
    const parts = Math.max(2, Math.ceil(slice / (Math.PI / 60)))
    const points: [number, number][] = [[cx, cy]]
    for (let i = 0; i <= parts; i++) {
      const a = angle + (slice * i) / parts
      points.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius])
    }
    const deltas = points.slice(1).map(([px, py], i) => [px - points[i][0], py - points[i][1]])
    doc.lines(deltas, cx, cy, [1, 1], "F", true)
    angle += slice
  })
  // Separadores y centro blancos: las porciones se distinguen también en blanco y negro.
  doc.setDrawColor(...COLORS.white)
  doc.setLineWidth(0.5)
  edges.forEach((a) => doc.line(cx, cy, cx + Math.cos(a) * radius, cy + Math.sin(a) * radius))
  doc.setFillColor(...COLORS.white)
  doc.circle(cx, cy, radius * 0.6, "F")

  const legendX = x + radius * 2 + 8
  const right = x + width
  data.forEach((d, i) => {
    const rowY = y + i * 5.6
    doc.setFillColor(...d.color)
    doc.circle(legendX + 1.2, rowY - 1, 1.2, "F")
    doc.setFontSize(8)
    doc.setFont("helvetica", "normal")
    doc.setTextColor(...INK)
    const value = formatValue(Math.max(0, d.value))
    doc.text(value, right, rowY, { align: "right" })
    const pct = `${((Math.max(0, d.value) / total) * 100).toFixed(1)}%`
    const pctRight = right - Math.max(24, doc.getTextWidth(value) + 4)
    doc.text(truncateToWidth(doc, d.label, pctRight - 12 - (legendX + 5)), legendX + 5, rowY)
    doc.setTextColor(...MUTED)
    doc.text(pct, pctRight, rowY, { align: "right" })
  })
  return Math.max(cy + radius, y + data.length * 5.6)
}

// ============== MAIN GENERATOR ==============

// Alérgenos de la receta (docs/137): una línea "Alérgenos: Gluten, Leche…" antes del
// procedimiento. Los trae ya traducidos options.allergens; sin alérgenos no dibuja nada.
function drawAllergensLine(
  doc: jsPDF,
  label: string,
  options: PDFExportOptions,
  x: number,
  y: number,
  width: number,
  pageHeight: number,
  font: "helvetica" | "times",
): number {
  // Etiquetas del plato (docs/324): íconos y/o texto, según lo elegido al exportar.
  if (options.dishTags) {
    return drawDishTags(doc, options.dishTags, x, y, width, {
      mode: options.dishLabelMode ?? "both",
      icons: options.dishIcons ?? {},
      font,
      fontSize: 9,
      allergensLabel: `${label}:`,
      pageHeight,
    }) + 2
  }
  const allergens = options.allergens
  if (!allergens || allergens.length === 0) return y
  const text = `${label}: ${allergens.join(", ")}`
  doc.setFontSize(9)
  doc.setFont(font, "bold")
  const lines = doc.splitTextToSize(text, width)
  if (y + lines.length * 4.5 > pageHeight - 20) {
    doc.addPage()
    y = 20
  }
  doc.setTextColor(143, 44, 16)
  doc.text(lines, x, y)
  doc.setTextColor(0, 0, 0)
  return y + lines.length * 4.5 + 5
}

// Servicio de una bebida (docs/272): vaso o copa, hielo, decoración y método, en una línea
// antes del procedimiento. Sin datos de servicio (o si no es bebida) no dibuja nada.
function drawBeverageServiceLine(
  doc: jsPDF,
  labels: ReturnType<typeof getPdfLabels>,
  recipe: Recipe,
  x: number,
  y: number,
  width: number,
  pageHeight: number,
  font: "helvetica" | "times",
): number {
  const b = recipe.beverage
  if (!b) return y
  const parts = [
    b.glass ? `${labels.vaso}: ${sanitizeText(b.glass)}` : null,
    b.ice ? `${labels.hielo}: ${sanitizeText(b.ice)}` : null,
    b.garnish ? `${labels.decoracion}: ${sanitizeText(b.garnish)}` : null,
    b.method ? `${labels.metodo}: ${labels.metodosBebida[b.method] ?? sanitizeText(b.method)}` : null,
  ].filter(Boolean) as string[]
  if (parts.length === 0) return y
  doc.setFontSize(9)
  doc.setFont(font, "bold")
  const lines = doc.splitTextToSize(`${labels.servicio}: ${parts.join(" · ")}`, width)
  if (y + lines.length * 4.5 > pageHeight - 20) {
    doc.addPage()
    y = 20
  }
  doc.setTextColor(60, 60, 60)
  doc.text(lines, x, y)
  doc.setTextColor(0, 0, 0)
  return y + lines.length * 4.5 + 5
}

/**
 * Cifras del PDF de una receta (docs/237), con las mismas funciones que la Ficha Técnica
 * (lib/recipe-pricing.ts): así el PDF y la pantalla dicen lo mismo. Pura, cubierta por pruebas.
 */
export function recipePdfFigures(recipe: Recipe): { totalCost: number; costPerUnit: number; unitPrice: number; foodCostPct: number; marginPct: number } {
  const yieldAmount = recipe.yieldAmount || 1
  const totalCost = recipe.totalCost || 0
  const costPerUnit = totalCost / yieldAmount
  const unitPrice = recipe.unitPrice || 0
  return {
    totalCost,
    costPerUnit,
    unitPrice,
    foodCostPct: unitPrice > 0 ? unitCostPercent(recipe, unitPrice, costPerUnit) : 0,
    marginPct: unitPrice > 0 ? unitMarginPercent(recipe, unitPrice, costPerUnit) : 0,
  }
}

export function generateRecipePDF(recipe: Recipe, options: PDFExportOptions): jsPDF {
  // El color de acento del PDF sale del tema del negocio, no de una constante fija (ver
  // docs/36, sección 5) — se aplica sobre el mismo objeto COLORS que ya
  // usa el resto del archivo, así que no hace falta tocar cada punto donde se dibuja.
  COLORS.primary = getBusinessThemeRgb(recipe.businessId)
  COLORS.highlightBg = getBusinessThemeTintRgb(recipe.businessId)

  const labels = getPdfLabels()
  const isLandscape = options.type === "administrative"

  const doc = new jsPDF({
    orientation: isLandscape ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 12
  const contentWidth = pageWidth - 2 * margin
  let yPosition = margin

  // ============== HELPER FUNCTIONS ==============

  const addPageNumber = (pageNum: number, totalPages: number) => {
    doc.setFontSize(8)
    doc.setTextColor(...COLORS.secondary)
    doc.text(`${pdfFooterPrefix(recipe.businessId)}${labels.pagina} ${pageNum} ${labels.de} ${totalPages}`, pageWidth / 2, pageHeight - 8, { align: "center" })
  }

  const checkNewPage = (requiredSpace: number): boolean => {
    if (yPosition + requiredSpace > pageHeight - 20) {
      doc.addPage()
      yPosition = margin
      return true
    }
    return false
  }

  const drawLine = (y: number, color: [number, number, number] = COLORS.tableBorder) => {
    doc.setDrawColor(...color)
    doc.setLineWidth(0.3)
    doc.line(margin, y, pageWidth - margin, y)
  }

  // ============== GENERATE BY TYPE ==============

  if (options.type === "administrative") {
    generateAdministrativePDF(doc, recipe, options, {
      pageWidth,
      pageHeight,
      margin,
      contentWidth,
      yPosition,
      checkNewPage,
      drawLine,
    })
  } else if (options.type === "employee") {
    generateEmployeePDF(doc, recipe, options, {
      pageWidth,
      pageHeight,
      margin,
      contentWidth,
      yPosition,
      checkNewPage,
      drawLine,
    })
  } else {
    generateNormalPDF(doc, recipe, options, {
      pageWidth,
      pageHeight,
      margin,
      contentWidth,
      yPosition,
      checkNewPage,
      drawLine,
    })
  }

  // Add page numbers to all pages
  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    addPageNumber(i, totalPages)
  }

  return doc
}

// ============== ADMINISTRATIVE PDF (LANDSCAPE - MINIMALIST, docs/429) ==============

function generateAdministrativePDF(
  doc: jsPDF,
  recipe: Recipe,
  options: PDFExportOptions,
  ctx: {
    pageWidth: number
    pageHeight: number
    margin: number
    contentWidth: number
    yPosition: number
    checkNewPage: (space: number) => boolean
    drawLine: (y: number, color?: [number, number, number]) => void
  }
) {
  const labels = getPdfLabels()
  const { pageHeight, margin, contentWidth } = ctx
  const right = margin + contentWidth
  const lang = getCurrentPdfLanguage()
  const isSubRecipe = recipe.classification?.includes("Sub Receta") || recipe.isSubRecipe

  // ===== ENCABEZADO Y NOMBRE =====
  const updatedAt = recipe.metadata?.updatedAt ? formatDate(recipe.metadata.updatedAt) : "N/A"
  let yPosition = drawCopyHeader(
    doc,
    recipe,
    options,
    [labels.copiaAdministrativa, `${labels.ultimaRevision}: ${updatedAt}  ·  ${labels.exportado}: ${formatDate(new Date())}`],
    margin,
  )
  yPosition = drawRecipeName(doc, recipe, margin, yPosition, contentWidth)

  // ===== DATOS: tres columnas, solo lo que la receta tiene (docs/98, docs/373) =====
  const platoText = sanitizeText(recipe.plate ? getRecipeStepLabel(recipe.plate, lang) : "")
  const stepText = sanitizeText(recipe.step ? getRecipeStepLabel(recipe.step, lang) : "")
  // Mismo cálculo que la Ficha (docs/208): a gramos, sin mezclar unidades ni sumar piezas.
  const yieldByWeight = estimateYieldWeightGrams(recipe.ingredients)
  const meta: [string, string][] = [
    [labels.clasificacion, classificationLabel(recipe)],
    [labels.rendimiento, `${recipe.yieldAmount} ${yieldUnitLabel(recipe)}`],
    [labels.porciones, String(recipe.servings || 1)],
    [labels.plato, platoText],
    [labels.etapaEstacion, stepText],
    [labels.rendPesoEstimado, yieldByWeight && yieldByWeight > 0 ? formatYieldWeight(yieldByWeight) : ""],
  ]
  const shownMeta = meta.filter(([, value]) => value)
  const metaWidth = contentWidth / 3
  shownMeta.forEach(([label, value], i) => {
    const x = margin + (i % 3) * metaWidth
    drawMetaField(doc, label, value, x, yPosition + Math.floor(i / 3) * 5.5, 0, x + metaWidth - 4)
  })
  yPosition += Math.ceil(shownMeta.length / 3) * 5.5 + 2

  // ===== CIFRAS =====
  const yieldAmount = recipe.yieldAmount || 1
  const totalCost = recipe.totalCost || 0
  const costPerUnit = totalCost / yieldAmount
  const unitPrice = recipe.unitPrice || 0
  // Ganancia como en la Ficha (docs/188, docs/208): venta sin ISV incluido (Food Cost) − comisión − costo.
  const unitProfit = unitPrice > 0 ? unitMarginAmount(recipe, unitPrice, costPerUnit) : recipe.customUnitProfit || 0
  const totalSales = unitPrice * yieldAmount
  const netProfitTotal = unitPrice > 0 ? unitProfit * yieldAmount : recipe.netProfit || totalSales - totalCost
  const isFoodCostRecipe = recipe.pricingMethod === "food_cost"
  const fixedCostPerPlate = options.source?.fixedCostPerPlate ?? 0
  const ingredientById = new Map((options.source?.ingredients ?? []).map((i) => [i.id, i]))
  const ingredientOf = (id: string | null | undefined) => (id ? ingredientById.get(id) : undefined)
  // Mismo «Costo %» y margen que la Ficha y el Dashboard (docs/188, docs/237).
  const { foodCostPct, marginPct } = recipePdfFigures(recipe)

  // Una subreceta no se vende sola (docs/98, 2.6): solo su costo de producción y su costo de uso.
  const figures: [string, string][] = isSubRecipe
    ? [
        [labels.costoProduccion, formatCurrency2(totalCost)],
        [labels.costoDeUso, formatCurrency2(costPerUnit)],
      ]
    : [
        [labels.costoUnitario, formatCurrency2(costPerUnit)],
        [labels.precioUnitario, formatCurrency2(unitPrice)],
        [labels.gananciaUnitaria, formatCurrency2(unitProfit)],
        [labels.costoPorcentaje, formatPercent(foodCostPct)],
        [labels.costoProduccion, formatCurrency2(totalCost)],
        [labels.ventaTotal, formatCurrency2(totalSales)],
        [`${labels.gananciaNeta} ${labels.total.toLowerCase()}`, formatCurrency2(netProfitTotal)],
        [labels.margenContribucion, formatPercent(marginPct)],
      ]
  const figureWidth = contentWidth / 4
  const figureRows = Math.ceil(figures.length / 4)
  ctx.drawLine(yPosition, HAIRLINE)
  figures.forEach(([label, value], i) => {
    const x = margin + (i % 4) * figureWidth
    const y = yPosition + Math.floor(i / 4) * 15
    doc.setFont("helvetica", "normal")
    doc.setTextColor(...MUTED)
    fitFontSize(doc, label, figureWidth - 4, 8)
    doc.text(label, x, y + 6)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(...INK)
    fitFontSize(doc, value, figureWidth - 4, 14)
    doc.text(value, x, y + 12)
  })
  yPosition += figureRows * 15 + 2
  ctx.drawLine(yPosition, HAIRLINE)

  if (!isSubRecipe) {
    const methodLabel = isFoodCostRecipe
      ? `${isBarClassification(recipe.classification) ? "Pour Cost" : "Food Cost"} % (${labels.metaObjetivo} ${recipe.targetFoodCostPercent ?? 30}%)`
      : isWhiteLabelPdf(recipe.businessId)
        ? labels.metodoSeisRubrosSinMarca
        : labels.metodoSeisRubros
    const priceOrigin =
      recipe.customUnitPrice !== undefined && recipe.customUnitPrice !== null ? labels.editadoManualmente : labels.calculadoAutomaticamente
    const suggested = suggestedUnitPrice(recipe, costPerUnit, { currencyCode: getCurrentCurrencyCode(), fixedCostPerPlate })
    const suggestedNote =
      suggested > 0 && Math.abs(suggested - unitPrice) > 0.004 ? ` (${labels.precioSugeridoNota.replace("{price}", formatCurrency2(suggested))})` : ""
    doc.setFont("helvetica", "normal")
    doc.setTextColor(...MUTED)
    const priceLine = `${labels.metodoPrecio}: ${methodLabel}   ·   ${labels.origenPrecio}: ${priceOrigin}${suggestedNote}`
    fitFontSize(doc, priceLine, contentWidth, 8, 6)
    doc.text(priceLine, margin, yPosition + 5)
    yPosition += 5
  }
  yPosition += 9

  // ===== AVISOS DE DATOS FUERA DE RANGO =====
  const warnings: string[] = []
  if (!isSubRecipe && totalSales > 0 && totalCost > totalSales) warnings.push(labels.advertenciaCostoSuperaVenta)
  // Misma regla que la Ficha (calculations.yieldSanityWarning, docs/98): solo piezas contables.
  if (recipe.yieldAmount > 0) {
    const maxUnitIngredient = recipe.ingredients.reduce(
      (max, ing) => (ing.unit === "unidad" && ing.quantity > max.quantity ? { name: ing.name, quantity: ing.quantity } : max),
      { name: "", quantity: 0 },
    )
    if (maxUnitIngredient.quantity >= recipe.yieldAmount * 20) {
      warnings.push(
        labels.advertenciaRendimientoBajo
          .replace("{rendimiento}", `${recipe.yieldAmount} ${yieldUnitLabel(recipe)}`)
          .replace("{ingrediente}", sanitizeText(maxUnitIngredient.name))
          .replace("{cantidad}", `${maxUnitIngredient.quantity} ${unitLabel("unidad", maxUnitIngredient.quantity)}`),
      )
    }
  }
  if (warnings.length > 0) {
    const amber: Rgb = [146, 64, 14]
    doc.setFontSize(9)
    doc.setFont("helvetica", "normal")
    const warningLines: string[] = warnings.flatMap((w) => doc.splitTextToSize(w, contentWidth - 5) as string[])
    const height = (warningLines.length + 1) * 4.5
    doc.setDrawColor(217, 119, 6)
    doc.setLineWidth(0.6)
    doc.line(margin, yPosition - 3.5, margin, yPosition - 3.5 + height)
    doc.setTextColor(...amber)
    doc.setFont("helvetica", "bold")
    doc.text(labels.advertenciaTitulo, margin + 4, yPosition)
    doc.setFont("helvetica", "normal")
    warningLines.forEach((line, i) => doc.text(line, margin + 4, yPosition + (i + 1) * 4.5))
    yPosition += height + 6
  }

  // ===== TABLAS: ingredientes, subrecetas y desglose del precio, siempre completas (docs/430) =====
  const lineExtension = (ing: Recipe["ingredients"][number]) => ing.extension || ing.quantity * (ing.unitCost || 0)

  /** Tabla sin cuadrícula ni fondos: líneas finas, encabezado gris y total en negrita. */
  const drawTable = (head: string[], body: string[][], x: number, y: number, width: number, columns: Record<number, { cellWidth: number | "auto"; halign?: "right"; textColor?: Rgb }>) => {
    autoTable(doc, {
      startY: y,
      head: [head],
      body,
      theme: "plain",
      tableWidth: width,
      margin: { left: x, top: margin, bottom: 20 },
      rowPageBreak: "avoid",
      styles: {
        fontSize: 9,
        textColor: INK,
        cellPadding: { top: 1.5, bottom: 1.5, left: 0, right: 2 },
        lineColor: HAIRLINE,
        lineWidth: { bottom: 0.2 },
      },
      headStyles: { fontSize: 8, fontStyle: "normal", textColor: MUTED },
      columnStyles: columns,
      didParseCell: (data) => {
        const column = columns[data.column.index]
        if (column?.halign) data.cell.styles.halign = column.halign
        if (data.column.index === head.length - 1) data.cell.styles.cellPadding = { top: 1.5, bottom: 1.5, left: 0, right: 0 }
        if (data.section === "body" && data.row.index === body.length - 1) {
          data.cell.styles.fontStyle = "bold"
          data.cell.styles.textColor = INK
          data.cell.styles.lineWidth = 0
        }
      },
    })
    return (doc as any).lastAutoTable.finalY as number
  }

  const total = sentenceCase(labels.total)
  /** Pasa de página si no caben `space` mm: un título nunca queda solo al pie. */
  const ensureSpace = (space: number) => {
    if (yPosition + space <= pageHeight - 20) return
    doc.addPage()
    yPosition = margin + 4
  }
  const quantityText = (quantity: number, unit: string) => `${formatMepAmount(quantity)} ${unitLabel(unit, quantity)}`.trim()
  const productionTotal = recipe.ingredients.reduce((sum, ing) => sum + lineExtension(ing), 0)
  const shareOf = (amount: number, whole: number) => (whole > 0 ? `${((amount / whole) * 100).toFixed(1)}%` : "—")

  ensureSpace(30)
  drawSectionTitle(doc, labels.ingredientes, margin, yPosition)
  yPosition = drawTable(
    [labels.ingrediente, labels.categoria, labels.proveedor, labels.cantidad, labels.mermaCol, labels.costo, labels.extension, labels.pctCosto],
    [
      ...recipe.ingredients.map((ing) => {
        const source = ingredientOf(ing.ingredientId)
        const waste = wastePercent(source)
        const note = sanitizeText(ing.notes)
        return [
          note ? `${sanitizeText(ing.name)} (${note})` : sanitizeText(ing.name),
          sentenceCase(categoryLabel(ing.category) || labels.general),
          sanitizeText(source?.supplier) || "—",
          quantityText(ing.quantity, ing.unit),
          waste > 0.05 ? `${waste.toFixed(1)}%` : "—",
          formatCurrency2(ing.unitCost || 0),
          formatCurrency2(lineExtension(ing)),
          shareOf(lineExtension(ing), productionTotal),
        ]
      }),
      [total, "", "", "", "", "", formatCurrency2(productionTotal), shareOf(productionTotal, productionTotal)],
    ],
    margin,
    yPosition + 2,
    contentWidth,
    {
      0: { cellWidth: "auto" },
      1: { cellWidth: 38, textColor: MUTED },
      2: { cellWidth: 36, textColor: MUTED },
      3: { cellWidth: 34, halign: "right" },
      4: { cellWidth: 20, halign: "right", textColor: MUTED },
      5: { cellWidth: 27, halign: "right" },
      6: { cellWidth: 30, halign: "right" },
      7: { cellWidth: 24, halign: "right", textColor: MUTED },
    },
  ) + 10

  // ===== SUBRECETAS POR DENTRO: lo que este plato usa de cada una =====
  const sections = options.source ? subRecipeSections(recipe, options.source.ingredients, options.source.recipes) : []
  sections.forEach((section, i) => {
    ensureSpace(i === 0 ? 44 : 34)
    if (i === 0) {
      drawSectionTitle(doc, labels.subrecetasTitulo, margin, yPosition)
      yPosition += 8
    }
    const name = sanitizeText(section.recipe.name)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(10)
    doc.setTextColor(...INK)
    doc.text(name, margin, yPosition)
    const nameWidth = doc.getTextWidth(name)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(9)
    doc.setTextColor(...MUTED)
    doc.text(
      labels.usaDe
        .replace("{used}", quantityText(section.used, section.unit))
        .replace("{yield}", `${formatMepAmount(section.recipe.yieldAmount)} ${yieldUnitLabel(section.recipe)}`),
      margin + nameWidth + 4,
      yPosition,
    )
    yPosition = drawTable(
      [labels.ingrediente, labels.categoria, labels.cantidad, labels.costo, labels.extension, labels.pctCosto],
      [
        ...section.lines.map((ing) => [
          sanitizeText(ing.name),
          sentenceCase(categoryLabel(ing.category) || labels.general),
          quantityText(ing.quantity, ing.unit),
          formatCurrency2(ing.unitCost || 0),
          formatCurrency2(ing.extension || 0),
          shareOf(ing.extension || 0, section.cost),
        ]),
        [total, "", "", "", formatCurrency2(section.cost), shareOf(section.cost, section.cost)],
      ],
      margin,
      yPosition + 1.5,
      contentWidth,
      {
        0: { cellWidth: "auto" },
        1: { cellWidth: 46, textColor: MUTED },
        2: { cellWidth: 40, halign: "right" },
        3: { cellWidth: 32, halign: "right" },
        4: { cellWidth: 34, halign: "right" },
        5: { cellWidth: 26, halign: "right", textColor: MUTED },
      },
    ) + 9
  })

  // ===== DESGLOSE: del costo al precio, cada línea con lo que es (docs/430) =====
  // Una subreceta no se vende sola: su desglose son sus ingredientes, con su % del costo.
  const breakdown: PriceLine[] = isSubRecipe ? [] : priceLines(recipe, fixedCostPerPlate)
  const breakdownTitle = sentenceCase(labels.desgloseDelPrecio)
  if (breakdown.length > 0) {
    const breakdownSum = breakdown.reduce((sum, line) => sum + line.amount, 0)
    const explain = (line: PriceLine) =>
      labels.explicaPrecio[line.key === "isv" && isFoodCostRecipe && unitPrice > 0 ? "isvPrice" : line.key]
        .replace("{p}", String(Number((line.percent ?? 0).toFixed(2))))
        .replace("{total}", formatCurrency2(totalCost))
        .replace("{yield}", `${formatMepAmount(yieldAmount)} ${yieldUnitLabel(recipe, yieldAmount)}`)
    ensureSpace(Math.min(14 + (breakdown.length + 1) * 6.5, 110))
    drawSectionTitle(doc, breakdownTitle, margin, yPosition)
    yPosition = drawTable(
      [labels.concepto, labels.deQueEs, "%", labels.porUnidad, total],
      [
        ...breakdown.map((line) => [
          labels.lineasPrecio[line.key],
          explain(line),
          shareOf(line.amount, breakdownSum),
          formatCurrency2(line.amount),
          formatCurrency2(line.amount * yieldAmount),
        ]),
        [unitPrice > 0 ? labels.precioUnitario : total, "", shareOf(breakdownSum, breakdownSum), formatCurrency2(breakdownSum), formatCurrency2(breakdownSum * yieldAmount)],
      ],
      margin,
      yPosition + 2,
      contentWidth,
      {
        0: { cellWidth: 68 },
        1: { cellWidth: "auto", textColor: MUTED },
        2: { cellWidth: 22, halign: "right", textColor: MUTED },
        3: { cellWidth: 34, halign: "right" },
        4: { cellWidth: 38, halign: "right" },
      },
    ) + 10
  }

  // ===== GRÁFICAS: desglose (barras) y costo por ingrediente (dona) =====
  // Pedido del dueño: la copia administrativa lleva las dos. Cada una sale solo si compara algo.
  const barData: ChartDatum[] = breakdown
    .filter((line) => line.amount > 0)
    .map((line) => ({ label: labels.lineasPrecio[line.key], value: line.amount, color: COLORS.primary }))
  const ingredientCosts = recipe.ingredients
    .map((ing) => ({ label: sanitizeText(ing.name) || labels.general, value: lineExtension(ing) }))
    .filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value)
  const othersTotal = ingredientCosts.slice(5).reduce((sum, i) => sum + i.value, 0)
  const donutData: ChartDatum[] =
    ingredientCosts.length > 1
      ? [
          ...ingredientCosts.slice(0, 5).map((item, i) => ({ ...item, color: shade(COLORS.primary, SLICE_SHADES[i]) })),
          ...(othersTotal > 0 ? [{ label: labels.otros, value: othersTotal, color: OTHERS_GRAY }] : []),
        ]
      : []
  if (barData.length > 0 || donutData.length > 0) {
    ensureSpace(Math.max(48, 10 + barData.length * 7))
    const halfWidth = contentWidth / 2 - 8
    let chartsEndY = yPosition
    let chartX = margin
    if (barData.length > 0) {
      drawSectionTitle(doc, breakdownTitle, chartX, yPosition)
      chartsEndY = drawBarChart(doc, barData, chartX, yPosition + 9, halfWidth, formatCurrency2)
      chartX = right - halfWidth
    }
    if (donutData.length > 0) {
      drawSectionTitle(doc, labels.composicionCostoPorIngrediente, chartX, yPosition)
      chartsEndY = Math.max(chartsEndY, drawDonutChart(doc, donutData, chartX, yPosition + 9, halfWidth, formatCurrency2))
    }
    yPosition = chartsEndY + 10
  }

  // ===== FOTO DEL PLATO (docs/137) =====
  if (recipe.image && options.includeImage) {
    const photoMaxHeight = 80
    if (yPosition + photoMaxHeight > pageHeight - 20) {
      doc.addPage()
      yPosition = margin
    }
    const drawn = drawImageFit(doc, recipe.image, margin, yPosition, 130, photoMaxHeight, "left")
    if (drawn) yPosition += drawn.height + 10
  }

  yPosition = drawAllergensLine(doc, labels.alergenos, options, margin, yPosition, contentWidth, pageHeight, "helvetica")
  yPosition = drawBeverageServiceLine(doc, labels, recipe, margin, yPosition, contentWidth, pageHeight, "helvetica")

  // En una hoja apaisada la línea completa cuesta de seguir: el texto usa tres cuartos del ancho.
  const textWidth = contentWidth * 0.75
  yPosition = drawProcedure(doc, recipe, margin, yPosition, textWidth, 10)

  drawNotes(doc, recipe, margin, yPosition, textWidth, 10)
}

// ============== EMPLOYEE PDF (PORTRAIT - OPERATIONAL) ==============

function generateEmployeePDF(
  doc: jsPDF,
  recipe: Recipe,
  options: PDFExportOptions,
  ctx: {
    pageWidth: number
    pageHeight: number
    margin: number
    contentWidth: number
    yPosition: number
    checkNewPage: (space: number) => boolean
    drawLine: (y: number, color?: [number, number, number]) => void
  }
) {
  const labels = getPdfLabels()
  const { margin, contentWidth } = ctx
  const ingredientById = new Map((options.source?.ingredients ?? []).map((i) => [i.id, i]))
  const isSubRecipeLine = (ing: Recipe["ingredients"][number]) => Boolean(ing.ingredientId && subRecipeIdOf(ingredientById.get(ing.ingredientId)))

  // Minimalista (pedido del dueño, docs/429): en la cocina se leen cantidades y pasos.
  let yPosition = drawCopyHeader(doc, recipe, options, [`${labels.copiaCocina}  ·  ${formatDate(new Date())}`], margin)
  yPosition = drawRecipeName(doc, recipe, margin, yPosition, contentWidth)

  const metaText = [
    classificationLabel(recipe),
    sanitizeText(recipe.step ? getRecipeStepLabel(recipe.step, getCurrentPdfLanguage()) : ""),
    `${labels.rendimiento} ${recipe.yieldAmount} ${yieldUnitLabel(recipe)}`,
    recipe.servings ? `${labels.porciones} ${recipe.servings}` : "",
  ]
    .filter(Boolean)
    .join("   ·   ")
  doc.setFont("helvetica", "normal")
  fitFontSize(doc, metaText, contentWidth, 10, 7)
  doc.setTextColor(...MUTED)
  doc.text(metaText, margin, yPosition)
  yPosition += 10

  // ===== FOTO (docs/137): hasta el ancho útil × 95 mm, sin deformar =====
  if (recipe.image && options.includeImage) {
    const drawn = drawImageFit(doc, recipe.image, margin, yPosition, contentWidth, 95, "left")
    if (drawn) yPosition += drawn.height + 10
  }

  // ===== INGREDIENTES: cantidad y nombre, sin costos ni encabezado de tabla =====
  if (yPosition > ctx.pageHeight - 40) {
    doc.addPage()
    yPosition = margin + 4
  }
  drawSectionTitle(doc, labels.ingredientes, margin, yPosition)
  autoTable(doc, {
    startY: yPosition + 2.5,
    body: recipe.ingredients.map((ing) => [
      `${formatMepAmount(ing.quantity)} ${unitLabel(ing.unit, ing.quantity)}`.trim(),
      [
        sanitizeText(ing.name),
        // Se marca lo que ya sale preparado de otra ficha, y la nota del ingrediente si tiene (docs/430).
        isSubRecipeLine(ing) ? `· ${labels.subrecetaMarca}` : "",
        sanitizeText(ing.notes) ? `(${sanitizeText(ing.notes)})` : "",
      ]
        .filter(Boolean)
        .join(" "),
    ]),
    theme: "plain",
    styles: {
      fontSize: 11,
      textColor: INK,
      cellPadding: { top: 1.8, bottom: 1.8, left: 0, right: 3 },
      lineColor: HAIRLINE,
      lineWidth: { bottom: 0.2 },
    },
    columnStyles: { 0: { cellWidth: 42, fontStyle: "bold" } },
    rowPageBreak: "avoid",
    margin: { left: margin, right: margin, top: margin, bottom: 20 },
  })
  yPosition = (doc as any).lastAutoTable.finalY + 10

  yPosition = drawAllergensLine(doc, labels.alergenos, options, margin, yPosition, contentWidth, ctx.pageHeight, "helvetica")
  yPosition = drawBeverageServiceLine(doc, labels, recipe, margin, yPosition, contentWidth, ctx.pageHeight, "helvetica")

  yPosition = drawProcedure(doc, recipe, margin, yPosition, contentWidth, 11)
  drawNotes(doc, recipe, margin, yPosition, contentWidth, 11)
}

// ============== NORMAL PDF (PORTRAIT - PRESENTABLE) ==============

function generateNormalPDF(
  doc: jsPDF,
  recipe: Recipe,
  options: PDFExportOptions,
  ctx: {
    pageWidth: number
    pageHeight: number
    margin: number
    contentWidth: number
    yPosition: number
    checkNewPage: (space: number) => boolean
    drawLine: (y: number, color?: [number, number, number]) => void
  }
) {
  const labels = getPdfLabels()
  const { pageWidth, margin, contentWidth } = ctx
  let yPosition = ctx.yPosition

  // ===== HEADER =====
  doc.setFillColor(...COLORS.primary)
  doc.rect(0, 0, pageWidth, 30, "F")

  if (options.businessLogo) {
    drawBusinessLogo(doc, options.businessLogo, margin, 7.5, PDF_LOGO_SIZE, PDF_LOGO_SIZE)
  }

  doc.setFontSize(14)
  doc.setTextColor(...COLORS.white)
  doc.setFont("helvetica", "bold")
  doc.text(sanitizeText(pdfHeaderName(recipe.businessId, options.businessName)), margin + (options.businessLogo ? 18 : 0), 14)

  doc.setFontSize(8)
  doc.setFont("helvetica", "normal")
  doc.text(
    `${labels.creado}: ${formatDate(recipe.metadata?.createdAt || Date.now())}`,
    margin + (options.businessLogo ? 18 : 0),
    20
  )
  doc.text(`${labels.exportado}: ${formatDate(new Date())}`, margin + (options.businessLogo ? 18 : 0), 25)

  // Badge blanco (en vez del color sólido de las otras dos copias, que ya iría sobre un
  // fondo del mismo color primario acá) — mismo criterio de "identificarse de un
  // vistazo" que las copias administrativa/cocina, más una línea explicativa.
  doc.setFontSize(8)
  doc.setFont("helvetica", "bold")
  const clientBadgeWidth = doc.getTextWidth(labels.pdfGeneral) + 8
  doc.setFillColor(...COLORS.white)
  doc.roundedRect(pageWidth - margin - clientBadgeWidth, 5, clientBadgeWidth, 6, 1, 1, "F")
  doc.setTextColor(...COLORS.primary)
  doc.text(labels.pdfGeneral, pageWidth - margin - clientBadgeWidth / 2, 9, { align: "center" })

  doc.setFontSize(7)
  doc.setFont("helvetica", "italic")
  doc.setTextColor(...COLORS.white)
  doc.text(labels.copiaClienteSubtitle, pageWidth - margin, 15, { align: "right" })

  yPosition = 38

  // ===== RECIPE NAME =====
  doc.setFontSize(18)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(...COLORS.primary)
  doc.text(sanitizeText(recipe.name), margin, yPosition)
  yPosition += 7

  doc.setFontSize(11)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(...COLORS.secondary)
  doc.text(`${classificationLabel(recipe)}${recipe.step ? ` | ${sanitizeText(getRecipeStepLabel(recipe.step, getCurrentPdfLanguage()))}` : ""}`, margin, yPosition)
  yPosition += 7

  // ===== YIELD/SERVINGS (Plain text) =====
  doc.setFontSize(10)
  doc.setTextColor(...COLORS.text)
  // BUG CORREGIDO (docs/137): el texto estaba fijo en español.
  doc.text(
    // Las etiquetas ya traen sus dos puntos ("Rendimiento:", "Rendement :", "产量：") — antes salía "Rendimiento::".
    `${labels.rendimiento} ${recipe.yieldAmount} ${yieldUnitLabel(recipe)} | ${labels.porciones} ${recipe.servings}`,
    margin,
    yPosition,
  )
  yPosition += 10

  // ===== FOTO (docs/137): hasta el ancho útil × 95 mm, centrada y sin deformar =====
  if (recipe.image && options.includeImage) {
    const drawn = drawImageFit(doc, recipe.image, margin, yPosition, doc.internal.pageSize.getWidth() - margin * 2, 95, "center")
    if (drawn) yPosition += drawn.height + 8
  }

  // ===== INGREDIENTS TABLE =====
  doc.setFontSize(14)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(...COLORS.darkGray)
  doc.text(labels.ingredientes, margin, yPosition)
  yPosition += 5

  const ingredientRows = recipe.ingredients.map((ing) => [
    sanitizeText(ing.name),
    ing.quantity.toFixed(2),
    unitLabel(ing.unit, ing.quantity),
    sanitizeText(ing.notes) || "",
  ])

  autoTable(doc, {
    startY: yPosition,
    head: [[labels.ingrediente, labels.cantidad, labels.unidad, labels.notas]],
    body: ingredientRows,
    theme: "striped",
    headStyles: {
      fillColor: COLORS.darkGray,
      textColor: COLORS.white,
      fontSize: 9,
      fontStyle: "bold",
      halign: "center",
    },
    bodyStyles: {
      fontSize: 8,
      textColor: COLORS.text,
    },
    margin: { left: margin, right: margin },
  })

  yPosition = (doc as any).lastAutoTable.finalY + 10

  // ===== PROCEDIMIENTO Y OBSERVACIONES (una sola lista numerada) =====
  yPosition = drawAllergensLine(
    doc,
    labels.alergenos,
    options,
    margin,
    yPosition,
    doc.internal.pageSize.getWidth() - margin * 2,
    ctx.pageHeight,
    "helvetica",
  )
  yPosition = drawBeverageServiceLine(doc, labels, recipe, margin, yPosition, doc.internal.pageSize.getWidth() - margin * 2, ctx.pageHeight, "helvetica")
  {
    const allProcedureLines = [...(recipe.procedure || []), ...(recipe.observations || [])].filter((s) =>
      sanitizeText(s),
    )

    if (allProcedureLines.length > 0) {
      if (yPosition > ctx.pageHeight - 40) {
        doc.addPage()
        yPosition = margin
      }

      doc.setFontSize(14)
      doc.setFont("helvetica", "bold")
      doc.setTextColor(...COLORS.darkGray)
      doc.text(`${labels.procedimiento} ${labels.y} ${labels.observaciones}`, margin, yPosition)
      yPosition += 8

      allProcedureLines.forEach((step, index) => {
        const stepText = sanitizeText(step)
        if (yPosition > ctx.pageHeight - 25) {
          doc.addPage()
          yPosition = margin
        }

        doc.setFontSize(9)
        doc.setFont("helvetica", "bold")
        doc.setTextColor(...COLORS.secondary)
        doc.text(`${index + 1}.`, margin, yPosition)

        doc.setFont("helvetica", "normal")
        doc.setTextColor(...COLORS.text)
        const lines = doc.splitTextToSize(stepText, contentWidth - 10)
        doc.text(lines, margin + 15, yPosition)
        yPosition += lines.length * 4.5 + 3
      })
    }
  }

  // Sin precio de venta ni costos: este PDF se redefinio como "Ficha Rapida", pensada
  // para compartir hacia afuera (un proveedor, un socio) sin exponer informacion
  // financiera del negocio — antes mostraba el precio de venta (ver docs/98/99, ya
  // se habia quitado para subrecetas; ahora se quita para cualquier receta, no solo
  // esas, porque ese es el nuevo proposito del tipo, no una excepcion puntual).

  // ===== NOTES =====
  if (recipe.notes && options.includeNotes) {
    yPosition += 10
    if (yPosition > ctx.pageHeight - 25) {
      doc.addPage()
      yPosition = margin
    }

    doc.setFontSize(11)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(...COLORS.darkGray)
    doc.text(labels.notasAdicionales, margin, yPosition)
    yPosition += 5

    doc.setFont("helvetica", "normal")
    doc.setFontSize(9)
    doc.setTextColor(...COLORS.text)
    const notesLines = doc.splitTextToSize(sanitizeText(recipe.notes), contentWidth)
    doc.text(notesLines, margin, yPosition)
  }
}

// ============== FILENAME & DOWNLOAD ==============

export function generatePDFFilename(recipe: Recipe, type: PDFExportType): string {
  const typePrefix = type === "administrative" ? "ADM" : type === "employee" ? "EMP" : "GEN"
  const recipeName = safeFilePart(sanitizeText(recipe.name), "receta")
  const version = recipe.metadata?.version || 1
  const date = new Date()
  const dateStr = fileDate(date)
  const timeStr = date.toTimeString().slice(0, 5).replace(":", "")

  return `${typePrefix}_${recipeName}_v${version}_${dateStr}_${timeStr}.pdf`
}

export function downloadRecipePDF(savedRecipe: Recipe, options: PDFExportOptions): void {
  try {
    // Líneas y totales con los precios actuales, de una sola fuente (docs/384): antes la tabla
    // podía traer el costo viejo de las líneas y las cifras el total nuevo.
    const ingredients = getIngredients(savedRecipe.businessId ?? null)
    const recipe = withCurrentLineCosts(savedRecipe, new Map(ingredients.map((i) => [i.id, i])))
    const doc = generateRecipePDF(recipe, {
      ...options,
      source: {
        ingredients,
        recipes: getRecipes(savedRecipe.businessId ?? null),
        fixedCostPerPlate: fixedCostPerPlateOf(savedRecipe.businessId ? getBusinessById(savedRecipe.businessId) : null),
      },
    })
    const filename = generatePDFFilename(recipe, options.type)
    doc.save(filename)
    recordPdfExport("recipe", recipe.businessId, { name: recipe.name, variant: options.type })
    trackEvent("first_pdf_exported")
  } catch (error) {
    console.error("Error generating PDF:", error)
    throw new Error("No se pudo generar el PDF")
  }
}
