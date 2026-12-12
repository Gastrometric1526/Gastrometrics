"use client"

/**
 * Importar ingredientes (archivo, lista pegada, ticket o factura con foto): la ventana que antes vivía
 * dentro de la página de Ingredientes (docs/148, 151, 152, 222, 345, 394). Desde docs/412 es su propio
 * componente para abrirla también en la bienvenida (pedido del dueño: importar ahí mismo, sin cambiar
 * de pantalla). La lógica es la misma de siempre: solo cambió de archivo.
 */

import { useCanSeeCosts } from "@/components/cost-gate"
import type React from "react"
import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { hasFeatureAccess, useFeatureAccess, useTeamPreview } from "@/lib/plan-access"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NumericInput } from "@/components/ui/numeric-input"
import { Card, CardContent } from "@/components/ui/card"
import { StatAmount, STAT_AMOUNT_BOX } from "@/components/stat-amount"
import { StatStrip, StatStripItem } from "@/components/stat-strip"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import * as SwitchPrimitives from "@radix-ui/react-switch"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/ui/progress"
import { Checkbox } from "@/components/ui/checkbox"
import {
  ArrowLeft,
  Search,
  Plus,
  Edit,
  Trash2,
  Package,
  DollarSign,
  Filter,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Upload,
  Download,
  FileSpreadsheet,
  Settings,
  Info,
  X,
  ChevronRight,
  Truck,
  Scale,
  Ruler,
  AlertCircle,
  Lock,
  Camera,
  Receipt,
  ListChecks,
} from "lucide-react"
import { Sidebar } from "@/components/sidebar"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useNotification } from "@/hooks/use-notification"
import { formatCurrency } from "@/lib/utils/consolidated-utils"
import { FileUpload } from "@/components/file-upload"
import { MermaManagementDialog } from "@/components/merma-management-dialog"
import { matchCategoryLabel } from "@/lib/ingredient-labels"
import type { Ingredient } from "@/types/ingredient"
import { categories, units, presentations } from "@/types/ingredient"
import { getCategoryLabel, getUnitLabel, getUnitLabelFor, getPresentationLabel } from "@/lib/ingredient-labels"
import { getIngredients, saveIngredients, ensureIngredientsLoaded } from "@/lib/storage/ingredients"
import { getRecipes, ensureRecipesLoaded } from "@/lib/storage/recipes"
import type { Recipe } from "@/types/recipe"
// Excel (xlsx + exceljs, ~370 KB comprimidos) se carga al importar o exportar, no al abrir la pantalla (docs/359).
import { mapIngredientRows, splitPastedList, parseLocaleNumber, pickIngredientSheet, hasSuspiciousContent, type ImportedIngredientRow } from "@/lib/ingredient-import"
import { classifyWorkbook } from "@/lib/workbook-kind"
import { setPendingFile, takePendingFile } from "@/lib/pending-file"
import { guessCategory } from "@/lib/recipe-import/guess-category"
import { getCurrentCurrencyCode } from "@/lib/currency"
import { parseReceiptText } from "@/lib/receipt-import"
import { saveImported } from "@/lib/ingredient-import-save"
import { detectReceiptSupplier, matchImportRow, supplierKey, withReceiptAlias, type MatchResult } from "@/lib/ingredient-match"
import { SUPPORTED_LANGUAGES } from "@/lib/i18n/translations"
import { DEFAULT_SUPPLIER_NAMES } from "@/lib/i18n/default-supplier"
import { useOcrUsage } from "@/lib/ocr-usage"
import { OCR_LANG } from "@/lib/recipe-import/ocr-constants"
import { IngredientsTable } from "@/components/ingredients/ingredients-table"
import { IngredientesTour } from "@/components/page-tours"
import { convertAllIngredientsToSystem } from "@/lib/utils/calculations"
import { convertIngredientUnit, unitFactor } from "@/lib/unit-change"
import { usableContentAfterMerma } from "@/lib/merma-categories"
import { persistUnitChangeSideEffects, type UnitChange } from "@/lib/storage/unit-change"
import { updateIngredientPriceAndRecalculate, requestSubRecipePricePrompt, type RecalculationResult } from "@/lib/recalculate"
import { ActivityTracker } from "@/lib/activity-tracker"
import { trackEvent } from "@/lib/analytics/track-event"
import { logActivity, logPriceRuleChanges, importFormat, notifyAdminActivity } from "@/lib/services/activity-log"
import { IngredientAllergenFields } from "@/components/ingredient-allergen-fields"
import { AllergenReviewBanner, AllergenReviewDialog } from "@/components/allergen-review-dialog"
import { formatUnitPrice } from "@/lib/currency"
import { fileDate } from "@/lib/date-format"
import { useFormDraft } from "@/hooks/use-form-draft"
import { useContinueParam } from "@/hooks/use-continue-param"
import { DraftRestoredNotice } from "@/components/draft-restored-notice"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { DetailPanel } from "@/components/detail-panel"
import { ActionHint } from "@/components/action-hint"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import { SubrecipeTip } from "@/components/subrecipe-tip"
import { documentKind, documentText } from "@/lib/file-text"
import { BulkDeleteDialog, BulkMigrateDialog, BulkSelectBar, useBulkSelection } from "@/components/bulk-actions"
import { copyIngredientsToBusiness } from "@/lib/subrecipe/bulk-migration"
import { useAllBusinesses } from "@/lib/storage/businesses"

// Helper function for generating unique IDs
import { useIngredients } from "@/lib/storage/ingredients"

const generateUniqueId = () => Date.now().toString(36) + Math.random().toString(36).substring(2, 9)

