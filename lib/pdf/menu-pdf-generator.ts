import { jsPDF } from "jspdf"
import { pdfClientFooter, pdfFooterPrefix, pdfHeaderName, pdfMenuFont } from "./pdf-branding"
import autoTable from "jspdf-autotable"
import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import { formatCurrency } from "@/lib/utils/consolidated-utils"
import { getCurrentPdfLanguage, getPdfLabels } from "@/lib/i18n/pdf-labels"
import { getRecipeStepLabel } from "@/lib/recipe-step-labels"
import { getBusinessThemeRgb, BRAND_ORANGE_RGB, getBusinessThemeTintRgb } from "@/lib/theme-colors"
import { drawBusinessLogo } from "./pdf-logo"
import { drawImageFit } from "./pdf-image"
import { formatDate } from "@/lib/date-format"
import { menuMarginSummary } from "@/lib/menu-cost"
import { drawDishLegend, drawDishTags, type IconPngs } from "./dish-tags-pdf"
import type { DishLabelMode, DishTag } from "@/lib/dish-tags"

// PDF de Menus — dos variantes con objetivos deliberadamente opuestos, no solo dos
// temas de color sobre la misma plantilla (pedido explicito: "toma libertad creativa"):
//
// - "cliente": la carta que ve el comensal. Nada de datos internos — ni costo, ni
//   margen, ni "COPIA INTERNA". Tipografia serif, mucho espacio en blanco, sin tablas
//   ni cuadricula — el objetivo es que se sienta impresa por un restaurante, no
//   exportada por un sistema de costeo.
// - "interno": para el dueño/administrador. Ademas de la tabla de costo/precio/margen
//   por plato que ya existia, ahora suma una lectura visual (barras de margen por
//   plato, pastel de composicion del precio total) — mientras mas informacion mejor,
//   es material de trabajo, no algo que vaya a la mesa.

function sanitizeText(input: string | undefined | null): string {
  const value = input == null ? "" : input
  let result = ""
  for (const char of value) {
    const code = char.codePointAt(0) as number
    if (code >= 0x1f300 && code <= 0x1faff) continue
    if (code >= 0x2600 && code <= 0x26ff) continue
    if (code >= 0x2700 && code <= 0x27bf) continue
    if (code <= 0x1f || code === 0x7f) continue
    result += char
  }
  return result.replace(/\s+/g, " ").trim()
}

const COLORS = {
  primary: BRAND_ORANGE_RGB,
  secondary: [100, 100, 100] as [number, number, number],
  text: [40, 40, 40] as [number, number, number],
  lightGray: [245, 245, 245] as [number, number, number],
  darkGray: [60, 60, 60] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  tableHeader: [51, 51, 51] as [number, number, number],
  tableBorder: [200, 200, 200] as [number, number, number],
}

const CHART_COLORS: [number, number, number][] = [
  BRAND_ORANGE_RGB,
  [220, 38, 38],
  [21, 128, 61],
  [217, 119, 6],
  [124, 58, 237],
  [8, 145, 178],
  [190, 24, 93],
  [107, 114, 128],
]

interface ChartDatum {
  label: string
  value: number
  color: [number, number, number]
}

