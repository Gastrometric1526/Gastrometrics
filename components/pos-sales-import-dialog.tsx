"use client"

import { documentKind } from "@/lib/file-text"
import { useMemo, useState } from "react"
import { v4 as uuidv4 } from "uuid"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  UploadCloud,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { logActivity, importFormat } from "@/lib/services/activity-log"
// Excel se carga al elegir el archivo, no al abrir el diálogo (docs/359).
import { formatCurrency } from "@/lib/currency"
import { findBestNameMatch, normalizeName } from "@/lib/utils/name-match"
import { modifiersUnitCost, splitModifiers, type SaleModifier } from "@/lib/pos-modifiers"
import {
  getPOSColumnMappings,
  savePOSColumnMapping,
  deletePOSColumnMapping,
  getDishNameMappings,
  saveDishNameMapping,
  addSalesImport,
  getSalesImports,
  ensureSalesImportsLoaded,
  ensurePOSColumnMappingLoaded,
  ensureDishNameMappingsLoaded,
} from "@/lib/storage/sales-imports"
import type { Recipe } from "@/types/recipe"
import { findImportOverlaps } from "@/lib/sales-import-overlap"
import { formatDate, toIsoDate } from "@/lib/date-format"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { applyTax, taxSpecFor } from "@/lib/tax"
import { getTaxProfile } from "@/lib/storage/tax-profile"
import type { SalesImport, SalesImportLine, POSColumnMapping, DateFormatHint } from "@/types/sales-import"
import { useLanguage } from "@/contexts/language-context"

interface POSSalesImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  businessId: string
  recipes: Recipe[]
  onImported: (salesImport: SalesImport) => void
}

type Step = "upload" | "mapping" | "review"

const NONE_VALUE = "__none__"

// BUG CORREGIDO: antes se hacia `.replace(",",".")` a secas, que solo reemplaza
// la PRIMERA coma — un numero con separador de miles ("1,234.56"o"1.234,56")
// quedaba mal interpretado y podia inflar o truncar la cifra por un factor de
// ~1000. Esta funcion detecta cual separador es el decimal (el que aparece al
// final) y elimina el resto como separador de miles.
function parseLocaleNumber(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined || raw === "") return 0
  if (typeof raw === "number") return raw
  let s = String(raw)
    .trim()
    .replace(/[^0-9.,-]/g, "")
  if (!s) return 0

  const hasComma = s.includes(",")
  const hasDot = s.includes(".")

  if (hasComma && hasDot) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".")
    } else {
      s = s.replace(/,/g, "")
    }
  } else if (hasComma) {
    const parts = s.split(",")
    s = parts.length === 2 && parts[1].length <= 2 ? parts.join(".") : s.replace(/,/g, "")
  }

  const n = Number.parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

// BUG CORREGIDO: no habia ningun filtro para filas en blanco o filas resumen
// ("TOTAL","SUBTOTAL", etc.) que muchos POS agregan al final del reporte — una
// fila asi se colaba como un"plato"mas con toda la venta del periodo, doblando
// (o mas) los ingresos totales sin ningun aviso al usuario.
// MEJORADO: ahora detecta palabras clave de resumen en los 6 idiomas soportables:
// - Español: total, subtotal, gran total, resumen, suma
// - Inglés: total, subtotal, grand total, summary
// - Danés: total, beløb, i alt
// - Francés: total, sous-total, somme, résumé
// - Portugués: total, subtotal, soma, resumo
// - Chino: 总计, 小计, 合计, 汇总
const SUMMARY_ROW_PATTERN = /^(total|subtotal|grand?\s*total|resumen|suma|beløb|i\s*alt|sous-total|somme|résumé|sous\s*total|soma|resumo|总计|小计|合计|汇总)s?\s*:?$/i

function isSummaryOrBlankRow(rawDishName: string): boolean {
  const trimmed = rawDishName.trim()
  if (!trimmed) return true
  return SUMMARY_ROW_PATTERN.test(trimmed)
}

