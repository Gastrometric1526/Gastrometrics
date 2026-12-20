/**
 * Notas de crédito y estado de la factura oficial (docs/449). Puro.
 *
 * Una nota de crédito corrige una factura sin borrarla: total o por algunas líneas. Sus importes
 * se escriben en positivo y RESTAN: de lo facturado y de las ventas (una sola vez, con su fecha).
 * No devuelve comida al inventario: lo cocinado ya se usó.
 */

import { applyTax, invoiceTotals, spreadDiscount, type SaleTax } from "@/lib/tax"
import type { Invoice, InvoiceLineItem } from "@/types/invoice"
import type { SalesImport, SalesImportLine } from "@/types/sales-import"

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000

export const isCredit = (i: Pick<Invoice, "kind">): boolean => i.kind === "credit"

/** Lo que suma un documento a lo facturado: 0 si está anulado, en negativo si es nota de crédito. */
export const invoicedAmount = (i: Pick<Invoice, "kind" | "status" | "total">): number => (i.status === "void" ? 0 : isCredit(i) ? -i.total : i.total)

/** Notas de crédito vigentes de una factura. */
export const creditsOf = (invoice: Pick<Invoice, "id">, all: Invoice[]): Invoice[] => all.filter((i) => isCredit(i) && i.correctsId === invoice.id && i.status !== "void")

/** Cuánto queda por corregir de cada línea. */
export function creditableQuantities(invoice: Invoice, all: Invoice[]): Record<string, number> {
  const credits = creditsOf(invoice, all)
  return Object.fromEntries(
    invoice.items.map((item) => {
      const used = credits.flatMap((c) => c.items).filter((l) => l.sourceLineId === item.id).reduce((s, l) => s + l.quantity, 0)
      return [item.id, Math.max(round3(item.quantity - used), 0)]
    }),
  )
}

/** Ya hay una factura oficial emitida o en trámite: el documento no se edita, anula ni borra. */
export const hasOfficialInvoice = (i: Pick<Invoice, "fiscal">): boolean => i.fiscal?.status === "issued" || i.fiscal?.status === "validated"

/** Editar, anular o borrar cambiaría algo ya corregido o ya declarado: se corrige con otra nota. */
export const isLocked = (invoice: Invoice, all: Invoice[]): boolean => hasOfficialInvoice(invoice) || isCredit(invoice) || creditsOf(invoice, all).length > 0

export function nextCreditNumber(all: Invoice[]): string {
  const highest = all.reduce((max, i) => Math.max(max, Number(/^NC-(\d+)$/.exec(i.number)?.[1] ?? 0)), 0)
  return `NC-${String(highest + 1).padStart(4, "0")}`
}

export function buildCreditNote(
  invoice: Invoice,
  quantities: Record<string, number>,
  all: Invoice[],
  meta: { id: string; number: string; issueDate: string; reason?: string; now: string; newId: () => string },
): Invoice | null {
  const left = creditableQuantities(invoice, all)
  const items = invoice.items.flatMap((item): InvoiceLineItem[] => {
    const quantity = Math.min(Math.max(quantities[item.id] || 0, 0), left[item.id])
    if (quantity <= 0) return []
    return [{ ...item, id: meta.newId(), sourceLineId: item.id, quantity, amount: quantity === item.quantity ? item.amount : round2(quantity * item.unitPrice) }]
  })
  if (items.length === 0) return null

  const gross = items.reduce((s, i) => s + i.amount, 0)
  const credits = creditsOf(invoice, all)
  const closes = invoice.items.every((item) => round3(left[item.id] - (items.find((i) => i.sourceLineId === item.id)?.quantity ?? 0)) <= 0)
  const originalDiscount = invoice.discount ?? 0
  // El descuento de la factura se corrige en la misma proporción; la última nota se lleva el resto.
  const discount = closes
    ? round2(originalDiscount - credits.reduce((s, c) => s + (c.discount ?? 0), 0))
    : invoice.subtotal > 0
      ? round2((originalDiscount * gross) / invoice.subtotal)
      : 0

  const taxed = invoice.taxBreakdown ? invoiceTotals(items, discount) : null
  const subtotal = taxed ? taxed.subtotal : round2(gross)
  const taxAmount = taxed ? taxed.taxAmount : round2((subtotal - discount) * (invoice.taxPercent / 100))
  return {
    id: meta.id,
    kind: "credit",
    correctsId: invoice.id,
    correctsNumber: invoice.number,
    ...(invoice.businessId ? { businessId: invoice.businessId } : {}),
    number: meta.number,
    status: "issued",
    issueDate: meta.issueDate,
    clientName: invoice.clientName,
    clientTaxId: invoice.clientTaxId,
    clientEmail: invoice.clientEmail,
    clientAddress: invoice.clientAddress,
    items,
    taxPercent: invoice.taxPercent,
    notes: meta.reason?.trim() || undefined,
    subtotal,
    taxAmount,
    total: taxed ? taxed.total : round2(subtotal - discount + taxAmount),
    ...(discount > 0 ? { discount } : {}),
    ...(taxed ? { taxBreakdown: taxed.breakdown } : {}),
    metadata: { createdAt: meta.now, updatedAt: meta.now, version: 1 },
  }
}

const negated = (tax: SaleTax): SaleTax => ({ ...tax, parts: tax.parts.map((p) => ({ ...p, net: -p.net, amount: -p.amount })) })

/**
 * Lo que la nota resta de las ventas: neto en negativo, cantidad 0 y costo 0, porque la comida ya
 * se preparó. Vale también para una factura del POS, cuya venta es la cuenta cobrada.
 */
export function creditSalesImport(credit: Invoice, businessId: string, title: string): SalesImport {
  const date = new Date(`${credit.issueDate}T00:00:00`).toISOString()
  const shares = spreadDiscount(credit.items.map((i) => round2(i.amount)), credit.discount ?? 0)
  const lines = credit.items.map((item, i): SalesImportLine => {
    const applied = applyTax(round2(item.amount - shares[i]), item.tax ?? { parts: [] })
    const ref = item.sourceId ?? ""
    return {
      id: item.id,
      rawDishName: item.description,
      recipeId: ref.startsWith("recipe:") ? ref.slice(7) : null,
      menuId: ref.startsWith("menu:") ? ref.slice(5) : null,
      quantity: 0,
      unitPrice: item.unitPrice,
      revenue: -applied.net,
      theoreticalCost: 0,
      date,
      netOfTax: true,
      ...(item.tax ? { tax: negated(applied.stored) } : {}),
    }
  })
  return {
    id: `invoice_${credit.id}`,
    businessId,
    fileName: `${title} ${credit.number} — ${credit.clientName}`,
    importedAt: credit.metadata.createdAt,
    periodStart: date,
    periodEnd: date,
    totalRevenue: round2(lines.reduce((s, l) => s + l.revenue, 0)),
    totalTheoreticalCost: 0,
    lineCount: lines.length,
    unmatchedDishNames: lines.filter((l) => !l.recipeId && !l.menuId).map((l) => l.rawDishName),
    lines,
    source: "invoice",
    invoiceId: credit.id,
  }
}
