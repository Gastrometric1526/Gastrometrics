import { jsPDF } from "jspdf"
import { getPdfBranding, pdfFooterPrefix, pdfHeaderName } from "./pdf-branding"
import autoTable from "jspdf-autotable"
import type { Invoice } from "@/types/invoice"
import { formatCurrency } from "@/lib/utils/consolidated-utils"
import { getPdfLabels } from "@/lib/i18n/pdf-labels"
import { pdfColors } from "./pdf-colors"
import { PDF_CONTENT_TOP, drawPdfHeader } from "./pdf-header"
import { drawFiscalBlock, fiscalLines } from "./pdf-fiscal"
import { safeFilePart } from "./pdf-filename"
import { formatDate, fileDate } from "@/lib/date-format"
import { recordPdfExport } from "@/lib/pdf/track-export"

// Mismo patrón que lib/pdf/purchase-order-pdf-generator.ts — sanitizeText/COLORS
// duplicados localmente a propósito (ver docs/31, sección 2), sin acoplar los
// generadores entre sí.
const sanitizeText = (input: string | undefined | null): string =>
  (input ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, "")
    .replace(/[\u{2600}-\u{26FF}]/gu, "")
    .replace(/[\u{2700}-\u{27BF}]/gu, "")
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/\s+/g, " ")
    .trim()

const COLORS = {
  primary: [0, 0, 0] as [number, number, number], // el del tema, al generar
  secondary: [100, 100, 100] as [number, number, number],
  text: [40, 40, 40] as [number, number, number],
  lightGray: [245, 245, 245] as [number, number, number],
  darkGray: [60, 60, 60] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  tableHeader: [51, 51, 51] as [number, number, number],
  tableBorder: [200, 200, 200] as [number, number, number],
  highlightBg: [245, 245, 245] as [number, number, number], // el del tema, al generar
}

export interface InvoicePDFOptions {
  businessName?: string
  businessLogo?: string
  businessId?: string
}