// BUG CORREGIDO (hallazgo de uso real): las fechas del archivo se le pasaban tal
// cual a `new Date(string)`, que en el navegador asume MM/DD/AAAA sin avisar —
// "03/04/2026" se leia como 4 de marzo en vez de 3 de abril para cualquier POS que
// exporte DD/MM/AAAA (la norma fuera de EE.UU., incluida Centroamerica). Ahora se
// detecta el formato real mirando los valores de la columna (si algun dia/mes pasa
// de 12, ya sabemos cual es cual) y se puede corregir a mano si la detteccion
// automatica no alcanza (fechas ambiguas, todos los dias <=12).
function detectDateFormat(samples: string[]): "DMY" | "MDY" | "YMD" {
  for (const raw of samples) {
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(raw.trim())) return "YMD"
  }
  for (const raw of samples) {
    const m = raw.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
    if (!m) continue
    const a = Number.parseInt(m[1], 10)
    const b = Number.parseInt(m[2], 10)
    if (a > 12) return "DMY"
    if (b > 12) return "MDY"
  }
  // Ambiguo (todos los valores de muestra tienen dia y mes <=12) — DMY por default,
  // es la convencion de la region que usa esta app (Centroamerica), no la de EE.UU.
  return "DMY"
}

function parseLocaleDate(raw: string, format: "DMY" | "MDY" | "YMD"): Date | null {
  const s = raw.trim()
  if (!s) return null

  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
    return Number.isNaN(d.getTime()) ? null : d
  }

  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
  if (!m) {
    // Formato no numerico reconocible (p.ej. "14 Sep 2026") — se deja que el
    // navegador lo intente, no es ambiguo de la misma forma que dd/mm vs mm/dd.
    const d = new Date(s)
    return Number.isNaN(d.getTime()) ? null : d
  }

  const n1 = Number.parseInt(m[1], 10)
  const n2 = Number.parseInt(m[2], 10)
  const day = format === "MDY" ? n2 : n1
  const month = format === "MDY" ? n1 : n2
  let year = Number.parseInt(m[3], 10)
  if (m[3].length === 2) year += year < 70 ? 2000 : 1900

  const d = new Date(year, month - 1, day)
  return Number.isNaN(d.getTime()) ? null : d
}