/**
 * BUG CORREGIDO (hallazgo de uso real, mismo problema en lib/pdf/recipe-pdf-generator.ts):
 * usado para que el valor de una barra/leyenda nunca se salga del ancho que tiene
 * disponible — reduce el tamano de fuente (sin truncar el numero) hasta que quepa.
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

function drawBarChart(
  doc: jsPDF,
  data: ChartDatum[],
  x: number,
  y: number,
  width: number,
  formatValue: (n: number) => string,
): number {
  const labelWidth = width * 0.34
  const barAreaX = x + labelWidth
  const barAreaWidth = width * 0.46
  const barHeight = 4.2
  const gap = 2.6
  const maxValue = Math.max(...data.map((d) => Math.abs(d.value)), 0.01)

  let currentY = y
  data.forEach((d) => {
    const barWidth = Math.max(0.5, (Math.abs(d.value) / maxValue) * barAreaWidth)

    doc.setFontSize(7)
    doc.setFont("helvetica", "normal")
    doc.setTextColor(...COLORS.text)
    // BUG CORREGIDO: `maxWidth` en jsPDF envuelve el texto en varias lineas en vez de
    // truncarlo — una etiqueta larga desbordaba el alto de esta fila y quedaba montada
    // sobre la barra siguiente. Se trunca con "…" en una sola linea en su lugar.
    let barLabel = d.label
    const labelMaxWidth = labelWidth - 2
    if (doc.getTextWidth(barLabel) > labelMaxWidth) {
      while (barLabel.length > 1 && doc.getTextWidth(barLabel + "…") > labelMaxWidth) {
        barLabel = barLabel.slice(0, -1)
      }
      barLabel = barLabel.trimEnd() + "…"
    }
    doc.text(barLabel, x, currentY + barHeight - 1)

    doc.setFillColor(...COLORS.lightGray)
    doc.rect(barAreaX, currentY, barAreaWidth, barHeight, "F")
    doc.setFillColor(...d.color)
    doc.rect(barAreaX, currentY, barWidth, barHeight, "F")

    doc.setFont("helvetica", "bold")
    doc.setTextColor(...COLORS.darkGray)
    const barValueText = formatValue(d.value)
    const barValueMaxWidth = width - labelWidth - barAreaWidth - 5
    fitFontSize(doc, barValueText, barValueMaxWidth, 7)
    doc.text(barValueText, barAreaX + barAreaWidth + 3, currentY + barHeight - 1)
    doc.setFontSize(7)

    currentY += barHeight + gap
  })

  return currentY
}

function drawPieSlice(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  color: [number, number, number],
) {
  doc.setFillColor(...color)
  const sliceAngle = endAngle - startAngle
  const steps = Math.max(1, Math.ceil(sliceAngle / (Math.PI / 18)))
  for (let i = 0; i < steps; i++) {
    const a1 = startAngle + (sliceAngle * i) / steps
    const a2 = startAngle + (sliceAngle * (i + 1)) / steps
    doc.triangle(
      cx,
      cy,
      cx + Math.cos(a1) * radius,
      cy + Math.sin(a1) * radius,
      cx + Math.cos(a2) * radius,
      cy + Math.sin(a2) * radius,
      "F",
    )
  }
}

function drawPieChart(
  doc: jsPDF,
  data: ChartDatum[],
  cx: number,
  cy: number,
  radius: number,
  legendX: number,
  legendY: number,
  legendWidth: number,
  formatValue: (n: number) => string,
): number {
  const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0) || 1
  let angle = -Math.PI / 2

  data.forEach((d) => {
    const value = Math.max(0, d.value)
    const slice = (value / total) * Math.PI * 2
    if (slice > 0.001) {
      drawPieSlice(doc, cx, cy, radius, angle, angle + slice, d.color)
      angle += slice
    }
  })

  doc.setDrawColor(...COLORS.white)
  doc.setLineWidth(0.6)
  doc.circle(cx, cy, radius, "S")

  // BUG CORREGIDO (hallazgo de uso real, mismo problema en lib/pdf/recipe-pdf-generator.ts):
  // el valor se dibujaba siempre a legendX + 58, un offset fijo mas ancho de lo que en
  // realidad queda disponible junto al pastel — con una etiqueta larga o un porcentaje
  // de 2 digitos, el texto del monto quedaba montado encima de la etiqueta. Ahora el
  // monto se ancla al borde derecho real de la leyenda y la etiqueta se trunca con "…"
  // para dejarle siempre el espacio que necesita.
  let legendCurrentY = legendY
  data.forEach((d) => {
    const value = Math.max(0, d.value)
    const pct = (value / total) * 100
    doc.setFillColor(...d.color)
    doc.rect(legendX, legendCurrentY - 2.5, 3, 3, "F")

    doc.setFontSize(7)
    doc.setFont("helvetica", "bold")
    const valueText = formatValue(value)
    const valueWidth = doc.getTextWidth(valueText)

    doc.setFont("helvetica", "normal")
    const labelGap = 3
    const labelMaxWidth = Math.max(10, legendWidth - 5 - valueWidth - labelGap)
    let labelText = `${d.label} (${pct.toFixed(1)}%)`
    if (doc.getTextWidth(labelText) > labelMaxWidth) {
      while (labelText.length > 1 && doc.getTextWidth(labelText + "…") > labelMaxWidth) {
        labelText = labelText.slice(0, -1)
      }
      labelText = labelText.trimEnd() + "…"
    }
    doc.setTextColor(...COLORS.text)
    doc.text(labelText, legendX + 5, legendCurrentY)

    doc.setFont("helvetica", "bold")
    doc.text(valueText, legendX + legendWidth - valueWidth, legendCurrentY)

    legendCurrentY += 4.6
  })

  return legendCurrentY
}

export type MenuPDFType = "cliente" | "interno"

export interface MenuPDFOptions {
  type: MenuPDFType
  businessName?: string
  // Se dibuja en las dos copias (docs/137 — antes solo en la "interno"). La copia
  // "cliente" sigue en naranja de marca fijo (docs/36).
  businessLogo?: string
  // Alérgenos ya traducidos por receta (lib/allergens.ts, docs/137). En la carta del
  // cliente van en una línea pequeña bajo cada plato.
  allergensByRecipeId?: Record<string, string[]>
  // Etiquetas de cada plato (docs/324): reemplazan la línea de alérgenos en la carta.
  dishTagsByRecipeId?: Record<string, DishTag[]>
  dishLabelMode?: DishLabelMode
  dishIcons?: IconPngs
  /** Título de la leyenda al final de la carta cuando se exporta solo con íconos. */
  dishLegendTitle?: string
}

