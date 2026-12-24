import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { drawPdfHeader, PDF_CONTENT_TOP } from "./pdf-header"
import { pdfColors } from "./pdf-colors"
import { pdfFooterPrefix, pdfHeaderName } from "./pdf-branding"
import { safeFilePart } from "./pdf-filename"
import { getPdfLabels } from "@/lib/i18n/pdf-labels"
import { fileDate, formatDateTime } from "@/lib/date-format"
import { recordPdfExport } from "./track-export"
import type { ReportTable } from "@/lib/report-export"

export interface ReportPdfOptions {
  businessId: string
  businessName?: string
  businessLogo?: string
  title: string
  rangeLabel: string
  emptyLabel: string
  currency: string
  selectionLabel: string
}

/** Reportes personalizados: tablas paginadas, mismo encabezado, pie y color de negocio que los otros PDF. */
export function generateReportPDF(tables: ReportTable[], options: ReportPdfOptions): jsPDF {
  if (!tables.length) throw new Error("empty-report")
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  const theme = pdfColors(options.businessId)
  const labels = getPdfLabels()
  const margin = 14
  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()
  let y = PDF_CONTENT_TOP
  const usable = width - margin * 2
  const bottom = height - 19
  function pageRoom(space: number) {
    if (y + space <= bottom) return
    doc.addPage()
    y = PDF_CONTENT_TOP
  }
  // First page: prominently identify dates and selected sections, as approved.
  doc.setFont("helvetica", "bold")
  doc.setFontSize(18)
  doc.setTextColor(32, 32, 32)
  const dateLines = doc.splitTextToSize(options.rangeLabel, usable)
  doc.text(dateLines, margin, y + 6)
  y += dateLines.length * 7 + 4
  doc.setFont("helvetica", "normal")
  doc.setFontSize(9)
  doc.setTextColor(95, 95, 95)
  const selection = doc.splitTextToSize(options.selectionLabel + ": " + [...new Set(tables.map((t) => t.title))].join(" / "), usable)
  doc.text(selection, margin, y)
  y += selection.length * 4 + 8


  for (const table of tables) {
    // Deja espacio para título, nota, cabecera y una línea, para no dejar encabezados huérfanos.
    pageRoom(38)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(12)
    doc.setTextColor(...theme.ink)
    const heading = doc.splitTextToSize(table.title, width - margin * 2)
    doc.text(heading, margin, y + 4)
    y += heading.length * 5 + 2
    if (table.note) {
      doc.setFont("helvetica", "normal")
      doc.setFontSize(8)
      doc.setTextColor(95, 95, 95)
      const note = doc.splitTextToSize(table.note, width - margin * 2)
      doc.text(note, margin, y + 2)
      y += note.length * 3.5 + 3
    }
    if (table.highlights?.length) {
      // Four compact KPI tiles, using the same linked-cost analytics as the table.
      // Wrap long translations and amounts; no clipping or tiny compressed text.
      const gap = 3
      const tileWidth = (usable - gap * 3) / 4
      const tiles = table.highlights.map((m) => {
        doc.setFont("helvetica", "normal")
        doc.setFontSize(8)
        const label = doc.splitTextToSize(m.label, tileWidth - 5)
        doc.setFont("helvetica", "bold")
        doc.setFontSize(12)
        const amount = doc.splitTextToSize(m.value, tileWidth - 5)
        return { label, amount }
      })
      const tileHeight = Math.max(20, ...tiles.map((m) => m.label.length * 3.5 + m.amount.length * 5 + 7))
      pageRoom(tileHeight + 4)
      tiles.forEach((m, i) => {
        const x = margin + i * (tileWidth + gap)
        doc.setFillColor(...(i === 3 ? theme.tint : [245,245,245] as [number,number,number]))
        doc.roundedRect(x, y, tileWidth, tileHeight, 1, 1, "F")
        doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(95,95,95)
        doc.text(m.label, x + 2.5, y + 4)
        doc.setFont("helvetica", "bold"); doc.setFontSize(12)
        doc.setTextColor(...(i === 3 ? theme.ink : [32,32,32] as [number,number,number]))
        doc.text(m.amount, x + 2.5, y + 6 + m.label.length * 3.5)
      })
      y += tileHeight + 6
    }
    if (table.chart?.length) {
      const max = Math.max(...table.chart.map((p) => p.amount))
      if (max > 0) {
        doc.setFont("helvetica", "normal"); doc.setFontSize(8)
        const prepared = table.chart.map((p) => ({
          ...p,
          labelLines: doc.splitTextToSize(p.label, 46),
          amountLines: doc.splitTextToSize(p.display, 43),
        }))
        const chartHeight = prepared.reduce((n, p) => n + Math.max(9, p.labelLines.length * 3.5 + 3, p.amountLines.length * 3.5 + 3), 0)
        pageRoom(chartHeight + 3)
        for (const p of prepared) {
          const h = Math.max(9, p.labelLines.length * 3.5 + 3, p.amountLines.length * 3.5 + 3)
          doc.setTextColor(45,45,45)
          doc.text(p.labelLines, margin, y + 3.5)
          doc.setFillColor(...theme.fill)
          if (p.amount > 0) doc.roundedRect(margin + 49, y + 1, (usable - 98) * p.amount / max, 5, 0.6, 0.6, "F")
          doc.text(p.amountLines, width - margin, y + 3.5, { align: "right" })
          y += h
        }
        y += 3
      }
    }
    autoTable(doc, {
      startY: y,
      head: [table.columns],
      body: table.rows.length ? table.rows : [[{ content: options.emptyLabel, colSpan: table.columns.length }]],
      theme: "striped",
      margin: { left: margin, right: margin, top: PDF_CONTENT_TOP, bottom: 18 },
      styles: { fontSize: 8, cellPadding: 2, overflow: "linebreak", valign: "top" },
      headStyles: { fillColor: [238,238,238], textColor: [45,45,45], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [250, 250, 250] },
    })
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9
  }

  const pageCount = doc.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    // Shared header assumes single-line metadata: bound long names/translated
    // titles to their half-page before drawing to avoid text overlap.
    const short = (s: string, size: number, maxWidth: number) => {
      doc.setFont("helvetica", "bold"); doc.setFontSize(size)
      if (doc.getTextWidth(s) <= maxWidth) return s
      let clipped = s
      while (clipped.length && doc.getTextWidth(clipped + "…") > maxWidth) clipped = clipped.slice(0, -1)
      return clipped + "…"
    }
    drawPdfHeader(doc, {
      name: short(pdfHeaderName(options.businessId, options.businessName), 11, options.businessLogo ? 65 : 83),
      logo: options.businessLogo,
      title: short(options.title, 15, 88),
      subtitle: short(options.rangeLabel, 9, 88),
      meta: options.currency,
      primary: theme.ink,
    })
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.setTextColor(100, 100, 100)
    doc.setDrawColor(210,210,210); doc.line(margin, height - 14, width - margin, height - 14)
    doc.text(labels.exportado + ": " + formatDateTime(new Date()), margin, height - 8)
    doc.text(short(pdfFooterPrefix(options.businessId), 8, 92) + labels.pagina + " " + i + " " + labels.de + " " + pageCount, width - margin, height - 8, { align: "right" })
  }
  return doc
}

export function downloadReportPDF(tables: ReportTable[], options: ReportPdfOptions) {
  const name = safeFilePart(options.title, "reporte") + "_" + fileDate() + ".pdf"
  generateReportPDF(tables, options).save(name)
  recordPdfExport("reports", options.businessId, { name, variant: "custom" })
}