export function POSSalesImportDialog({
  open,
  onOpenChange,
  businessId,
  recipes,
  onImported,
}: POSSalesImportDialogProps) {
  const { toast } = useToast()
  const { user } = useAuth()
  const { t, language } = useLanguage()
  const [confirmOverlap, overlapDialog] = useConfirmDialog()
  const [step, setStep] = useState<Step>("upload")
  const [isDragOver, setIsDragOver] = useState(false)
  const [fileName, setFileName] = useState("")
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([])
  const [headers, setHeaders] = useState<string[]>([])
  const [isParsing, setIsParsing] = useState(false)

  const [dateColumn, setDateColumn] = useState<string>(NONE_VALUE)
  const [dishColumn, setDishColumn] = useState<string>(NONE_VALUE)
  const [quantityColumn, setQuantityColumn] = useState<string>(NONE_VALUE)
  const [priceColumn, setPriceColumn] = useState<string>(NONE_VALUE)
  // Modificadores o extras del POS (docs/261), opcional.
  const [modifiersColumn, setModifiersColumn] = useState<string>(NONE_VALUE)
  const [dateFormat, setDateFormat] = useState<DateFormatHint>("auto")

  // Plantillas de mapeo guardadas para este negocio (una por POS, con nombre —
  // antes solo existia una por negocio, sin nombre, ver types/sales-import.ts).
  // templateId null = "Nueva plantilla"; distinto de null = editando una existente.
  const [templates, setTemplates] = useState<POSColumnMapping[]>([])
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [templateName, setTemplateName] = useState("")

  // recipeId elegido manualmente por fila no emparejada automaticamente, por nombre crudo normalizado
  const [manualMatches, setManualMatches] = useState<Record<string, string>>({})

  const reset = () => {
    setStep("upload")
    setFileName("")
    setRawRows([])
    setHeaders([])
    setDateColumn(NONE_VALUE)
    setDishColumn(NONE_VALUE)
    setQuantityColumn(NONE_VALUE)
    setPriceColumn(NONE_VALUE)
    setModifiersColumn(NONE_VALUE)
    setDateFormat("auto")
    setTemplateId(null)
    setTemplateName("")
    setManualMatches({})
  }

  const handleClose = () => {
    reset()
    onOpenChange(false)
  }

  const applyTemplate = (template: POSColumnMapping, detectedHeaders: string[]) => {
    setTemplateId(template.id)
    setTemplateName(template.name)
    setDateColumn(
      template.dateColumn && detectedHeaders.includes(template.dateColumn) ? template.dateColumn : NONE_VALUE,
    )
    setDishColumn(detectedHeaders.includes(template.dishColumn) ? template.dishColumn : NONE_VALUE)
    setQuantityColumn(detectedHeaders.includes(template.quantityColumn) ? template.quantityColumn : NONE_VALUE)
    setPriceColumn(
      template.priceColumn && detectedHeaders.includes(template.priceColumn) ? template.priceColumn : NONE_VALUE,
    )
    setModifiersColumn(
      template.modifiersColumn && detectedHeaders.includes(template.modifiersColumn) ? template.modifiersColumn : NONE_VALUE,
    )
    setDateFormat(template.dateFormat || "auto")
  }

  const processFile = async (file: File) => {
    // Cualquier hoja de cálculo (Excel, OpenDocument, Numbers, CSV, texto…), docs/345.
    const validExt = documentKind(file) === "spreadsheet" || /\.(txt|html?)$/i.test(file.name)
    if (!validExt) {
      toast({
        title: t("posi_toast_invalid_file_title"),
        description: t("posi_toast_invalid_file_desc"),
        variant: "destructive",
      })
      return
    }

    setIsParsing(true)
    try {
      const { parseExcelFile } = await import("@/lib/excel-utils")
      const rows = await parseExcelFile(file)
      if (!rows || rows.length === 0) {
        toast({
          title: t("posi_toast_empty_file_title"),
          description: t("posi_toast_empty_file_desc"),
          variant: "destructive",
        })
        setIsParsing(false)
        return
      }

      const detectedHeaders = Object.keys(rows[0])
      setHeaders(detectedHeaders)
      setRawRows(rows)
      setFileName(file.name)

      // Carga real desde Supabase (ver docs/60) antes de leer la caché en memoria.
      await Promise.all([ensurePOSColumnMappingLoaded(businessId), ensureDishNameMappingsLoaded(businessId)])

      // Intenta reusar alguna plantilla guardada de una importacion anterior; si los
      // encabezados de una coinciden, salta directo a la revision (casi de un solo
      // clic). Con mas de una coincidencia, usa la mas reciente.
      const savedTemplates = getPOSColumnMappings(businessId)
      setTemplates(savedTemplates)
      const matchingTemplate = [...savedTemplates]
        .filter((m) => m.dishColumn && detectedHeaders.includes(m.dishColumn) && detectedHeaders.includes(m.quantityColumn))
        .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))[0]

      if (matchingTemplate) {
        applyTemplate(matchingTemplate, detectedHeaders)
        setStep("review")
      } else {
        // Adivina columnas por nombre, soportando los 6 idiomas soportables.
        // Si falla el guess, el usuario puede mapear manualmente en el paso "mapping".
        const guess = (candidates: string[]) =>
          detectedHeaders.find((h) => candidates.some((c) => h.toLowerCase().includes(c))) || NONE_VALUE
        // Español | Inglés | Danés | Francés (mismo "date" que en inglés) | Portugués | Chino
        setDateColumn(guess(["fecha", "date", "dato", "data", "日期"]))
        setDishColumn(guess(["plato", "producto", "item", "articulo", "dish", "product", "artikel", "plat", "prato", "菜"]))
        setQuantityColumn(guess(["cantidad", "cant", "qty", "unidades", "quantity", "mængde", "quantité", "quantidade", "数量"]))
        setPriceColumn(guess(["precio", "price", "monto", "total", "pris", "prix", "preço", "价格"]))
        setModifiersColumn(guess(["modific", "modifier", "extras", "adicional", "complement", "tilvalg", "opções", "opciones", "options", "加料", "配料"]))
        setDateFormat("auto")
        setTemplateId(null)
        // Nombre por default a partir del archivo — para que rara vez quede vacio,
        // pero se puede cambiar por algo mas reconocible como "Toast" o "SoftRestaurant".
        setTemplateName(file.name.replace(/\.(xlsx|xls|csv|txt)$/i, ""))
        setStep("mapping")
      }
    } catch (error: any) {
      console.error("Error parsing POS sales file:", error)
      toast({
        title: t("posi_toast_parse_error_title"),
        description: t("posi_toast_parse_error_desc"),
        variant: "destructive",
      })
    } finally {
      setIsParsing(false)
    }
  }

  const handleSelectTemplate = (value: string) => {
    if (value === NONE_VALUE) {
      setTemplateId(null)
      setTemplateName("")
      setDateColumn(NONE_VALUE)
      setDishColumn(NONE_VALUE)
      setQuantityColumn(NONE_VALUE)
      setPriceColumn(NONE_VALUE)
      setDateFormat("auto")
      return
    }
    const template = templates.find((tpl) => tpl.id === value)
    if (template) applyTemplate(template, headers)
  }

  const handleDeleteTemplate = async (id: string) => {
    await deletePOSColumnMapping(id, businessId)
    setTemplates((prev) => prev.filter((tpl) => tpl.id !== id))
    if (templateId === id) handleSelectTemplate(NONE_VALUE)
  }

  const dateSamples = useMemo(() => {
    if (dateColumn === NONE_VALUE) return []
    return rawRows
      .slice(0, 20)
      .map((r) => String(r[dateColumn] ?? ""))
      .filter(Boolean)
  }, [rawRows, dateColumn])

  const detectedDateFormat = useMemo(() => detectDateFormat(dateSamples), [dateSamples])
  const effectiveDateFormat: "DMY" | "MDY" | "YMD" = dateFormat === "auto" ? detectedDateFormat : dateFormat
  const dateFormatPreview = useMemo(() => {
    if (!dateSamples[0]) return null
    const parsed = parseLocaleDate(dateSamples[0], effectiveDateFormat)
    return parsed ? formatDate(parsed) : null
  }, [dateSamples, effectiveDateFormat, language])

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) processFile(file)
  }

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processFile(file)
  }

  // ============== EMPAREJAMIENTO PLATO -> RECETA ==============
  const dishMappings = useMemo(() => getDishNameMappings(businessId), [businessId, step])

  const parsedLines = useMemo(() => {
    if (dishColumn === NONE_VALUE || quantityColumn === NONE_VALUE) return []

    return rawRows
      .filter((row) => !isSummaryOrBlankRow(String(row[dishColumn] ?? "")))
      .map((row, index) => {
        const rawDishName = String(row[dishColumn] ?? "").trim()
        const quantity = parseLocaleNumber(row[quantityColumn])
        const priceRaw = priceColumn !== NONE_VALUE ? row[priceColumn] : undefined
        const unitPrice = priceRaw !== undefined && priceRaw !== "" ? parseLocaleNumber(priceRaw) : null
        const dateRaw = dateColumn !== NONE_VALUE ? row[dateColumn] : undefined

        const normalized = normalizeName(rawDishName)
        const learnedMatch = dishMappings.find((m) => m.normalizedPosName === normalized)
        const manualRecipeId = manualMatches[normalized]
        const autoMatch = !learnedMatch && !manualRecipeId ? findBestNameMatch(rawDishName, recipes) : null

        const matchedRecipeId = manualRecipeId || learnedMatch?.recipeId || autoMatch?.id || null
        const recipe = matchedRecipeId ? recipes.find((r) => r.id === matchedRecipeId) : undefined

        const effectiveUnitPrice = unitPrice ?? recipe?.unitPrice ?? 0
        const revenue = quantity * effectiveUnitPrice

        // Extras del POS (docs/261): no suman venta (ya van en el precio del plato), sí costo.
        const modifiers: SaleModifier[] =
          modifiersColumn !== NONE_VALUE
            ? splitModifiers(String(row[modifiersColumn] ?? "")).map((m) => {
                const key = normalizeName(m.name)
                const learned = dishMappings.find((d) => d.normalizedPosName === key)
                const manual = manualMatches[key]
                const auto = !learned && !manual ? findBestNameMatch(m.name, recipes) : null
                return { name: m.name, quantity: m.quantity, recipeId: manual || learned?.recipeId || auto?.id || null }
              })
            : []
        const theoreticalCost = (recipe ? quantity * (recipe.costPerServing || 0) : 0) + quantity * modifiersUnitCost(modifiers, recipes)

        return {
          rowIndex: index,
          rawDishName,
          normalized,
          quantity,
          unitPrice,
          dateRaw: dateRaw ? String(dateRaw) : null,
          recipeId: matchedRecipeId,
          recipeName: recipe?.name,
          revenue,
          theoreticalCost,
          modifiers,
        }
      })
  }, [rawRows, dishColumn, quantityColumn, priceColumn, dateColumn, modifiersColumn, recipes, dishMappings, manualMatches])

  // Modificadores distintos del archivo, para unirlos a una receta una sola vez.
  const modifierSummary = useMemo(() => {
    const map = new Map<string, { name: string; recipeId: string | null; count: number }>()
    for (const line of parsedLines) {
      for (const m of line.modifiers) {
        const key = normalizeName(m.name)
        const prev = map.get(key)
        map.set(key, { name: prev?.name ?? m.name, recipeId: m.recipeId, count: (prev?.count ?? 0) + line.quantity * m.quantity })
      }
    }
    return [...map.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.count - a.count)
  }, [parsedLines])

  const unmatchedCount = parsedLines.filter((l) => !l.recipeId).length
  const matchedCount = parsedLines.length - unmatchedCount

  const canGoToReview = dishColumn !== NONE_VALUE && quantityColumn !== NONE_VALUE

  const handleManualMatch = (normalized: string, recipeId: string) => {
    setManualMatches((prev) => ({ ...prev, [normalized]: recipeId === NONE_VALUE ? "" : recipeId }))
  }

  const handleConfirm = async () => {
    if (parsedLines.length === 0) return

    await savePOSColumnMapping(
      {
        id: templateId || uuidv4(),
        name: templateName.trim() || t("posi_template_default_name"),
        businessId,
        dateColumn: dateColumn !== NONE_VALUE ? dateColumn : null,
        dishColumn,
        quantityColumn,
        priceColumn: priceColumn !== NONE_VALUE ? priceColumn : null,
        modifiersColumn: modifiersColumn !== NONE_VALUE ? modifiersColumn : null,
        dateFormat,
        updatedAt: new Date().toISOString(),
      },
      businessId,
    )

    // Aprende las vinculaciones nuevas (manuales o automaticas exactas) para la proxima vez,
    // también las de los modificadores (docs/261).
    const learnedModifiers = modifierSummary.filter((m) => m.recipeId).map((m) => ({ normalized: m.key, recipeId: m.recipeId }))
    await Promise.all(
      [...parsedLines, ...learnedModifiers]
        .filter((line) => line.recipeId && line.normalized)
        .map((line) =>
          saveDishNameMapping(
            {
              businessId,
              normalizedPosName: line.normalized,
              recipeId: line.recipeId!,
              updatedAt: new Date().toISOString(),
            },
            businessId,
          ),
        ),
    )

    // Cada venta guarda su impuesto del día (docs/435). Si el negocio lo suma aparte, el importe
    // del reporte se toma como venta sin impuesto.
    const taxProfile = getTaxProfile(businessId)
    const taxFor = (recipeId: string | null, revenue: number, day: string): Partial<SalesImportLine> => {
      if (!recipeId && !taxProfile) return {}
      const spec = taxSpecFor({ recipe: recipes.find((r) => r.id === recipeId) }, recipes, taxProfile, day)
      return spec.added ? { netOfTax: true } : { tax: applyTax(revenue, spec).stored }
    }

    const lines: SalesImportLine[] = parsedLines.map((l) => {
      const lineDate = l.dateRaw ? parseLocaleDate(l.dateRaw, effectiveDateFormat) : null
      return {
        id: uuidv4(),
        rawDishName: l.rawDishName,
        recipeId: l.recipeId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        revenue: l.revenue,
        theoreticalCost: l.theoreticalCost,
        date: lineDate ? lineDate.toISOString() : null,
        ...taxFor(l.recipeId, l.revenue, toIsoDate(lineDate ?? new Date())),
        ...(l.modifiers.length ? { modifiers: l.modifiers } : {}),
      }
    })

    const dates = parsedLines.map((l) => l.dateRaw).filter(Boolean) as string[]
    const parsedDates = dates
      .map((d) => parseLocaleDate(d, effectiveDateFormat))
      .filter((d): d is Date => d !== null)
    const periodStart =
      parsedDates.length > 0 ? new Date(Math.min(...parsedDates.map((d) => d.getTime()))).toISOString() : null
    const periodEnd =
      parsedDates.length > 0 ? new Date(Math.max(...parsedDates.map((d) => d.getTime()))).toISOString() : null

    const salesImport: SalesImport = {
      id: uuidv4(),
      businessId,
      fileName,
      importedAt: new Date().toISOString(),
      periodStart,
      periodEnd,
      totalRevenue: lines.reduce((sum, l) => sum + l.revenue, 0),
      totalTheoreticalCost: lines.reduce((sum, l) => sum + l.theoreticalCost, 0),
      lineCount: lines.length,
      unmatchedDishNames: Array.from(new Set(parsedLines.filter((l) => !l.recipeId).map((l) => l.rawDishName))),
      lines,
    }

    // Auditoría (docs/380): el mismo archivo o días ya importados se sumarían dos veces. Se pregunta.
    await ensureSalesImportsLoaded(businessId).catch(() => null)
    const overlaps = findImportOverlaps(getSalesImports(businessId), salesImport)
    if (overlaps.length > 0) {
      const sameFile = overlaps.some((o) => o.reason === "same_file")
      const period =
        periodStart && periodEnd ? `${formatDate(periodStart)} – ${formatDate(periodEnd)}` : ""
      const ok = await confirmOverlap(
        (sameFile ? t("posi_overlap_same_file_desc") : t("posi_overlap_period_desc"))
          .replace("{files}", Array.from(new Set(overlaps.map((o) => o.fileName))).join(", "))
          .replace("{period}", period),
        { title: t("posi_overlap_title"), confirmLabel: t("posi_overlap_confirm") },
      )
      if (!ok) return
    }

    await addSalesImport(salesImport, businessId)
    onImported(salesImport)

    if (user) {
      logActivity({
        user,
        businessId: businessId && businessId !== "main" ? businessId : null,
        module: "estadisticas",
        action: "imported",
        entityLabel: fileName || undefined,
        metadata: { count: lines.length, format: importFormat({ name: fileName }) },
      })
    }

    toast({
      title: t("posi_toast_imported_title"),
      description: t("posi_toast_imported_desc")
        .replace("{lines}", String(lines.length))
        .replace("{matched}", String(matchedCount)),
    })

    handleClose()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(o) : handleClose())}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {t("posi_title")}
          </DialogTitle>
          <DialogDescription>
            {step === "upload" && t("posi_desc_upload")}
            {step === "mapping" && t("posi_desc_mapping")}
            {step === "review" && t("posi_desc_review")}
          </DialogDescription>
        </DialogHeader>

        {step === "upload" && (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragOver(true)
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-lg p-10 flex flex-col items-center justify-center gap-3 text-center transition-colors ${
              isDragOver ? "border-primary bg-primary/5" : "border-border"
            }`}
          >
            <UploadCloud className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium">{t("posi_drop_text")}</p>
            <p className="text-sm text-muted-foreground">{t("posi_drop_subtext")}</p>
            <input
              type="file"
              className="hidden"
              id="pos-sales-file-input"
              onChange={handleFileInput}
            />
            <Button asChild variant="outline" disabled={isParsing}>
              <label htmlFor="pos-sales-file-input" className="cursor-pointer">
                {isParsing ? t("posi_processing") : t("posi_select_file")}
              </label>
            </Button>
          </div>
        )}

        {step === "mapping" && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {t("posi_file_prefix")} <span className="font-medium text-foreground">{fileName}</span> ·{""}
              {t("posi_rows_detected").replace("{count}", String(rawRows.length))}
            </p>

            {templates.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("posi_template_label")}</label>
                <Select value={templateId || NONE_VALUE} onValueChange={handleSelectTemplate}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>{t("posi_template_new")}</SelectItem>
                    {templates.map((tpl) => (
                      <SelectItem key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-sm font-medium">{t("posi_template_name_label")}</label>
              <div className="flex gap-2">
                <Input
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder={t("posi_template_name_placeholder")}
                  className="flex-1"
                />
                {templateId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => handleDeleteTemplate(templateId)}
                    title={t("posi_template_delete")}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("posi_col_dish_label")}</label>
                <Select value={dishColumn} onValueChange={setDishColumn}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("posi_choose_column_placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {headers.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("posi_col_quantity_label")}</label>
                <Select value={quantityColumn} onValueChange={setQuantityColumn}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("posi_choose_column_placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {headers.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("posi_col_date_label")}</label>
                <Select value={dateColumn} onValueChange={setDateColumn}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("posi_no_date")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>{t("posi_no_date")}</SelectItem>
                    {headers.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("posi_col_price_label")}</label>
                <Select value={priceColumn} onValueChange={setPriceColumn}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("posi_use_recipe_price")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>{t("posi_use_recipe_price")}</SelectItem>
                    {headers.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 col-span-2">
                <label className="text-sm font-medium">{t("posi_col_modifiers_label")}</label>
                <Select value={modifiersColumn} onValueChange={setModifiersColumn}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("posi_no_modifiers")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>{t("posi_no_modifiers")}</SelectItem>
                    {headers.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{t("posi_modifiers_hint")}</p>
              </div>
            </div>

            {dateColumn !== NONE_VALUE && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("posi_date_format_label")}</label>
                <Select value={dateFormat} onValueChange={(v) => setDateFormat(v as DateFormatHint)}>
                  <SelectTrigger className="w-full sm:w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">
                      {t("posi_date_format_auto")} ({t(detectedDateFormat === "DMY" ? "posi_date_format_dmy" : detectedDateFormat === "MDY" ? "posi_date_format_mdy" : "posi_date_format_ymd")})
                    </SelectItem>
                    <SelectItem value="DMY">{t("posi_date_format_dmy")}</SelectItem>
                    <SelectItem value="MDY">{t("posi_date_format_mdy")}</SelectItem>
                    <SelectItem value="YMD">{t("posi_date_format_ymd")}</SelectItem>
                  </SelectContent>
                </Select>
                {dateFormatPreview && (
                  <p className="text-xs text-muted-foreground">
                    {t("posi_date_format_preview").replace("{raw}", dateSamples[0]).replace("{parsed}", dateFormatPreview)}
                  </p>
                )}
              </div>
            )}

            <div className="border rounded-md">
              <ScrollArea className="h-40">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {headers.map((h) => (
                        <TableHead key={h} className="whitespace-nowrap">
                          {h}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rawRows.slice(0, 8).map((row, i) => (
                      <TableRow key={i}>
                        {headers.map((h) => (
                          <TableCell key={h} className="whitespace-nowrap text-xs">
                            {String(row[h])}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </div>
          </div>
        )}

        {step === "review" && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <Badge variant="outline" className="gap-1.5 py-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                {t("posi_matched_badge").replace("{count}", String(matchedCount))}
              </Badge>
              {unmatchedCount > 0 && (
                <Badge variant="outline" className="gap-1.5 py-1.5 text-warning">
                  <AlertCircle className="h-3.5 w-3.5" />
                  {t("posi_unmatched_badge").replace("{count}", String(unmatchedCount))}
                </Badge>
              )}
            </div>

            <div className="border rounded-md">
              <ScrollArea className="h-80">
                <Table>
                  <TableHeader className="sticky top-0 bg-background">
                    <TableRow>
                      <TableHead>{t("posi_table_dish_pos")}</TableHead>
                      <TableHead>{t("posi_table_linked_recipe")}</TableHead>
                      <TableHead className="text-right">{t("posi_table_qty")}</TableHead>
                      <TableHead className="text-right">{t("posi_table_revenue")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parsedLines.map((line) => (
                      <TableRow key={line.rowIndex}>
                        <TableCell className="text-sm">{line.rawDishName}</TableCell>
                        <TableCell>
                          {line.recipeId ? (
                            <span className="text-sm text-foreground">{line.recipeName}</span>
                          ) : (
                            <Select
                              value={manualMatches[line.normalized] || NONE_VALUE}
                              onValueChange={(v) => handleManualMatch(line.normalized, v)}
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder={t("posi_unlinked_placeholder")} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NONE_VALUE}>{t("posi_unlinked_placeholder")}</SelectItem>
                                {recipes.map((r) => (
                                  <SelectItem key={r.id} value={r.id}>
                                    {r.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{line.quantity}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                          {formatCurrency(line.revenue)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </div>

            {modifierSummary.length > 0 && (
              <div className="space-y-2 rounded-md border p-3">
                <p className="text-sm font-medium text-foreground">{t("posi_modifiers_title")}</p>
                <p className="text-xs text-muted-foreground">{t("posi_modifiers_review_hint")}</p>
                <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                  {modifierSummary.map((m) => (
                    <div key={m.key} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                      <span className="min-w-0 truncate text-sm">
                        {m.name} <span className="text-muted-foreground tabular-nums">× {Math.round(m.count * 100) / 100}</span>
                      </span>
                      <Select value={manualMatches[m.key] || m.recipeId || NONE_VALUE} onValueChange={(v) => handleManualMatch(m.key, v)}>
                        <SelectTrigger className="h-8 w-full text-xs sm:w-56">
                          <SelectValue placeholder={t("posi_modifier_unlinked")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE_VALUE}>{t("posi_modifier_unlinked")}</SelectItem>
                          {recipes.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="flex-row justify-between sm:justify-between">
          <div>
            {step === "mapping" && (
              <Button variant="ghost" onClick={() => setStep("upload")} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                {t("posi_back_button")}
              </Button>
            )}
            {step === "review" && (
              <Button variant="ghost" onClick={() => setStep("mapping")} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                {t("posi_back_button")}
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleClose}>
              {t("posi_cancel_button")}
            </Button>
            {step === "mapping" && (
              <Button onClick={() => setStep("review")} disabled={!canGoToReview} className="gap-2">
                {t("posi_continue_button")}
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
            {step === "review" && (
              <Button onClick={handleConfirm} disabled={parsedLines.length === 0}>
                {t("posi_confirm_button")}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
      {overlapDialog}
    </Dialog>
  )
}