export function generateMenuPDF(menu: Menu, recipes: Recipe[], options: MenuPDFOptions): jsPDF {
  // Las dos copias usan el color del negocio (docs/251; antes la carta era siempre naranja).
  COLORS.primary = getBusinessThemeRgb(menu.businessId)
  CHART_COLORS[0] = COLORS.primary

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  const recipeById = new Map(recipes.map((r) => [r.id, r]))
  const sortedSteps = [...menu.steps].sort((a, b) => a.order - b.order)

  if (options.type === "interno") {
    generateInternalMenuPDF(doc, menu, recipeById, sortedSteps, options)
  } else {
    generateClientMenuPDF(doc, menu, recipeById, sortedSteps, options)
  }

  return doc
}

// ============== CARTA DE CLIENTE (minimalista, elegante) ==============

function generateClientMenuPDF(
  doc: jsPDF,
  menu: Menu,
  recipeById: Map<string, Recipe>,
  sortedSteps: Menu["steps"],
  options: MenuPDFOptions,
) {
  const labels = getPdfLabels()
  // Tipografía elegida en Configuración → Apariencia → Tus PDF (docs/251).
  const font = pdfMenuFont(menu.businessId)
  const frame = getBusinessThemeTintRgb(menu.businessId, 0.45)
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 24
  const contentWidth = pageWidth - 2 * margin
  let yPosition = margin

  const checkNewPage = (requiredSpace: number) => {
    if (yPosition + requiredSpace > pageHeight - 22) {
      doc.addPage()
      drawClientPageFrame()
      yPosition = margin + 6
    }
  }

  // Marco fino a todo el borde de la pagina — el detalle que hace que se sienta
  // impresa como una carta, no como un reporte.
  const drawClientPageFrame = () => {
    doc.setDrawColor(...frame)
    doc.setLineWidth(0.3)
    doc.rect(8, 8, pageWidth - 16, pageHeight - 16, "S")
  }
  drawClientPageFrame()

  // Logo del negocio centrado arriba (docs/137, pedido del dueño: todos los PDF llevan el
  // logo que el usuario agregó en su negocio). Antes la carta del cliente no lo mostraba.
  if (options.businessLogo) {
    const drawn = drawImageFit(doc, options.businessLogo, margin, yPosition - 4, contentWidth, 22, "center")
    if (drawn) yPosition += drawn.height + 2
  }
  doc.setFont(font, "italic")
  doc.setFontSize(9)
  doc.setTextColor(...COLORS.secondary)
  doc.text(sanitizeText(pdfHeaderName(menu.businessId, options.businessName)), pageWidth / 2, yPosition, { align: "center" })
  yPosition += 12

  doc.setFont(font, "bold")
  doc.setFontSize(26)
  doc.setTextColor(...COLORS.text)
  doc.text(sanitizeText(menu.name) || labels.menuSinNombre, pageWidth / 2, yPosition, { align: "center" })
  yPosition += 3

  const subtitleParts = [
    sanitizeText(menu.menuType),
    menu.serviceDate ? formatDate(menu.serviceDate + "T00:00:00") : "",
  ].filter(Boolean)
  if (subtitleParts.length > 0) {
    yPosition += 6
    doc.setFont(font, "italic")
    doc.setFontSize(10)
    doc.setTextColor(...COLORS.secondary)
    doc.text(subtitleParts.join("  ·  "), pageWidth / 2, yPosition, { align: "center" })
  }

  yPosition += 6
  doc.setDrawColor(...frame)
  doc.setLineWidth(0.3)
  doc.line(pageWidth / 2 - 22, yPosition, pageWidth / 2 + 22, yPosition)
  yPosition += 16

  for (const step of sortedSteps) {
    const stepItems = menu.items.filter((item) => item.stepId === step.id && item.enabled)
    if (stepItems.length === 0) continue

    checkNewPage(16 + stepItems.length * 10)

    // Encabezado de tiempo: mayusculas espaciadas entre dos lineas finas, como en una
    // carta real — nada de fondos ni cajas.
    const stepLabel = sanitizeText(getRecipeStepLabel(step.name, getCurrentPdfLanguage())).toUpperCase()
    doc.setFont(font, "bold")
    doc.setFontSize(12)
    doc.setTextColor(...COLORS.text)
    // BUG CORREGIDO (hallazgo de auditoria externa, ver docs/98/99): el tracking
    // unia cada caracter con dos espacios Unicode "hair space" (U+200A) invisibles.
    // Las fuentes base de jsPDF (Times/Helvetica) no soportan ese caracter fuera de
    // WinAnsi, asi que se renderizaba como texto roto/mal compuesto ("ENTRADA" se
    // veia corrupto). charSpace (nativo de jsPDF, en unidades del documento) separa
    // las letras de verdad via el operador Tc del PDF, sin depender de ningun glifo
    // especial. El centrado se calcula a mano para no depender de que jsPDF sume el
    // charSpace al centrar con align:"center".
    // AJUSTE (feedback de uso real, prueba con carta "almuerzo"): 1mm de charSpace
    // en un encabezado de 12pt separaba tanto las letras que se leia como "E N T R A
    // D A" — forzado, no elegante. Se reduce a un tracking sutil (tipico de
    // encabezados en mayuscula de cartas impresas) que sigue distinguiendo el
    // encabezado del cuerpo sin que cada letra se lea aislada.
    const stepLabelCharSpace = 0.35
    const stepLabelWidth = doc.getTextWidth(stepLabel) + stepLabelCharSpace * Math.max(0, stepLabel.length - 1)
    doc.text(stepLabel, pageWidth / 2 - stepLabelWidth / 2, yPosition, { charSpace: stepLabelCharSpace })
    const lineY = yPosition - 1.5
    const lineGap = stepLabelWidth / 2 + 6
    doc.setLineWidth(0.25)
    doc.line(margin, lineY, pageWidth / 2 - lineGap, lineY)
    doc.line(pageWidth / 2 + lineGap, lineY, pageWidth - margin, lineY)
    yPosition += 10

    for (const item of stepItems) {
      checkNewPage(12)
      const recipe = recipeById.get(item.recipeId)
      const price = item.priceOverride ?? recipe?.unitPrice ?? 0
      const name = sanitizeText(item.label) || sanitizeText(recipe?.name) || "-"

      doc.setFont(font, "normal")
      doc.setFontSize(12)
      doc.setTextColor(...COLORS.text)
      doc.text(name, margin, yPosition)

      const priceText = formatCurrency(price)
      doc.setFont(font, "bold")
      doc.text(priceText, pageWidth - margin, yPosition, { align: "right" })

      const nameWidth = doc.getTextWidth(name)
      const priceWidth = doc.getTextWidth(priceText)
      const dotsStartX = margin + nameWidth + 3
      const dotsEndX = pageWidth - margin - priceWidth - 3
      if (dotsEndX > dotsStartX) {
        doc.setDrawColor(...COLORS.tableBorder)
        doc.setLineDashPattern([0.4, 1.4], 0)
        doc.line(dotsStartX, yPosition - 1.2, dotsEndX, yPosition - 1.2)
        doc.setLineDashPattern([], 0)
      }

      const tags = options.dishTagsByRecipeId?.[item.recipeId]
      const allergens = options.allergensByRecipeId?.[item.recipeId] ?? []
      if (tags && tags.length > 0 && options.dishLabelMode !== "none") {
        yPosition = drawDishTags(doc, tags, margin, yPosition + 4.5, contentWidth, {
          mode: options.dishLabelMode ?? "both",
          icons: options.dishIcons ?? {},
          font,
          fontSize: 8.5,
          allergensLabel: `${labels.alergenos}:`,
          pageHeight,
          textRgb: COLORS.secondary as [number, number, number],
        }) + 3
      } else if (tags) {
        yPosition += 10
      } else if (allergens.length > 0) {
        yPosition += 4.5
        doc.setFont(font, "italic")
        doc.setFontSize(8.5)
        doc.setTextColor(...COLORS.secondary)
        doc.text(`${labels.alergenos}: ${allergens.join(", ")}`, margin, yPosition, { maxWidth: contentWidth })
        yPosition += 7
      } else {
        yPosition += 10
      }
    }
    yPosition += 6
  }

  // Solo íconos: leyenda al final para que el cliente sepa qué significa cada uno (docs/324).
  if (options.dishLabelMode === "icons" && options.dishTagsByRecipeId) {
    const used = menu.items.filter((it) => it.enabled).flatMap((it) => options.dishTagsByRecipeId?.[it.recipeId] ?? [])
    yPosition = drawDishLegend(doc, used, options.dishLegendTitle ?? "", margin, yPosition + 4, contentWidth, {
      mode: "icons",
      icons: options.dishIcons ?? {},
      font,
      fontSize: 8,
      pageHeight,
      textRgb: COLORS.secondary as [number, number, number],
    })
  }

  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setFont(font, "italic")
    doc.setFontSize(7.5)
    doc.setTextColor(...COLORS.secondary)
    doc.text(sanitizeText(pdfClientFooter(menu.businessId, options.businessName)), pageWidth / 2, pageHeight - 12, { align: "center" })
  }
}