// Sin tildes/diéresis y en mayúsculas, para comparar sin importar cómo haya escrito
// el usuario la categoría en el Excel ("Lácteos y derivados"=="LACTEOS Y DERIVADOS").
const stripAccents = (value: string): string => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim()

/**
 * Empareja la categoría que venga en el Excel importado contra las categorías reales
 * que ya ofrece la base de datos (types/ingredient.ts, `categories`) — sin importar
 * tildes, mayúsculas/minúsculas, espacios extra, o el idioma en que venga escrita
 * (matchCategoryLabel reconoce las etiquetas de los 6 idiomas seleccionables, ver
 * lib/ingredient-labels.ts). Si no hay ninguna coincidencia, cae a"OTROS"en vez de
 * fallar la fila completa.
 */
const normalizeCategory = (value: string): (typeof categories)[number] => {
  if (!value) return "OTROS"
  const normalizedValue = stripAccents(value)
  const match = categories.find((cat) => stripAccents(cat) === normalizedValue)
  if (match) return match

  const translatedMatch = matchCategoryLabel(value)
  if (translatedMatch) return translatedMatch

  // Coincidencia parcial como último recurso (ej."Lacteos"sin"y derivados").
  const partial = categories.find(
    (cat) => stripAccents(cat).includes(normalizedValue) || normalizedValue.includes(stripAccents(cat)),
  )
  return partial || "OTROS"
}

