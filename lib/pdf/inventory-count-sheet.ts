import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { countRowCode } from "@/lib/inventory-count-manifest"
import { v4 as uuid } from "uuid"
import type { Ingredient } from "@/types/ingredient"
import type { Station } from "@/lib/stations"
import { getPackageContent } from "@/lib/beverage"
import { getCategoryLabel, getUnitLabel, getPresentationLabel } from "@/lib/ingredient-labels"
import { packageContentLabel } from "@/lib/presentation-label"
import { translate, getDateLocale, type LanguageCode } from "@/lib/i18n/translations"
import { drawPdfHeader } from "./pdf-header"
import { pdfColors } from "./pdf-colors"
import { pdfHeaderName, pdfFooterPrefix } from "./pdf-branding"
import { safeFilePart } from "./pdf-filename"
import { recordPdfExport } from "./track-export"
import { ensureCjkPdfFont, isCjkPdfFontActive } from "./pdf-cjk-font"

/** A station groups the global product; it is not a separate stock location. */
export function countSheetProducts(ingredients: Ingredient[], stations: Station[], stationId: string, category: string): Ingredient[] {
  const station = stations.find(s => s.id === stationId)
  const assigned = new Set(stations.flatMap(s => s.productIds))
  const chosen = new Set(station?.productIds ?? [])
  const seen = new Set<string>()
  return ingredients.filter(ing => {
    if (!ing.id || seen.has(ing.id) || (category && ing.category !== category)) return false
    if (stationId && (stationId === "none" ? assigned.has(ing.id) : !chosen.has(ing.id))) return false
    seen.add(ing.id)
    return true
  }).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

// Deliberately omit quantities, valuations, supplier, finance and admin fields.
export type CountSheetRow = { id: string; name: string; category: string; unit: string; countUnit: string; pack: string }
export function countSheetRows(ingredients: Ingredient[], language: LanguageCode, mode: "base" | "pack" = "base"): CountSheetRow[] {
  return ingredients.map(ing => {
    const content = getPackageContent(ing)
    const hasPack = Boolean(ing.presentation && Number.isFinite(content) && content > 0)
    const unit = getUnitLabel(ing.unit, language)
    return {
      id: ing.id,
      name: ing.name,
      category: getCategoryLabel(ing.category, language),
      unit,
      countUnit: mode === "pack" && hasPack ? getPresentationLabel(ing.presentation!, language) : unit,
      pack: hasPack
        ? `${getPresentationLabel(ing.presentation!, language)} (${packageContentLabel({ content, unit: ing.unit })})`
        : "",
    }
  })
}

export interface CountSheetOptions {
  rows: CountSheetRow[]
  language: LanguageCode
  businessId?: string | null
  businessName?: string
  businessLogo?: string
  scope: string
  id?: string
  date?: Date
  qrDataUrl?: string
}

/** Manual paper form. No persisted manifest or automated image binding is implied. */
export function buildInventoryCountSheet(options: CountSheetOptions): { doc: jsPDF; filename: string } {
  if (!options.rows.length) throw new Error("Empty count sheet")
  if (new Set(options.rows.map(row => row.id)).size !== options.rows.length) throw new Error("Duplicate count sheet product")
  const t = (key: Parameters<typeof translate>[1]) => translate(options.language, key)
  const id = options.id || uuid()
  const date = options.date || new Date()
  const dateText = new Intl.DateTimeFormat(getDateLocale(options.language)).format(date)
  const colors = pdfColors(options.businessId)
  const doc = new jsPDF({ format: "a4", orientation: "portrait", unit: "mm" })
  const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim()
  const fit = (s: string, width: number, size: number) => {
    doc.setFontSize(size)
    while (s.length > 1 && doc.getTextWidth(s) > width) s = s.slice(0, -2) + "…"
    return s
  }
  const drawTop = () => {
    doc.setFont("helvetica", "bold")
    const name = fit(clean(pdfHeaderName(options.businessId, options.businessName)), options.businessLogo ? 60 : 78, 11)
    const title = fit(t("count_sheet_title"), 87, 15)
    drawPdfHeader(doc, { name, title, logo: options.businessLogo, meta: dateText, subtitle: t("count_sheet_manual"), primary: colors.ink })
    doc.setFont("helvetica", "normal").setTextColor(45, 45, 45).setFontSize(9)
    doc.text(`${t("count_sheet_id")}: ${id}`, 14, 30)
    doc.text(fit(`${t("count_sheet_scope")}: ${clean(options.scope)}`, options.qrDataUrl ? 153 : 182, 9), 14, 35)
    if (options.qrDataUrl) doc.addImage(options.qrDataUrl, "PNG", 175, 27, 20, 20)
    doc.text(`${t("count_sheet_date")}: ___________________`, 14, 42)
    doc.text(fit(`${t("count_sheet_responsible")}: _________________________`, options.qrDataUrl ? 77 : 101, 9), 95, 42)
    doc.setFontSize(8)
    const instruction = doc.splitTextToSize(t(options.qrDataUrl ? "inventory_manifest_print_instruction" : "count_sheet_instruction"), 182)
    doc.text(instruction, 14, options.qrDataUrl ? 51 : 48)
  }
  autoTable(doc, {
    startY: options.qrDataUrl ? 67 : 62,
    margin: { top: options.qrDataUrl ? 67 : 62, left: 14, right: 14, bottom: 17 },
    head: [[t("count_sheet_product"), t("count_sheet_count_unit"), t("count_sheet_pack"), t("count_sheet_amount"), t("count_sheet_notes")]],
    body: options.rows.map((row,index) => [
      `${clean(row.name)}\n${clean(row.category)}\n${clean(options.qrDataUrl ? countRowCode(index) : row.id)}`, clean(row.countUnit), clean(row.pack), "", "",
    ]),
    theme: "grid",
    styles: { fontSize: 8, minCellHeight: 16, cellPadding: 2, valign: "middle", lineColor: [155,155,155], lineWidth: 0.2, overflow: "linebreak" },
    headStyles: { fillColor: colors.tint, textColor: [40,40,40], minCellHeight: 10, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 67 }, 1: { cellWidth: 22 }, 2: { cellWidth: 33 }, 3: { cellWidth: 27 }, 4: { cellWidth: 33 } },
    rowPageBreak: "avoid",
    showHead: "everyPage",
    willDrawPage: drawTop,
  })
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    doc.setTextColor(90, 90, 90).setFont("helvetica", "normal").setFontSize(8)
    const prefix = pdfFooterPrefix(options.businessId)
    doc.text(fit(`${prefix}${t("count_sheet_page")} ${page}/${pages}`, 182, 8), 196, 289, { align: "right" })
  }
  return { doc, filename: `${safeFilePart(t("count_sheet_title"))}_${date.toISOString().slice(0, 10)}_${safeFilePart(id)}.pdf` }
}

export async function downloadInventoryCountSheet(options: CountSheetOptions, stillAllowed: () => boolean | Promise<boolean>): Promise<void> {
  if (options.language === "zh") {
    await ensureCjkPdfFont()
    if (!isCjkPdfFontActive()) throw new Error("Chinese PDF font unavailable")
  }
  if (!(await stillAllowed())) throw new Error("Count sheet export scope changed")
  const { doc, filename } = buildInventoryCountSheet(options)
  if (!(await stillAllowed())) throw new Error("Count sheet export scope changed")
  doc.save(filename)
  recordPdfExport("inventory", options.businessId, { variant: "count-sheet" })
}