// A diferencia de Orden de Compra (documento operativo interno/proveedor), la factura
// SÍ es de cara al cliente — mismo criterio de tema por negocio (docs/36, sección 5)
// porque igual la genera y descarga el dueño del negocio, nunca el cliente desde la
// app.
export function generateInvoicePDF(invoice: Invoice, options: InvoicePDFOptions = {}): jsPDF {
  const theme = pdfColors(options.businessId)
  COLORS.primary = theme.ink
  COLORS.highlightBg = theme.tint

  const labels = getPdfLabels()
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 14
  const contentWidth = pageWidth - 2 * margin
  let yPosition = margin

  // Aviso de que esto no es una factura fiscal oficial por país (CAI, CUFE, folio
  // fiscal, etc.) — pedido explícito del dueño del proyecto tras identificar el riesgo
  // real: el módulo genera un documento de cobro real, pero GastroMetrics no integra
  // ningún sistema de facturación fiscal específico de ningún país. En cada página, no
  // solo la primera, para que sea visible sin importar cuál se imprima o comparta.
  const addFiscalDisclaimer = () => {
    doc.setFontSize(6.5)
    doc.setTextColor(...COLORS.secondary)
    doc.text(sanitizeText(labels.facturaAvisoNoFiscal), pageWidth / 2, pageHeight - 12, {
      align: "center",
      maxWidth: contentWidth,
    })
  }

  const addPageNumber = (pageNum: number, totalPages: number) => {
    addFiscalDisclaimer()
    doc.setFontSize(8)
    doc.setTextColor(...COLORS.secondary)
    doc.text(`${pdfFooterPrefix(options.businessId)}${labels.pagina} ${pageNum} ${labels.de} ${totalPages}`, pageWidth / 2, pageHeight - 8, {
      align: "center",
    })
  }

  const drawLine = (y: number, color: [number, number, number] = COLORS.tableBorder) => {
    doc.setDrawColor(...color)
    doc.setLineWidth(0.3)
    doc.line(margin, y, pageWidth - margin, y)
  }

  // ===== HEADER =====
  drawPdfHeader(doc, {
    logo: options.businessLogo,
    name: sanitizeText(pdfHeaderName(options.businessId, options.businessName)),
    // «T00:00:00» fuerza medianoche local: una fecha sola se lee como UTC y en Centroamérica
    // saldría un día antes.
    meta: labels.fecha + " " + formatDate(`${invoice.issueDate}T00:00:00`),
    // Una factura anulada lo dice en el título (docs/305).
    title: `${invoice.kind === "credit" ? labels.notaCredito : labels.factura}${invoice.status === "void" ? ` — ${labels.anulada}` : ""}`,
    subtitle: `${labels.numero} ${sanitizeText(invoice.number)}`,
    primary: COLORS.primary,
  })

  const fiscalEnd = drawFiscalBlock(doc, {
    lines: fiscalLines(getPdfBranding(options.businessId).fiscal, labels.idFiscal).map(sanitizeText),
    title: labels.datosNegocio,
    x: margin,
    y: PDF_CONTENT_TOP - 2,
    width: contentWidth,
  })
  yPosition = Math.max(fiscalEnd, PDF_CONTENT_TOP)

  // ===== DATOS DEL CLIENTE =====
  doc.setFillColor(...COLORS.highlightBg)
  const hasClientExtra = Boolean(invoice.clientTaxId || invoice.clientEmail || invoice.clientAddress)
  const clientBoxHeight = hasClientExtra ? 24 : 18
  doc.roundedRect(margin, yPosition, contentWidth, clientBoxHeight, 2, 2, "F")

  doc.setFontSize(7.5)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(...COLORS.secondary)
  doc.text(labels.cliente.toUpperCase(), margin + 4, yPosition + 7)

  doc.setFontSize(11)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(...COLORS.text)
  doc.text(sanitizeText(invoice.clientName) || labels.sinCliente, margin + 4, yPosition + 14)

  if (hasClientExtra) {
    const extraLine = [invoice.clientTaxId, invoice.clientEmail, invoice.clientAddress]
      .map((v) => sanitizeText(v))
      .filter(Boolean)
      .join("  ·  ")
    doc.setFontSize(8)
    doc.setFont("helvetica", "normal")
    doc.setTextColor(...COLORS.secondary)
    doc.text(extraLine, margin + 4, yPosition + 20)
  }

  yPosition += clientBoxHeight + 6

  // Factura que corrige y número de la factura oficial (docs/449).
  const references = [
    invoice.correctsNumber ? `${labels.corrigeFactura} ${sanitizeText(invoice.correctsNumber)}` : "",
    invoice.fiscal?.reference ? `${labels.facturaOficial}: ${sanitizeText(invoice.fiscal.reference)}` : "",
  ].filter(Boolean)
  for (const line of references) {
    doc.setFontSize(8.5)
    const wrapped = doc.splitTextToSize(line, contentWidth) as string[]
    doc.text(wrapped, margin, yPosition)
    yPosition += wrapped.length * 4.5
  }
  if (references.length) yPosition += 2

  // ===== TABLA DE ITEMS =====
  const tableRows = invoice.items.map((item) => [
    sanitizeText(item.description),
    String(item.quantity),
    formatCurrency(item.unitPrice),
    formatCurrency(item.amount),
  ])

  autoTable(doc, {
    startY: yPosition,
    head: [[labels.descripcion, labels.cantidad, labels.precioUnitario, labels.extension]],
    body: tableRows,
    theme: "grid",
    margin: { left: margin, right: margin },
    headStyles: {
      fillColor: COLORS.tableHeader,
      textColor: COLORS.white,
      fontSize: 8,
      fontStyle: "bold",
      halign: "center",
      cellPadding: 2,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: COLORS.text,
      cellPadding: 2,
    },
    alternateRowStyles: { fillColor: [250, 250, 250] },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { cellWidth: 26, halign: "right" },
      2: { cellWidth: 32, halign: "right" },
      3: { cellWidth: 32, halign: "right" },
    },
  })

  // @ts-expect-error -- lastAutoTable es inyectado en runtime por jspdf-autotable
  yPosition = (doc.lastAutoTable?.finalY || yPosition) + 8

  const pageHeightLimit = pageHeight - 70
  if (yPosition > pageHeightLimit) {
    doc.addPage()
    yPosition = margin
  }

  // ===== TOTALES =====
  const totalsBoxWidth = 76
  const totalsX = pageWidth - margin - totalsBoxWidth
  const totalsRow = (label: string, value: string, bold: boolean, y: number) => {
    doc.setFontSize(9)
    doc.setFont("helvetica", bold ? "bold" : "normal")
    doc.setTextColor(...(bold ? COLORS.text : COLORS.secondary))
    doc.text(label, totalsX, y)
    doc.text(value, pageWidth - margin, y, { align: "right" })
  }

  // Con desglose por tasa (docs/435) y sin descuento, el subtotal repetiría el total.
  if (!invoice.taxBreakdown || (invoice.discount ?? 0) > 0) {
    totalsRow(labels.subtotal, formatCurrency(invoice.subtotal), false, yPosition)
    yPosition += 6
  }
  // Descuento de una factura que sale del cobro del POS (docs/302).
  if (invoice.discount && invoice.discount > 0) {
    totalsRow(labels.descuento, `− ${formatCurrency(invoice.discount)}`, false, yPosition)
    yPosition += 6
  }
  if (invoice.taxBreakdown) {
    totalsRow(labels.sinImpuesto, formatCurrency(invoice.total - invoice.taxAmount), false, yPosition)
    yPosition += 6
    for (const b of invoice.taxBreakdown) {
      totalsRow(`${sanitizeText(b.name) || labels.impuesto} (${b.percent}%)`, formatCurrency(b.amount), false, yPosition)
      yPosition += 6
    }
  } else if (invoice.taxPercent > 0) {
    totalsRow(`${labels.impuesto} (${invoice.taxPercent}%)`, formatCurrency(invoice.taxAmount), false, yPosition)
    yPosition += 6
  }
  drawLine(yPosition)
  yPosition += 2

  doc.setFillColor(...COLORS.tableHeader)
  doc.rect(totalsX, yPosition, totalsBoxWidth, 12, "F")
  doc.setFontSize(9)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(...COLORS.white)
  doc.text(labels.total.toUpperCase(), totalsX + 4, yPosition + 8)
  doc.setFontSize(12)
  doc.setFont("helvetica", "bold")
  doc.text(formatCurrency(invoice.total), pageWidth - margin - 4, yPosition + 8.5, { align: "right" })

  yPosition += 20

  // ===== NOTAS =====
  if (invoice.notes?.trim()) {
    if (yPosition + 20 > pageHeight - 20) {
      doc.addPage()
      yPosition = margin
    }
    doc.setFontSize(9)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(...COLORS.darkGray)
    doc.text(labels.notas, margin, yPosition)
    yPosition += 5
    doc.setFontSize(8.5)
    doc.setFont("helvetica", "normal")
    doc.setTextColor(...COLORS.text)
    const noteLines = doc.splitTextToSize(sanitizeText(invoice.notes), contentWidth)
    doc.text(noteLines, margin, yPosition)
  }

  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    addPageNumber(i, totalPages)
  }

  return doc
}

export function generateInvoicePDFFilename(invoice: Invoice): string {
  const number = sanitizeText(invoice.number).replace(/[^a-zA-Z0-9]/g, "_") || "sin_numero"
  const date = fileDate(invoice.issueDate || new Date())
  // «Faktura_…», «Invoice_…» según el idioma del PDF (docs/209); antes «Factura_» en los 6.
  return `${safeFilePart(invoice.kind === "credit" ? getPdfLabels().notaCredito : getPdfLabels().factura, "Factura")}_${number}_${date}.pdf`
}

export function downloadInvoicePDF(invoice: Invoice, options: InvoicePDFOptions = {}): void {
  try {
    const doc = generateInvoicePDF(invoice, options)
    doc.save(generateInvoicePDFFilename(invoice))
    recordPdfExport("invoice", options.businessId, { name: [invoice.number, invoice.clientName].filter(Boolean).join(" · ") })
  } catch (error) {
    console.error("Error generating invoice PDF:", error)
    throw new Error("No se pudo generar el PDF")
  }
}