// ============== COPIA INTERNA (costo, precio, margen + graficos) ==============

function generateInternalMenuPDF(
  doc: jsPDF,
  menu: Menu,
  recipeById: Map<string, Recipe>,
  sortedSteps: Menu["steps"],
  options: MenuPDFOptions,
) {
  const labels = getPdfLabels()
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 15
  const contentWidth = pageWidth - 2 * margin
  let yPosition = margin

  const checkNewPage = (requiredSpace: number) => {
    if (yPosition + requiredSpace > pageHeight - 20) {
      doc.addPage()
      yPosition = margin
    }
  }

  doc.setFillColor(...COLORS.primary)
  doc.rect(0, 0, pageWidth, 30, "F")

  if (options.businessLogo) {
    drawBusinessLogo(doc, options.businessLogo, margin, 3, 15, 15)
  }
  const headerTextX = margin + (options.businessLogo ? 18 : 0)

  doc.setFontSize(9)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(...COLORS.white)
  doc.text(sanitizeText(pdfHeaderName(menu.businessId, options.businessName)), headerTextX, 10)

  doc.setFillColor(185, 28, 28)
  doc.rect(pageWidth - margin - 48, 4, 48, 6, "F")
  doc.setFontSize(7)
  doc.setFont("helvetica", "bold")
  doc.text(labels.copiaInterna, pageWidth - margin - 24, 8, { align: "center" })
  doc.setTextColor(...COLORS.white)

  doc.setFontSize(20)
  doc.setFont("helvetica", "bold")
  doc.text(sanitizeText(menu.name) || labels.menuSinNombre, pageWidth / 2, 20, { align: "center" })

  doc.setFontSize(9)
  doc.setFont("helvetica", "normal")
  const subtitleParts = [
    sanitizeText(menu.menuType),
    menu.serviceDate ? formatDate(menu.serviceDate + "T00:00:00") : "",
  ].filter(Boolean)
  if (subtitleParts.length > 0) {
    doc.text(subtitleParts.join(" - "), pageWidth / 2, 26, { align: "center" })
  }

  yPosition = 40

  // Margen como en la Ficha y totales con el peso de «elige uno» (docs/386).
  const summary = menuMarginSummary(menu, [...recipeById.values()])
  const byItem = new Map(summary.items.map((i) => [i.itemId, i]))
  let totalItems = 0
  const dishStats: { name: string; cost: number; price: number; marginPct: number }[] = []

  for (const step of sortedSteps) {
    const stepItems = menu.items.filter((item) => item.stepId === step.id && item.enabled)
    if (stepItems.length === 0) continue

    checkNewPage(20)

    doc.setFillColor(...COLORS.lightGray)
    doc.rect(margin, yPosition, contentWidth, 8, "F")
    doc.setFontSize(11)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(...COLORS.darkGray)
    doc.text(sanitizeText(getRecipeStepLabel(step.name, getCurrentPdfLanguage())).toUpperCase(), margin + 3, yPosition + 5.5)
    yPosition += 12

    const rows = stepItems.map((item) => {
      const recipe = recipeById.get(item.recipeId)
      const m = byItem.get(item.id)
      const price = m?.price ?? 0
      const cost = m?.cost ?? 0
      const marginPct = m?.marginPercent ?? 0
      const name = sanitizeText(item.label) || sanitizeText(recipe?.name) || "-"
      totalItems += 1
      dishStats.push({ name, cost, price, marginPct })
      return [name, formatCurrency(cost), formatCurrency(price), `${marginPct.toFixed(1)}%`]
    })

    autoTable(doc, {
      startY: yPosition,
      head: [[labels.platoColumna, labels.costo, labels.precioColumna, labels.margenColumna]],
      body: rows,
      theme: "grid",
      margin: { left: margin, right: margin },
      headStyles: { fillColor: COLORS.tableHeader, textColor: COLORS.white, fontSize: 8, fontStyle: "bold" },
      bodyStyles: { fontSize: 8, textColor: COLORS.text },
      columnStyles: {
        0: { cellWidth: "auto" },
        1: { cellWidth: 25, halign: "right" },
        2: { cellWidth: 25, halign: "right" },
        3: { cellWidth: 22, halign: "right" },
      },
    })
    yPosition = (doc as any).lastAutoTable.finalY + 8
  }

  if (totalItems > 0) {
    checkNewPage(25)
    doc.setDrawColor(...COLORS.tableBorder)
    doc.setLineWidth(0.3)
    doc.line(margin, yPosition, pageWidth - margin, yPosition)
    yPosition += 6

    const overallMargin = summary.marginPercent
    const totalCost = summary.cost
    const totalPrice = summary.price

    doc.setFillColor(...COLORS.lightGray)
    doc.rect(margin, yPosition, contentWidth, 18, "F")
    doc.setFontSize(9)
    doc.setFont("helvetica", "normal")
    doc.setTextColor(...COLORS.darkGray)
    doc.text(// Platos que recibe el cliente: un paso «elige uno» cuenta como uno (docs/386).
      labels.costoTotalMenu.replace("{n}", String(Math.round(summary.items.reduce((s, i) => s + i.share, 0)))), margin + 3, yPosition + 6)
    doc.text(labels.precioTotalMenu, margin + 3, yPosition + 12)

    doc.setFont("helvetica", "bold")
    doc.text(formatCurrency(totalCost), pageWidth - margin - 45, yPosition + 6, { align: "right" })
    doc.text(formatCurrency(totalPrice), pageWidth - margin - 45, yPosition + 12, { align: "right" })

    doc.setFontSize(11)
    doc.setTextColor(...COLORS.primary)
    doc.text(`${labels.margenColumna}: ${overallMargin.toFixed(1)}%`, pageWidth - margin - 3, yPosition + 9, { align: "right" })

    yPosition += 26

    // ===== GRAFICOS: margen por plato (barras) + composicion del precio total (pastel) =====
    // Pedido explicito: los PDFs internos/administrativos deben llevar la mayor cantidad
    // de informacion, con estadisticas de barra y pastel.
    const chartsHeight = 60
    checkNewPage(chartsHeight + 10)

    doc.setFontSize(10)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(...COLORS.darkGray)
    doc.text(labels.distribucionVisual, margin, yPosition)
    yPosition += 6

    const chartsTop = yPosition
    const halfWidth = contentWidth / 2 - 4

    doc.setFontSize(8)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(...COLORS.secondary)
    doc.text(labels.margenPorPlato, margin, chartsTop)
    const barData: ChartDatum[] = dishStats
      .slice(0, 8)
      .map((d, i) => ({ label: d.name, value: d.marginPct, color: CHART_COLORS[i % CHART_COLORS.length] }))
    const barsEndY = drawBarChart(doc, barData, margin, chartsTop + 4, halfWidth, (n) => `${n.toFixed(1)}%`)

    const sortedByPrice = [...dishStats].sort((a, b) => b.price - a.price)
    const topDishes = sortedByPrice.slice(0, 5)
    const otherTotal = sortedByPrice.slice(5).reduce((sum, d) => sum + d.price, 0)
    const pieData: ChartDatum[] = topDishes.map((d, i) => ({
      label: d.name,
      value: d.price,
      color: CHART_COLORS[i % CHART_COLORS.length],
    }))
    if (otherTotal > 0) {
      pieData.push({ label: labels.otros, value: otherTotal, color: CHART_COLORS[CHART_COLORS.length - 1] })
    }

    // Con un solo plato (o un solo plato con precio) el "pastel" es un circulo
    // completo de un solo color — no compara nada, asi que se omite en vez de
    // imprimir un grafico sin informacion (mismo criterio que recipe-pdf-generator).
    const pieColX = margin + halfWidth + 8
    let pieEndY = chartsTop
    if (pieData.length > 1) {
      doc.setFontSize(8)
      doc.setFont("helvetica", "bold")
      doc.setTextColor(...COLORS.secondary)
      doc.text(labels.composicionPrecioTotalPorPlato, pieColX, chartsTop)

      const pieRadius = 15
      const pieCx = pieColX + pieRadius + 2
      const pieCy = chartsTop + 6 + pieRadius
      const pieLegendX = pieCx + pieRadius + 8
      const pieLegendWidth = margin + contentWidth - pieLegendX
      pieEndY = drawPieChart(doc, pieData, pieCx, pieCy, pieRadius, pieLegendX, chartsTop + 8, pieLegendWidth, (n) =>
        formatCurrency(n),
      )
    }

    yPosition = Math.max(barsEndY, pieEndY, chartsTop + chartsHeight) + 6
  }

  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(...COLORS.secondary)
    doc.text(`${pdfFooterPrefix(menu.businessId)}${i} / ${totalPages}`, pageWidth / 2, pageHeight - 8, { align: "center" })
  }
}