export function IngredientImportDialog({
  open,
  onOpenChange,
  businessId,
  initialFile,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  businessId: string | null
  /** Archivo que llega soltado en la página o desde Importar receta (docs/394): se abre ya leído. */
  initialFile?: File | null
  /** Al terminar: cuántos se importaron y, si el libro también trae una receta, ese archivo. */
  onImported?: (count: number, recipeFile: File | null) => void
}) {
  const router = useRouter()
  const { user } = useAuth()
  const { showSuccess, showError, showInfo } = useNotification()
  const { t, language } = useLanguage()
  const ingredients = useIngredients(businessId)
  // La lista de la pantalla se recarga sola con el aviso «ingredientsUpdated» al guardar.
  const setIngredients = (_next: Ingredient[]) => {}
  const showImportDialog = open
  const setShowImportDialog = onOpenChange
  const importedRef = useRef(0)
  const setImportedCount = (count: number) => {
    importedRef.current = count
  }
  const setRecipeFileAfter = (file: File | null) => {
    onImported?.(importedRef.current, file)
    importedRef.current = 0
  }
  const [workbookRecipe, setWorkbookRecipe] = useState<{ file: File; recipeOnly: boolean } | null>(null)
  const sendRecipeToImport = (file: File) => {
    setPendingFile("recipe", file)
    setShowImportDialog(false)
    router.push(`/mis-recetas?import=file${businessId ? `&business=${encodeURIComponent(businessId)}` : ""}`)
  }

  // Import state
  const [importFile, setImportFile] = useState<File | null>(null)
  // Filas ya interpretadas (lib/ingredient-import.ts): la vista previa muestra lo que
  // de verdad se va a importar, no las columnas crudas del archivo (docs/148).
  const [importRows, setImportRows] = useState<ImportedIngredientRow[]>([])
  const [pasteText, setPasteText] = useState("")
  // Ticket o factura (docs/151): leído con OCR; permite actualizar precios existentes
  const [fromReceipt, setFromReceipt] = useState(false)
  // De dónde salió la importación, para /admin (docs/211): archivo, lista pegada o ticket.
  // El ticket y la lista se convierten en un .txt, así que su formato real se guarda aparte.
  const importOrigin = useRef<{ source: "archivo" | "pegado" | "ticket"; format: string | null }>({ source: "archivo", format: null })
  // Libro de Excel con varias hojas (docs/152): cuál se importa
  const [importSheets, setImportSheets] = useState<{ name: string; rows: unknown[][] }[]>([])
  const [importSheet, setImportSheet] = useState(0)
  // Filas sin precio: se importan en 0 para completarlas después (migrar todo de una vez)
  const [includeNoPrice, setIncludeNoPrice] = useState(true)
  // Actualizar precios de lo que ya existe: marcado por defecto con un ticket; con un
  // Excel (p. ej. la lista del proveedor) se ofrece desmarcado (docs/152).
  const [updateExisting, setUpdateExisting] = useState(false)
  // Por plan (docs/153): crear ingredientes desde un ticket o una lista es libre en todos
  // los planes; actualizar el precio de los que ya existen es de Home Cook en adelante.
  const canImportPrices = useFeatureAccess("price_import") === true
  const logOcrRead = useOcrUsage()
  const [receiptProgress, setReceiptProgress] = useState<number | null>(null)
  const receiptCameraRef = useRef<HTMLInputElement>(null)
  const receiptFileRef = useRef<HTMLInputElement>(null)
  const [importProgress, setImportProgress] = useState(0)
  const [isImporting, setIsImporting] = useState(false)
  // docs/222: proveedor del ticket (uno para todo el ticket) y, por línea, a qué ingrediente
  // corresponde: id de uno existente, "new" (crearlo) o "skip". Sin elección, se usa lo que
  // propone lib/ingredient-match.ts; si hay duda, la línea espera a que la persona elija.
  const [receiptSupplier, setReceiptSupplier] = useState("")
  const [rowChoice, setRowChoice] = useState<Record<number, string>>({})
  useEffect(() => {
    setRowChoice({})
    if (!importFile) setReceiptSupplier("")
  }, [importFile, importSheet])

  // Process import file
  const processImportFile = async (file: File) => {
    // Cualquier formato (docs/345): una foto o un PDF se leen como ticket o factura; Word,
    // RTF, HTML o texto, como una lista pegada; el resto, como hoja de cálculo.
    setWorkbookRecipe(null)
    const kind = documentKind(file)
    if (kind === "image" || kind === "pdf") {
      setImportFile(null)
      await handleReceiptFile(file)
      return
    }
    if (kind === "word" || (kind === "text" && !/\.txt$/i.test(file.name))) {
      importOrigin.current = { source: "archivo", format: importFormat(file) }
      try {
        const rows = mapIngredientRows(splitPastedList(await documentText(file)), { currency: getCurrentCurrencyCode() })
        if (!rows.length) {
          setImportFile(null)
          showError(t("ingredientes_toast_process_error_title"), t("ingredientes_paste_empty"))
          return
        }
        setImportSheets([])
        setImportRows(rows)
        showInfo(t("ingredientes_toast_file_processed_title"), t("ingredientes_toast_file_processed_desc").replace("{count}", String(rows.length)))
      } catch {
        setImportFile(null)
        showError(t("file_unreadable_title"), t("file_unreadable_desc"))
      }
      return
    }
    importOrigin.current = { source: "archivo", format: null }
    try {
      const { parseWorkbookSheets } = await import("@/lib/excel-utils")
      const sheets = await parseWorkbookSheets(file)
      // Qué trae cada hoja (docs/394): la lista de ingredientes, una receta o las dos.
      const kinds = classifyWorkbook(sheets)
      const index = kinds.ingredientSheet >= 0 ? kinds.ingredientSheet : pickIngredientSheet(sheets)
      const recipeOnly = kinds.recipeSheets.length > 0 && kinds.ingredientSheet < 0
      setWorkbookRecipe(kinds.recipeSheets.length ? { file, recipeOnly } : null)
      setImportSheets(sheets)
      setImportSheet(index)
      // Solo una receta: sus líneas no son ingredientes con precio de compra; se ofrece importarla.
      const rows = recipeOnly ? [] : mapIngredientRows(sheets[index]?.rows ?? [], { currency: getCurrentCurrencyCode() })
      setImportRows(rows)
      if (recipeOnly) return
      showInfo(
        t("ingredientes_toast_file_processed_title"),
        t("ingredientes_toast_file_processed_desc").replace("{count}", String(rows.length)),
      )
    } catch (error) {
      console.error("Error processing file:", error)
      showError(t("ingredientes_toast_process_error_title"), t("ingredientes_toast_process_error_desc"))
    }
  }

  const changeImportSheet = (index: number) => {
    setImportSheet(index)
    setImportRows(mapIngredientRows(importSheets[index]?.rows ?? [], { currency: getCurrentCurrencyCode() }))
  }

  // Lista pegada (de Excel, Google Sheets, un correo o WhatsApp) — sin archivo (docs/148).
  const handlePasteList = () => {
    const rows = mapIngredientRows(splitPastedList(pasteText), { currency: getCurrentCurrencyCode() })
    if (!rows.length) {
      showError(t("ingredientes_toast_process_error_title"), t("ingredientes_paste_empty"))
      return
    }
    setImportRows(rows)
    importOrigin.current = { source: "pegado", format: "texto" }
    setImportFile(new File([pasteText], `${t("ingredientes_paste_source")}.txt`, { type: "text/plain" }))
  }

  /**
   * Ticket o factura de supermercado (docs/151): foto o PDF → OCR en el dispositivo →
   * productos con precio (lib/receipt-import.ts) → la misma vista previa de siempre.
   */
  const handleReceiptFile = async (file: File) => {
    setReceiptProgress(0)
    try {
      const latin = OCR_LANG[language] && OCR_LANG[language] !== "chi_sim" ? OCR_LANG[language] : "eng"
      const lang = OCR_LANG[language] || "spa"
      let text = ""
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
        const { openRecipePdf, ocrPdfPage } = await import("@/lib/recipe-import/pdf")
        const info = await openRecipePdf(file, (p) => setReceiptProgress(p * 0.3))
        text = info.pages.map((pg) => pg.text ?? "").join("\n").trim()
        if (!text) logOcrRead("receipt")
        if (!text) text = (await ocrPdfPage(file, 1, lang, latin, (p) => setReceiptProgress(0.3 + p * 0.7), { layout: "receipt" })).text
      } else {
        logOcrRead("receipt")
        const { recognizeWithLanguageCheck } = await import("@/lib/recipe-import/ocr")
        text = (await recognizeWithLanguageCheck(file, lang, latin, (p) => setReceiptProgress(p), { layout: "receipt" })).text
      }
      const rows = parseReceiptText(text, { currency: getCurrentCurrencyCode() })
      if (!rows.length) {
        showError(t("ingredientes_receipt_empty_title"), t("ingredientes_receipt_empty_desc"))
        return
      }
      setReceiptSupplier(detectReceiptSupplier(text, knownSuppliers))
      setImportRows(rows)
      setFromReceipt(true)
      setUpdateExisting(canImportPrices)
      importOrigin.current = { source: "ticket", format: importFormat(file) }
      setImportFile(new File([text], `${t("ingredientes_receipt_source")}.txt`, { type: "text/plain" }))
    } catch (error) {
      console.error("[ingredientes] Ticket:", error)
      showError(t("ingredientes_receipt_empty_title"), t("ingredientes_receipt_error_desc"))
    } finally {
      setReceiptProgress(null)
    }
  }

  const updateImportRow = (index: number, patch: Partial<ImportedIngredientRow>) =>
    setImportRows((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)))

  // Proveedores que la persona ya tiene (para leer el del ticket y elegirlo con un toque); los
  // nombres por defecto de los 6 idiomas cuentan como «sin proveedor».
  // En los 6 idiomas sin descargar sus diccionarios (docs/359).
  const supplierDefaults = useMemo(() => SUPPORTED_LANGUAGES.map((l) => DEFAULT_SUPPLIER_NAMES[l.code]), [])
  const knownSuppliers = useMemo(() => {
    const byKey = new Map<string, string>()
    for (const ing of ingredients) {
      const key = supplierKey(ing.supplier, supplierDefaults)
      if (key && !byKey.has(key)) byKey.set(key, ing.supplier.trim())
    }
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b))
  }, [ingredients, supplierDefaults])
  const rowSupplier = (row: ImportedIngredientRow) => (row.supplier || (fromReceipt ? receiptSupplier : "")).trim()

  // A qué ingrediente corresponde cada línea (docs/222).
  const matchable = useMemo(() => ingredients.filter((i) => i.category !== SUBRECIPE_CLASSIFICATION), [ingredients])
  const rowMatches = useMemo<MatchResult[]>(
    () =>
      importRows.map((row) =>
        matchImportRow(row.name || "", matchable, { supplier: supplierKey(rowSupplier(row), supplierDefaults), defaults: supplierDefaults }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [importRows, matchable, receiptSupplier, fromReceipt, supplierDefaults],
  )
  /** id del ingrediente existente, "new", "skip" o "pending" (hay que elegir). */
  const rowDecision = (index: number): string => {
    const chosen = rowChoice[index]
    if (chosen && (chosen === "new" || chosen === "skip" || ingredients.some((i) => i.id === chosen))) return chosen
    const m = rowMatches[index]
    if (!m) return "new"
    if (m.match) return m.match.id
    return m.status === "none" ? "new" : "pending"
  }
  /** Ingrediente existente elegido para la línea y si su precio se puede actualizar. */
  const existingFor = (index: number) => {
    const id = rowDecision(index)
    const existing = ingredients.find((i) => i.id === id) ?? null
    if (!existing) return null
    const row = importRows[index]
    const factor = row ? unitFactor(row.unit, existing.unit) : null
    return { existing, factor, canUpdate: updateExisting && canImportPrices && !!row && row.price > 0 && row.content > 0 && factor !== null }
  }

  // Por qué se omitiría una fila (sin precio, omitida, por elegir o ya existe), para la vista previa.
  const importSkipReason = (row: ImportedIngredientRow, index: number): string | null => {
    const decision = rowDecision(index)
    if (decision === "skip") return t("import_match_skipped")
    if (decision === "pending") return t("import_match_pending")
    if (decision !== "new") {
      const found = existingFor(index)
      if (found?.canUpdate) return null
      if (found && row.price > 0 && found.factor === null && updateExisting && canImportPrices) return t("import_match_unit_mismatch")
      return t("import_match_kept")
    }
    if (!(row.price > 0) && !(includeNoPrice && row.name)) return t("ingredientes_preview_skip_price")
    const key = (row.name || "").toLowerCase()
    if (importRows.slice(0, index).some((r, j) => (r.name || "").toLowerCase() === key && rowDecision(j) === "new")) return t("ingredientes_preview_skip_exists")
    return null
  }
  const ingredientOptionLabel = (ing: Ingredient) =>
    [ing.name, supplierKey(ing.supplier, supplierDefaults) ? ing.supplier.trim() : "", (ing.notes || "").trim().slice(0, 40)].filter(Boolean).join(" · ")

  const handleDownloadTemplate = async () => {
    try {
      // Columnas y desplegable de Categoría restringido a las categorías reales de la
      // base de datos (categories, importado de types/ingredient.ts) — ver
      // createIngredientsExcelTemplate para el detalle completo.
      const { createIngredientsExcelTemplate } = await import("@/lib/excel-utils")
      const blob = await createIngredientsExcelTemplate(categories, units)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = "plantilla-ingredientes-gastrometrics.xlsx"
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      notifyAdminActivity({ module: "ingredientes", action: "template", businessId })
      showSuccess(t("ingredientes_toast_template_downloaded_title"), t("ingredientes_toast_template_downloaded_desc"))
    } catch (error) {
      console.error("Error downloading template:", error)
      showError(
        t("ingredientes_toast_template_download_error_title"),
        t("ingredientes_toast_template_download_error_desc"),
      )
    }
  }

  // Enhanced import function with better column mapping
  const handleImport = async () => {
    if (!importFile) return

    setIsImporting(true)
    setImportProgress(0)

    try {
      const data = importRows
      const totalRows = data.length
      let importedCount = 0
      let errorCount = 0
      const newIngredients: Ingredient[] = []

      if (data.length === 0) {
        throw new Error(t("ingredientes_error_no_valid_data"))
      }

      const seen = new Set<string>()
      const priceUpdates: { id: string; price: number }[] = []
      // Nombres del ticket confirmados para un ingrediente: se recuerdan para ese proveedor.
      const aliased = new Map<string, Ingredient>()
      for (let i = 0; i < data.length; i++) {
        const row = data[i]
        // La categoría se compara contra las reales (sin tildes/mayúsculas, 6 idiomas);
        // si no coincide, entra como OTROS y se corrige desde la tabla.
        const ingredientName = row.name || `${t("ingredientes_default_name_prefix")} ${i + 1}`
        const decision = rowDecision(i)
        if (decision === "skip" || decision === "pending") continue
        if (decision !== "new") {
          // docs/222: la línea es UN ingrediente existente (el elegido o el único posible).
          // Nuevo precio llevado a su unidad y contenido neto; nunca a otros con el mismo nombre.
          const found = existingFor(i)
          if (!found) continue
          const { existing, factor, canUpdate } = found
          const base = aliased.get(existing.id) ?? existing
          const next = row.name ? withReceiptAlias(base, row.name, supplierKey(rowSupplier(row), supplierDefaults)) : base
          if (next !== base) aliased.set(existing.id, next)
          if (canUpdate && factor && !priceUpdates.some((u) => u.id === existing.id)) {
            const net = existing.pricing?.netContent || 1
            priceUpdates.push({ id: existing.id, price: Math.round(((row.price / row.content) / factor) * net * 100) / 100 })
          }
          continue
        }
        const price = row.price > 0 ? row.price : includeNoPrice ? 0 : NaN
        if (!(price >= 0) || !(row.content > 0) || (!row.name && !(row.price > 0))) {
          errorCount++
          continue
        }
        if (seen.has(ingredientName.toLowerCase())) continue
        seen.add(ingredientName.toLowerCase())
        const now = new Date().toISOString()
        newIngredients.push({
          id: generateUniqueId(),
          name: ingredientName,
          // Sin categoría en la lista: se sugiere por el nombre (mismas palabras clave que el
          // importador de recetas), en vez de mandar todo a "Otros".
          category: (row.category ? normalizeCategory(row.category) : guessCategory(ingredientName)) as any,
          unit: row.unit as any,
          presentation: undefined,
          pricing: {
            purchasePrice: price,
            netContent: row.content,
            pricePerUnit: price / row.content,
            lastUpdated: now,
          },
          supplier: rowSupplier(row) || t("ingredientes_default_supplier"),
          notes: "",
          metadata: { createdAt: now, updatedAt: now, version: 1 },
        })
        importedCount++
        if (i % 50 === 0) {
          setImportProgress((i / totalRows) * 100)
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
      }

      setImportProgress(100)

      // Update state immediately
      const updatedIngredients = [...ingredients.map((ing) => aliased.get(ing.id) ?? ing), ...newIngredients]
      setIngredients(updatedIngredients)

      // Sin precios que recalcular no se espera al servidor (docs/414): la lista ya está en pantalla.
      await saveImported(() => saveIngredients(updatedIngredients, businessId), priceUpdates.length)

      // Precios actualizados desde el ticket: misma función que al editar un precio a mano,
      // que recalcula en cascada las recetas que usan ese ingrediente.
      let updatedPrices = 0
      const priceRule = { raised: 0, kept: 0 }
      const recalcResults: RecalculationResult[] = []
      for (const update of priceUpdates) {
        try {
          const recalc = await updateIngredientPriceAndRecalculate(businessId || "main", update.id, update.price)
          recalcResults.push(recalc)
          const counts = logPriceRuleChanges(recalc.priceChanges, user, businessId || null)
          priceRule.raised += counts.raised
          priceRule.kept += counts.kept
          updatedPrices++
        } catch (error) {
          console.error("[ingredientes] No se pudo actualizar el precio:", error)
        }
      }
      if (updatedPrices > 0) {
        showSuccess(t("ingredientes_receipt_updated_title"), t("ingredientes_receipt_updated_desc").replace("{count}", String(updatedPrices)))
      }
      if (priceRule.raised + priceRule.kept > 0) {
        showSuccess(
          t("price_rule_toast_title"),
          t("price_rule_toast_desc").replace("{raised}", String(priceRule.raised)).replace("{kept}", String(priceRule.kept)),
        )
      }
      // Subrecetas con precio de venta propio cuyo costo subió (docs/164): se pregunta.
      requestSubRecipePricePrompt(businessId || "main", recalcResults)

      // Importación masiva en el registro real (docs/208, docs/211): la ve /admin con su origen,
      // formato, ingredientes nuevos y precios actualizados (un ticket puede solo actualizar precios).
      if (user && (importedCount > 0 || updatedPrices > 0)) {
        const origin = importOrigin.current
        logActivity({
          user,
          businessId: businessId && businessId !== "main" ? businessId : null,
          module: "ingredientes",
          action: "imported",
          entityLabel: origin.source === "archivo" ? importFile?.name : undefined,
          metadata: {
            count: importedCount,
            updated: updatedPrices,
            errors: errorCount,
            source: origin.source,
            format: origin.format ?? importFormat(importFile),
          },
        })
      }

      // Trigger update event for other components
      window.dispatchEvent(
        new CustomEvent("ingredientsUpdated", {
          detail: {
            businessId: businessId || "main",
            action: "import",
            count: importedCount,
          },
        }),
      )

      // Track activity for dashboard
      if (typeof window !== "undefined") {
        ActivityTracker.addActivity(
          t("ingredientes_activity_bulk_import").replace("{count}", String(importedCount)),
          "ingredient",
          businessId || undefined,
          { importedCount, errorCount, fileName: importFile.name },
        )

        ActivityTracker.addAlert(
          "success",
          t("ingredientes_toast_import_success_title"),
          t("ingredientes_activity_import_success_desc")
            .replace("{count}", String(importedCount))
            .replace("{fileName}", importFile.name),
          businessId || undefined,
        )
      }

      const message =
        errorCount > 0
          ? t("ingredientes_toast_import_success_with_errors")
              .replace("{count}", String(importedCount))
              .replace("{errorCount}", String(errorCount))
          : t("ingredientes_toast_import_success_desc").replace("{count}", String(importedCount))

      showSuccess(t("ingredientes_toast_import_success_title"), message)
      if (importedCount > 0) setImportedCount(importedCount)
      // Libro con receta además de la lista: el siguiente paso abre esa receta (docs/394).
      setRecipeFileAfter(workbookRecipe && !workbookRecipe.recipeOnly ? workbookRecipe.file : null)
      setWorkbookRecipe(null)

      setShowImportDialog(false)
      setImportFile(null)
      setImportRows([])
      setPasteText("")
      setFromReceipt(false)
      setUpdateExisting(false)
      setImportSheets([])
    } catch (error) {
      console.error("Error importing:", error)
      const errorMessage = error instanceof Error ? error.message : String(error)
      showError(
        t("ingredientes_toast_import_error_title"),
        t("ingredientes_toast_import_error_desc").replace("{message}", errorMessage),
      )

      // Track error activity
      if (typeof window !== "undefined") {
        ActivityTracker.addActivity(
          t("ingredientes_activity_import_error").replace("{fileName}", importFile?.name || ""),
          "ingredient",
          businessId || undefined,
          { error: errorMessage },
        )

        ActivityTracker.addAlert(
          "error",
          t("ingredientes_alert_import_error_title"),
          t("ingredientes_alert_import_error_desc").replace("{fileName}", importFile?.name || ""),
          businessId || undefined,
        )
      }
    } finally {
      setIsImporting(false)
      setImportProgress(0)
    }
  }

  // El lector de Excel se descarga al abrir la ventana, no al elegir el archivo (docs/414).
  useEffect(() => {
    if (open) void import("@/lib/excel-utils").catch(() => undefined)
  }, [open])

  // Archivo que llega de afuera (soltado en la página o desde Importar receta): se lee al abrir.
  const handledInitial = useRef<File | null>(null)

  useEffect(() => {
    if (!open || !initialFile || handledInitial.current === initialFile) return
    handledInitial.current = initialFile
    setImportFile(initialFile)
    void processImportFile(initialFile)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile])

  return (
    <>
      {/* Import Dialog */}
      <Dialog open={showImportDialog} onOpenChange={setShowImportDialog}>
        <DialogContent className="sm:max-w-4xl bg-card border-border max-h-[90vh] overflow-y-auto" data-journey="ing-import-dialog">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
                            {t("ingredientes_import_dialog_title")}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {t("ingredientes_import_dialog_desc")}
            </DialogDescription>
          </DialogHeader>

          <Tabs defaultValue="upload" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="upload">{t("ingredientes_tab_upload")}</TabsTrigger>
              <TabsTrigger value="template">{t("ingredientes_tab_template")}</TabsTrigger>
            </TabsList>

            <TabsContent value="upload" className="space-y-4">
              {!importFile ? (
                <div className="border-2 border-dashed border-border rounded-lg p-8 text-center">
                  <FileSpreadsheet className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2">{t("ingredientes_select_file_title")}</h3>
                  <p className="text-muted-foreground mb-4">{t("ingredientes_select_file_desc")}</p>
                  <FileUpload
                    onFileSelect={(file) => {
                      setImportFile(file)
                      processImportFile(file)
                    }}
                  />
                  <div className="mt-6 pt-6 border-t border-border text-left space-y-2">
                    <p className="text-sm font-medium text-foreground flex items-center gap-2">
                      <Receipt className="h-4 w-4 text-primary" />
                      {t("ingredientes_receipt_title")}
                    </p>
                    <p className="text-xs text-muted-foreground">{t("ingredientes_receipt_desc")}</p>
                    <input
                      ref={receiptCameraRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) handleReceiptFile(f)
                        e.target.value = ""
                      }}
                    />
                    <input
                      ref={receiptFileRef}
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) handleReceiptFile(f)
                        e.target.value = ""
                      }}
                    />
                    {receiptProgress !== null ? (
                      <div className="space-y-1.5">
                        <p className="text-xs text-muted-foreground">
                          {t("ingredientes_receipt_reading").replace("{p}", String(Math.round(receiptProgress * 100)))}
                        </p>
                        <Progress value={receiptProgress * 100} />
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" onClick={() => receiptCameraRef.current?.click()}>
                          <Camera className="h-4 w-4 mr-2" />
                          {t("ingredientes_receipt_photo")}
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => receiptFileRef.current?.click()}>
                          <Upload className="h-4 w-4 mr-2" />
                          {t("ingredientes_receipt_upload")}
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="mt-6 pt-6 border-t border-border text-left space-y-2">
                    <Label htmlFor="ingredient-paste" className="text-sm font-medium text-foreground">
                      {t("ingredientes_paste_title")}
                    </Label>
                    <Textarea
                      id="ingredient-paste"
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder={t("ingredientes_paste_placeholder")}
                      rows={5}
                      className="font-mono text-sm"
                    />
                    <div className="flex justify-end">
                      <Button type="button" variant="outline" size="sm" onClick={handlePasteList} disabled={!pasteText.trim()}>
                        {t("ingredientes_paste_button")}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg">
                    <div className="flex items-center gap-3">
                      <FileSpreadsheet className="h-8 w-8 text-primary" />
                      <div>
                        <p className="font-medium">{importFile.name}</p>
                        <p className="text-sm text-muted-foreground">{(importFile.size / 1024 / 1024).toFixed(2)} MB</p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setImportFile(null)
                        setImportRows([])
                        setFromReceipt(false)
                        setImportSheets([])
                        setWorkbookRecipe(null)
                      }}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>

                  {workbookRecipe && (
                    <div className="rounded-lg border border-primary/40 bg-primary-soft/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-sm text-foreground">
                        {t(workbookRecipe.recipeOnly ? "ingredientes_import_is_recipe" : "ingredientes_import_has_recipe")}
                      </p>
                      {workbookRecipe.recipeOnly && (
                        <Button size="sm" className="shrink-0" onClick={() => sendRecipeToImport(workbookRecipe.file)}>
                          {t("ingredientes_import_recipe_cta")}
                        </Button>
                      )}
                    </div>
                  )}

                  {importRows.length > 0 && (() => {
                    const reasons = importRows.map((row, i) => importSkipReason(row, i))
                    const ready = reasons.filter((r) => r === null).length
                    return (
                      <div className="space-y-2">
                        <h4 className="font-semibold">{t("ingredientes_preview_title")}</h4>
                        {importSheets.length > 1 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-muted-foreground">{t("ingredientes_sheet_label")}</span>
                            <Select value={String(importSheet)} onValueChange={(v) => changeImportSheet(Number(v))}>
                              <SelectTrigger className="h-8 w-full sm:w-[260px]" aria-label={t("ingredientes_sheet_label")}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {importSheets.map((sh, i) => (
                                  <SelectItem key={i} value={String(i)}>
                                    {sh.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        {importRows.some((r) => !(r.price > 0) && r.name) && (
                          <label className="flex items-center gap-2 text-sm">
                            <Checkbox checked={includeNoPrice} onCheckedChange={(v) => setIncludeNoPrice(v === true)} />
                            {t("ingredientes_include_no_price").replace(
                              "{count}",
                              String(importRows.filter((r) => !(r.price > 0) && r.name).length),
                            )}
                          </label>
                        )}
                        {(fromReceipt || importRows.some((r, i) => r.price > 0 && !!existingFor(i))) && (
                          <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                            {fromReceipt && <p className="text-xs text-muted-foreground">{t("ingredientes_receipt_review_hint")}</p>}
                            <label className={`flex items-center gap-2 text-sm ${canImportPrices ? "" : "opacity-60"}`}>
                              <Checkbox
                                checked={updateExisting && canImportPrices}
                                disabled={!canImportPrices}
                                onCheckedChange={(v) => setUpdateExisting(v === true)}
                              />
                              {t("ingredientes_receipt_update_existing")}
                            </label>
                            {!canImportPrices && (
                              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Lock className="h-3.5 w-3.5" />
                                {t("price_import_locked")}{" "}
                                <Link href="/planes" className="text-primary hover:underline">
                                  {t("price_import_see_plans")}
                                </Link>
                              </p>
                            )}
                          </div>
                        )}
                        {fromReceipt && (
                          <div className="space-y-1">
                            <Label htmlFor="receipt-supplier" className="text-sm font-medium">
                              {t("import_supplier_label")}
                            </Label>
                            <Input
                              id="receipt-supplier"
                              list="receipt-supplier-options"
                              value={receiptSupplier}
                              placeholder={t("import_supplier_placeholder")}
                              onChange={(e) => setReceiptSupplier(e.target.value)}
                              className="h-9 w-full sm:w-[320px]"
                            />
                            <datalist id="receipt-supplier-options">
                              {knownSuppliers.map((name) => (
                                <option key={name} value={name} />
                              ))}
                            </datalist>
                            <p className="text-xs text-muted-foreground">{t("import_supplier_hint")}</p>
                          </div>
                        )}
                        {(() => {
                          const pending = importRows.filter((_, i) => rowDecision(i) === "pending").length
                          return pending > 0 ? (
                            <p className="rounded-md bg-warning/10 px-3 py-2 text-sm text-foreground">
                              {t("import_match_pending_count").replace("{count}", String(pending))}
                            </p>
                          ) : null
                        })()}
                        <p className="text-sm text-muted-foreground">
                          {t("ingredientes_preview_summary")
                            .replace("{ready}", String(ready))
                            .replace("{skipped}", String(importRows.length - ready))}
                        </p>
                        <div className="border rounded-lg overflow-hidden">
                          <div className="overflow-x-auto max-h-64">
                            <table className="w-full text-sm">
                              <thead className="bg-muted">
                                <tr>
                                  <th className="p-2 text-left font-medium">{t("ingredientes_preview_col_name")}</th>
                                  <th className="p-2 text-left font-medium">{t("ingredientes_preview_col_content")}</th>
                                  <th className="p-2 text-right font-medium">{t("ingredientes_preview_col_price")}</th>
                                  <th className="p-2 text-left font-medium">{t("import_match_col")}</th>
                                  <th className="p-2 text-left font-medium">{t("ingredientes_preview_col_status")}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {importRows.slice(0, 100).map((row, index) => (
                                  <tr key={index} className={"border-t " + (reasons[index] ? "text-muted-foreground" : "")}>
                                    {/* Nombre y precio editables antes de importar (docs/151): el OCR de
                                        un ticket puede confundir un dígito o abreviar un nombre. */}
                                    <td className="p-1">
                                      <Input
                                        value={row.name}
                                        onChange={(e) => updateImportRow(index, { name: e.target.value })}
                                        className="h-8 min-w-[160px] text-sm"
                                        aria-label={t("ingredientes_preview_col_name")}
                                      />
                                    </td>
                                    <td className="p-2 whitespace-nowrap">
                                      {row.content} {getUnitLabelFor(row.unit as any, language, Number(row.content))}
                                    </td>
                                    <td className="p-1 text-right">
                                      <Input
                                        inputMode="decimal"
                                        value={row.price > 0 ? String(row.price) : ""}
                                        placeholder="—"
                                        onChange={(e) => updateImportRow(index, { price: parseLocaleNumber(e.target.value) })}
                                        className="h-8 w-24 text-right tabular-nums text-sm ml-auto"
                                        aria-label={t("ingredientes_preview_col_price")}
                                      />
                                    </td>
                                    <td className="p-1 align-top">
                                      {(() => {
                                        // docs/222: a qué ingrediente corresponde la línea.
                                        const m = rowMatches[index]
                                        const decision = rowDecision(index)
                                        const firstIds = new Set((m?.candidates ?? []).map((c) => c.id))
                                        const others = ingredients
                                          .filter((ing) => !firstIds.has(ing.id) && ing.category !== SUBRECIPE_CLASSIFICATION)
                                          .sort((a, b) => a.name.localeCompare(b.name))
                                        const note =
                                          rowChoice[index] !== undefined
                                            ? null
                                            : m?.status === "alias"
                                              ? t("import_match_alias")
                                              : m?.status === "choose"
                                                ? t("import_match_choose")
                                                : m?.status === "other-supplier"
                                                  ? t("import_match_other_supplier")
                                                  : m?.status === "suggest"
                                                    ? t("import_match_suggest")
                                                    : null
                                        return (
                                          <div className="min-w-[200px] space-y-1">
                                            <Select value={decision === "pending" ? undefined : decision} onValueChange={(v) => setRowChoice((c) => ({ ...c, [index]: v }))}>
                                              <SelectTrigger className={`h-8 w-full text-xs ${decision === "pending" ? "border-warning" : ""}`} aria-label={t("ingredientes_preview_col_status")}>
                                                <SelectValue placeholder={t("import_match_pending")} />
                                              </SelectTrigger>
                                              <SelectContent>
                                                <SelectItem value="new">{t("import_match_new")}</SelectItem>
                                                <SelectItem value="skip">{t("import_match_skip")}</SelectItem>
                                                {(m?.candidates ?? []).map((c) => (
                                                  <SelectItem key={c.id} value={c.id}>
                                                    {ingredientOptionLabel(c)}
                                                  </SelectItem>
                                                ))}
                                                {others.map((c) => (
                                                  <SelectItem key={c.id} value={c.id}>
                                                    {ingredientOptionLabel(c)}
                                                  </SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                            {note && <span className="block text-xs text-warning">{note}</span>}
                                          </div>
                                        )
                                      })()}
                                    </td>
                                    <td className="p-2 whitespace-nowrap">
                                      {reasons[index] ? (
                                        <span className="text-muted-foreground">{reasons[index]}</span>
                                      ) : (
                                        <span className="text-success">
                                          {existingFor(index)?.canUpdate
                                            ? t("ingredientes_preview_will_update")
                                            : row.price > 0
                                              ? t("ingredientes_preview_ok")
                                              : t("ingredientes_preview_no_price_ok")}
                                        </span>
                                      )}
                                      {!reasons[index] && hasSuspiciousContent(row) && (
                                        <span className="block text-xs text-warning">{t("ingredientes_preview_check_content")}</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )
                  })()}

                  {isImporting && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">{t("ingredientes_importing_label")}</span>
                        <span className="text-sm text-muted-foreground">{Math.round(importProgress)}%</span>
                      </div>
                      <Progress value={importProgress} />
                    </div>
                  )}
                </div>
              )}
            </TabsContent>

            <TabsContent value="template" className="space-y-4">
              <div className="p-6 bg-muted/30 rounded-lg">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div>
                    <h4 className="font-semibold mb-1">{t("ingredientes_template_format_title")}</h4>
                    <p className="text-sm text-muted-foreground">{t("ingredientes_template_format_desc")}</p>
                  </div>
                  <Button onClick={handleDownloadTemplate} className="gap-2 shrink-0">
                    <Download className="h-4 w-4" />
                    {t("ingredientes_download_template_button")}
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground mb-4">{t("ingredientes_template_columns_intro")}</p>
                <div className="text-sm">
                  <strong>{t("ingredientes_recognized_columns_label")}</strong>
                  <ul className="list-disc list-inside mt-2 space-y-1">
                    <li>{t("ingredientes_import_col_category")}</li>
                    <li>{t("ingredientes_import_col_name")}</li>
                    <li>{t("ingredientes_import_col_unit")}</li>
                    <li>{t("ingredientes_import_col_price")}</li>
                    <li>{t("ingredientes_import_col_content")}</li>
                    <li>{t("ingredientes_import_col_supplier")}</li>
                  </ul>
                </div>
              </div>

              <div className="p-4 bg-info-soft border border-info/30 rounded-lg">
                <div className="flex items-start gap-3">
                  <Info className="h-5 w-5 text-info mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium text-info mb-1">{t("ingredientes_import_tips_title")}</p>
                    <ul className="text-info space-y-1">
                      <li>• {t("ingredientes_import_tip_1")}</li>
                      <li>• {t("ingredientes_import_tip_2")}</li>
                      <li>• {t("ingredientes_import_tip_3")}</li>
                      <li>• {t("ingredientes_import_tip_4")}</li>
                      <li>• {t("ingredientes_import_tip_5")}</li>
                    </ul>
                  </div>
                </div>
              </div>
            </TabsContent>
          </Tabs>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowImportDialog(false)}>
              {t("common_cancel")}
            </Button>
            <Button
              onClick={handleImport}
              disabled={!importFile || isImporting}
            >
              {isImporting ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                  {t("ingredientes_importing_button_label")}
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 mr-2" />
                  {t("ingredientes_import_submit_button")}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
