import { fiscalCountry } from "./fiscal-countries"
import type { Invoice, InvoiceFiscal, InvoiceFiscalStatus } from "@/types/invoice"

/** The registry describes external systems, never implies compliance or submits anything. */
export function fiscalAdapter(country: string | undefined) {
  const market = fiscalCountry(country)
  const statuses: InvoiceFiscalStatus[] = ["none", "pending", "issued", ...(!market || market.validates ? ["validated", "rejected"] as const : [])]
  return { country: market ? country : undefined, market, statuses, mode: "manual_external_reference" as const, certified: false as const }
}

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(date + "T00:00:00Z")
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

/** Manual declaration, not provider validation. Never guess reference format based on country. */
export function prepareExternalReference(country: string | undefined, input: InvoiceFiscal, previous?: InvoiceFiscal): InvoiceFiscal | null {
  const adapter = fiscalAdapter(country)
  if (!adapter.statuses.includes(input.status) && input.status !== previous?.status) return null
  if (input.status !== "issued" && input.status !== "validated") return { status: input.status }
  const reference = input.reference?.trim()
  if (!reference || reference.length > 120 || /[\u0000-\u001f]/.test(reference) || !input.date || !validDate(input.date)) return null
  return { status: input.status, reference, date: input.date }
}

/** Generic interchange, not a tax authority filing format. One row per stored document.
 * No client names, tax IDs, addresses, email, notes or line descriptions. Both sales
 * and credit documents keep their stored positive totals; signed totals are explicit.
 * Never use today's currency as a claim about a historical document's currency.
 */
export const COMMERCIAL_CSV_COLUMNS = [
  "record_type", "document_id", "document_number", "issue_date", "status", "kind", "corrects_number",
  "net_amount", "tax_amount", "gross_amount", "signed_posted_gross", "external_status_reported",
  "external_reference_reported", "external_date_reported", "configured_country_at_export",
] as const

function csvText(v: unknown) {
  let s = String(v ?? "")
  // Prevent formula execution on spreadsheet open, including after whitespace.
  if (/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(s)) s = "'" + s
  return '"' + s.replace(/"/g, '""') + '"'
}
function csvAmount(n: number) {
  return Number.isFinite(n) ? n.toFixed(2) : ""
}

export function commercialRecordsCsv(invoices: readonly Invoice[], configuredCountry?: string): string {
  const rows = invoices.map((i) => {
    const posted = i.status === "issued" || i.status === "paid"
    const sign = i.kind === "credit" ? -1 : 1
    return [
      csvText("commercial_non_fiscal"), csvText(i.id), csvText(i.number), csvText(i.issueDate), csvText(i.status),
      csvText(i.kind === "credit" ? "credit" : "invoice"), csvText(i.correctsNumber),
      // Mixed tax profiles and discounts: stored gross less stored tax; don't recompute from recipe.
      csvAmount(i.total - i.taxAmount), csvAmount(i.taxAmount), csvAmount(i.total),
      csvAmount(posted ? sign * i.total : 0), csvText(i.fiscal?.status ?? "none"),
      csvText(i.fiscal?.reference), csvText(i.fiscal?.date), csvText(fiscalAdapter(configuredCountry).country),
    ].join(",")
  })
  return "\ufeff" + [COMMERCIAL_CSV_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n"
}
