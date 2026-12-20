import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { getPdfBranding, pdfFooterPrefix, pdfHeaderName } from "./pdf-branding"
import { pdfColors } from "./pdf-colors"
import { PDF_CONTENT_TOP, drawPdfHeader } from "./pdf-header"
import { drawFiscalBlock, fiscalLines } from "./pdf-fiscal"
import { safeFilePart } from "./pdf-filename"
import { recordPdfExport } from "./track-export"
import { getPdfLabels } from "@/lib/i18n/pdf-labels"
import { formatCurrency } from "@/lib/currency"
import { fileDate, formatDate } from "@/lib/date-format"
import { depositAsked } from "@/lib/bookings"
import type { PosReceipt } from "@/lib/pos-waiter"
import type { Booking } from "@/types/booking"

/**
 * Cotización para el cliente (docs/447). Es un documento de cara al cliente: nunca lleva costos ni
 * márgenes, y no es una factura. Los montos salen de `bookingTotals`, los mismos de la pantalla.
 */

type RGB = [number, number, number]
const TEXT: RGB = [40, 40, 40]
const MUTED: RGB = [100, 100, 100]
const MARGIN = 14

const clean = (s: string | null | undefined): string =>
  (s ?? "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/[\x00-\x09\x0b-\x1f\x7f]/g, "").replace(/[^\S\n]+/g, " ").trim()

export interface QuotePdfOptions {
  businessId?: string
  businessName?: string | null
  businessLogo?: string
}

export function generateQuotePDF(b: Booking, totals: PosReceipt, o: QuotePdfOptions): jsPDF {
  const labels = getPdfLabels()
  const theme = pdfColors(o.businessId)
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const width = pageWidth - 2 * MARGIN
  let y = PDF_CONTENT_TOP

  const font = (size: number, bold = false, color: RGB = TEXT) => {
    doc.setFontSize(size)
    doc.setFont("helvetica", bold ? "bold" : "normal")
    doc.setTextColor(...color)
  }
  const room = (height: number) => {
    if (y + height <= pageHeight - 18) return
    doc.addPage()
    y = MARGIN
  }

  drawPdfHeader(doc, {
    logo: o.businessLogo,
    name: clean(pdfHeaderName(o.businessId, o.businessName ?? undefined)),
    meta: `${labels.fecha} ${formatDate(b.createdAt)}`,
    title: labels.cotizacion,
    subtitle: `${labels.numero} ${b.number}`,
    primary: theme.ink,
  })
  y = Math.max(PDF_CONTENT_TOP, drawFiscalBlock(doc, { lines: fiscalLines(getPdfBranding(o.businessId).fiscal, labels.idFiscal).map(clean), title: labels.datosNegocio, x: MARGIN, y: PDF_CONTENT_TOP - 2, width }))

  // Cliente a la izquierda; qué, cuándo y hasta cuándo vale, a la derecha.
  const half = width / 2 - 8
  const client = [b.customer.taxId && `${labels.idFiscal}: ${b.customer.taxId}`, b.customer.phone, b.customer.email].map((v) => clean(v || "")).filter(Boolean)
  const facts: [string, string][] = [
    ...(b.dueDate ? ([[b.kind === "event" ? labels.evento : b.kind === "service" ? labels.servicioDoc : labels.entrega, [formatDate(`${b.dueDate}T00:00:00`), b.dueTime].filter(Boolean).join(" · ")]] as [string, string][]) : []),
    ...(b.guests ? ([[labels.personas, String(b.guests)]] as [string, string][]) : []),
    ...(b.validUntil ? ([[labels.validaHasta, formatDate(`${b.validUntil}T00:00:00`)]] as [string, string][]) : []),
  ]
  font(13, true)
  const nameLines = doc.splitTextToSize(clean(b.customer.name) || labels.sinCliente, half) as string[]
  font(9)
  const clientLines = [...client, ...(b.address ? [clean(b.address)] : [])].flatMap((l) => doc.splitTextToSize(l, half) as string[])
  const height = Math.max(14 + nameLines.length * 5.5 + clientLines.length * 4.5, 8 + facts.length * 6)
  doc.setFillColor(...theme.tint)
  doc.roundedRect(MARGIN, y, width, height, 2, 2, "F")
  font(8, false, MUTED)
  doc.text(labels.cliente, MARGIN + 5, y + 7)
  font(13, true)
  doc.text(nameLines, MARGIN + 5, y + 13)
  font(9)
  if (clientLines.length) doc.text(clientLines, MARGIN + 5, y + 13.5 + nameLines.length * 5.5)
  facts.forEach(([label, value], i) => {
    const row = y + 8 + i * 6
    font(9, false, MUTED)
    doc.text(label, MARGIN + width / 2 + 4, row)
    font(9, true)
    doc.text(value, pageWidth - MARGIN - 5, row, { align: "right" })
  })
  y += height + 8

  autoTable(doc, {
    startY: y,
    head: [[labels.descripcion, labels.cantidad, labels.precioUnitario, labels.total]],
    body: b.items.map((i) => [[clean(i.name), clean(i.note)].filter(Boolean).join("\n"), String(i.quantity), formatCurrency(i.unitPrice), formatCurrency(i.quantity * i.unitPrice)]),
    theme: "plain",
    margin: { left: MARGIN, right: MARGIN, bottom: 18 },
    headStyles: { textColor: MUTED, fontSize: 8, fontStyle: "normal", cellPadding: { top: 2, bottom: 2.5, left: 0, right: 2 }, lineColor: theme.ink, lineWidth: { bottom: 0.5 } },
    bodyStyles: { fontSize: 9.5, textColor: TEXT, cellPadding: { top: 3, bottom: 3, left: 0, right: 2 }, lineColor: [225, 225, 225], lineWidth: { bottom: 0.2 } },
    columnStyles: { 0: { cellWidth: "auto" }, 1: { cellWidth: 22, halign: "right" }, 2: { cellWidth: 34, halign: "right" }, 3: { cellWidth: 36, halign: "right", fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index > 0) d.cell.styles.halign = "right"
    },
  })
  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 7

  // Totales
  const left = pageWidth - MARGIN - 80
  const line = (label: string, value: string) => {
    font(9.5, false, MUTED)
    doc.text(label, left, y)
    font(9.5)
    doc.text(value, pageWidth - MARGIN - 2, y, { align: "right" })
    y += 6
  }
  room(40)
  if (totals.discount > 0 || totals.taxAdded > 0) line(labels.subtotal, formatCurrency(totals.subtotal))
  if (totals.discount > 0) line(labels.descuento, `− ${formatCurrency(totals.discount)}`)
  for (const tax of totals.taxes) line(`${clean(tax.name) || labels.impuesto} (${tax.percent} %)`, formatCurrency(tax.amount))
  doc.setDrawColor(...theme.ink)
  doc.setLineWidth(0.5)
  doc.line(left, y - 1.5, pageWidth - MARGIN, y - 1.5)
  y += 5
  font(10, true)
  doc.text(labels.total, left, y)
  font(16, true, theme.ink)
  doc.text(formatCurrency(totals.total), pageWidth - MARGIN - 2, y, { align: "right" })
  y += 8
  const deposit = depositAsked(b, totals.total)
  if (deposit > 0) line(`${labels.anticipoConfirmar} (${b.depositPercent} %)`, formatCurrency(deposit))

  for (const [title, text] of [[labels.condiciones, b.terms], [labels.notas, b.notes]] as const) {
    if (!clean(text)) continue
    font(9.5)
    const lines = doc.splitTextToSize(clean(text), width) as string[]
    y += 5
    room(12)
    font(9.5, true)
    doc.text(title, MARGIN, y)
    y += 5.5
    font(9.5)
    for (const l of lines) {
      room(5)
      doc.text(l, MARGIN, y)
      y += 4.8
    }
  }

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    font(8, false, MUTED)
    doc.text(`${pdfFooterPrefix(o.businessId)}${labels.pagina} ${i} ${labels.de} ${pages}`, pageWidth / 2, pageHeight - 8, { align: "center" })
  }
  return doc
}

export function downloadQuotePDF(b: Booking, totals: PosReceipt, o: QuotePdfOptions): void {
  const doc = generateQuotePDF(b, totals, o)
  doc.save(`${safeFilePart(getPdfLabels().cotizacion, "Cotizacion")}_${b.number}_${safeFilePart(b.customer.name, "Cliente")}_${fileDate(new Date())}.pdf`)
  recordPdfExport("invoice", o.businessId, { name: `#${b.number} ${b.customer.name}`.trim(), variant: "quote" })
}
