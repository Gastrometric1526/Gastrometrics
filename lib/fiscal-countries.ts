/**
 * Qué pide cada país en sus facturas (docs/449). Datos, no pantalla: agregar un país es agregar
 * una entrada aquí y sus textos `fiscal_rule_<XX>`. Las reglas que cambian llevan fecha (`changes`).
 *
 * GastroMetrics NO emite facturas oficiales en ningún país: prepara el documento comercial con sus
 * impuestos y guarda el número de la factura oficial que la persona emite en su sistema autorizado.
 * Nunca presentar un país como «cumplido» sin una integración probada. Consultado el 20/12/2026.
 */

import type { PdfFiscal } from "@/lib/pdf/pdf-branding"

/** Niveles de compatibilidad. Hoy ningún país pasa de «settings». */
export type FiscalLevel = "record" | "settings"

export interface FiscalCountry {
  /** Cómo se llama ahí el número de identificación. */
  taxIdName: string
  document: string
  corrective: string
  /** El número que identifica la factura oficial. */
  reference: string
  /** La autoridad valida cada factura: existen los estados «validada» y «rechazada». */
  validates?: boolean
  /** Exige caja o sistema de ventas certificado: el POS no lo reemplaza. */
  certifiedTill?: boolean
  /** Años que se guardan las facturas; sin valor, que lo confirme su contador. */
  keepYears?: number
  /** Cambios con fecha; su texto es `fiscal_change_<país>_<n>`. */
  changes?: string[]
  site: string
}

export const FISCAL_COUNTRIES: Record<string, FiscalCountry> = {
  HN: { taxIdName: "RTN", document: "Factura con CAI", corrective: "Nota de crédito", reference: "CAI + n.º", validates: true, changes: ["2027-01-06"], site: "https://www.sar.gob.hn" },
  US: { taxIdName: "EIN", document: "Invoice", corrective: "Credit memo", reference: "Invoice number", site: "https://www.irs.gov" },
  DK: { taxIdName: "CVR", document: "Faktura", corrective: "Kreditnota", reference: "Fakturanummer", certifiedTill: true, keepYears: 5, site: "https://skat.dk/erhverv/nye-krav-til-digital-salgsregistrering-for-visse-brancher-i-2024" },
  ES: { taxIdName: "NIF", document: "Factura / factura simplificada", corrective: "Factura rectificativa", reference: "Serie y número", keepYears: 6, changes: ["2027-01-01", "2027-07-01"], site: "https://sede.agenciatributaria.gob.es" },
  SE: { taxIdName: "Organisationsnummer", document: "Faktura / kvitto", corrective: "Kreditfaktura", reference: "Fakturanummer", certifiedTill: true, keepYears: 7, changes: ["2027-01-01"], site: "https://www.skatteverket.se/kassaregister" },
  DE: { taxIdName: "USt-IdNr. / Steuernummer", document: "Rechnung / Kassenbeleg", corrective: "Rechnungskorrektur", reference: "Rechnungsnummer", certifiedTill: true, keepYears: 8, changes: ["2027-01-01", "2028-01-01"], site: "https://www.bundesfinanzministerium.de" },
  MX: { taxIdName: "RFC", document: "CFDI 4.0", corrective: "CFDI de egreso", reference: "Folio fiscal (UUID)", validates: true, keepYears: 5, site: "https://www.sat.gob.mx" },
  CO: { taxIdName: "NIT", document: "Factura electrónica de venta", corrective: "Nota crédito electrónica", reference: "CUFE", validates: true, site: "https://www.dian.gov.co" },
}

export const fiscalCountry = (code: string | undefined): FiscalCountry | null => (code && Object.prototype.hasOwnProperty.call(FISCAL_COUNTRIES, code) ? FISCAL_COUNTRIES[code] : null)

export const fiscalLevel = (chargesTax: boolean | undefined): FiscalLevel => (chargesTax ? "settings" : "record")

/** Datos del negocio que toda factura lleva y aún faltan. */
export function missingIssuerData(fiscal: PdfFiscal | undefined): ("legalName" | "taxId" | "address")[] {
  return (["legalName", "taxId", "address"] as const).filter((k) => !fiscal?.[k]?.trim())
}
