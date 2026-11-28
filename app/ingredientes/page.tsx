"use client"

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
  Tag,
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
import { guessCategory } from "@/lib/recipe-import/guess-category"
import { getCurrentCurrencyCode } from "@/lib/currency"
import { parseReceiptText } from "@/lib/receipt-import"
import { detectReceiptSupplier, matchImportRow, supplierKey, withReceiptAlias, type MatchResult } from "@/lib/ingredient-match"
import { SUPPORTED_LANGUAGES } from "@/lib/i18n/translations"
import { DEFAULT_SUPPLIER_NAMES } from "@/lib/i18n/default-supplier"
import { useOcrUsage } from "@/lib/ocr-usage"
import { OCR_LANG } from "@/lib/recipe-import/ocr"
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
const generateUniqueId = () => Date.now().toString(36) + Math.random().toString(36).substring(2, 9)

type Translator = ReturnType<typeof useLanguage>["t"]

// Sort options (traducidos en tiempo de render, ver getSortOptions más abajo)
const getSortOptions = (t: Translator) => [
  { value: "name", label: t("ingredientes_sort_name_asc") },
  { value: "name-desc", label: t("ingredientes_sort_name_desc") },
  { value: "cost", label: t("ingredientes_sort_cost_asc") },
  { value: "cost-desc", label: t("ingredientes_sort_cost_desc") },
  { value: "category", label: t("ingredientes_sort_category") },
  { value: "supplier", label: t("ingredientes_sort_supplier") },
  { value: "recent", label: t("ingredientes_sort_recent") },
]

// Form steps for ingredient wizard (traducidos en tiempo de render, ver getFormSteps más abajo)
const getFormSteps = (t: Translator) => [
  { id: "basic", title: t("ingredientes_step_basic_title"), icon: Package },
  { id: "pricing", title: t("ingredientes_step_pricing_title"), icon: DollarSign },
  { id: "supplier", title: t("ingredientes_step_supplier_title"), icon: Truck },
  { id: "additional", title: t("ingredientes_step_additional_title"), icon: Info },
]

// Columnas, números y listas pegadas de la importación: lib/ingredient-import.ts (docs/148).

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


// Borrador del ingrediente nuevo (docs/171): vale la pena guardarlo si ya tiene algo escrito.
type IngredientDraft = { formData: Partial<Ingredient>; currentStep: number }
function isIngredientDraftMeaningful(d: IngredientDraft): boolean {
  const f = d.formData || {}
  return (f.name || "").trim() !== "" || (f.pricing?.purchasePrice || 0) > 0 || (f.supplier || "").trim() !== "" || (f.notes || "").trim() !== ""
}

export default function IngredientesPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business")
  const { isLoggedIn, authChecked, user } = useAuth()
  const canAccessMerma = useFeatureAccess("merma")
  const canAccessIngredients = useFeatureAccess("ingredients")
  const { showSuccess, showError, showInfo } = useNotification()
  const { t, language } = useLanguage()
  // Precios de compra, costo promedio y valor solo para quien puede ver costos (docs/304).
  const seeCosts = useCanSeeCosts()
  // Pregunta de recálculo con la ventana de la app, no window.confirm (docs/218).
  const [askConfirm, confirmDialog] = useConfirmDialog()

  const sortOptions = useMemo(() => getSortOptions(t), [t])
  const FORM_STEPS = useMemo(() => getFormSteps(t), [t])

  // State management
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  // Solo para calcular que recetas se afectan al borrar un ingrediente (ver mas
  // abajo) — esta pantalla no muestra ni edita recetas directamente.
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("Todas")
  const [sortBy, setSortBy] = useState("name")

  // Dialog states
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [showEditDialog, setShowEditDialog] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  // Tras importar ingredientes, se sugiere el siguiente paso: traer las recetas (docs/148).
  const [importedCount, setImportedCount] = useState(0)
  // ?import=1 (desde "Tu camino" del Dashboard): abre directo la importación.
  useEffect(() => {
    if (searchParams.get("import") !== "1") return
    setShowImportDialog(true)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("import")
    router.replace(params.size ? `/ingredientes?${params}` : "/ingredientes")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  // Revisar alérgenos sugeridos (docs/324); ?review=allergens la abre (aviso del Dashboard).
  const [showAllergenReview, setShowAllergenReview] = useState(false)
  useEffect(() => {
    if (searchParams.get("review") !== "allergens") return
    setShowAllergenReview(true)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("review")
    router.replace(params.size ? `/ingredientes?${params}` : "/ingredientes")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  const [showMermaDialog, setShowMermaDialog] = useState(false)
  const [ingredientToEdit, setIngredientToEdit] = useState<Ingredient | null>(null)
  // Sin permiso de costos: el precio se escribe al crear un ingrediente, pero el de uno que ya
  // existe no se muestra ni se cambia (docs/304).
  const showPrice = seeCosts || !ingredientToEdit
  const [ingredientToDelete, setIngredientToDelete] = useState<Ingredient | null>(null)
  // Panel de acciones del ingrediente (docs/219).
  const [detailIngredient, setDetailIngredient] = useState<Ingredient | null>(null)
  // Recetas que usan el ingrediente que se va a borrar — para avisar ANTES de
  // confirmar (pedido explícito: nunca se sabía qué recetas se afectaban).
  const [recipesUsingIngredientToDelete, setRecipesUsingIngredientToDelete] = useState<Recipe[]>([])

  // Form wizard state
  const [currentStep, setCurrentStep] = useState(0)
  const [formData, setFormData] = useState<Partial<Ingredient>>({
    name: "",
    category: "OTROS",
    unit: "gramos",
    presentation: "Bolsa",
    pricing: {
      purchasePrice: 0,
      netContent: 1,
      pricePerUnit: 0,
      lastUpdated: new Date().toISOString(),
    },
    supplier: "",
    notes: "",
    metadata: {
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
    },
  })

  // Borrador automático del ingrediente NUEVO (docs/171): si se cierra o se sale sin guardar,
  // al volver a «Nuevo ingrediente» (hasta 24 h después) se recupera lo escrito.
  const ingredientDraftValue = useMemo<IngredientDraft>(() => ({ formData, currentStep }), [formData, currentStep])
  const ingredientDraft = useFormDraft<IngredientDraft>({
    kind: "ingredient",
    businessId,
    active: showAddDialog && !showEditDialog,
    value: ingredientDraftValue,
    isMeaningful: isIngredientDraftMeaningful,
    onRestore: (d) => {
      setFormData(d.formData)
      setCurrentStep(d.currentStep || 0)
    },
  })

  // Flujo de avance automático con Enter en el paso 1 del asistente (mismo patrón
  // que Ficha Técnica): Nombre -> Categoría -> Unidad -> Presentación, para no
  // obligar al usuario a tocar el mouse en cada campo. 200ms de espera antes de
  // enfocar el siguiente campo porque el Select de Radix devuelve el foco a su
  // propio trigger como parte de su animación de cierre (~150ms).
  const ingredientNameInputRef = useRef<HTMLInputElement>(null)
  const ingredientCategoryTriggerRef = useRef<HTMLButtonElement>(null)
  const ingredientUnitTriggerRef = useRef<HTMLButtonElement>(null)
  const ingredientPresentationTriggerRef = useRef<HTMLButtonElement>(null)
  const [ingredientCategoryOpen, setIngredientCategoryOpen] = useState(false)
  const [ingredientUnitOpen, setIngredientUnitOpen] = useState(false)
  const [ingredientPresentationOpen, setIngredientPresentationOpen] = useState(false)
  const FIELD_ADVANCE_DELAY_MS = 200

  const focusAndOpenIngredientCategory = useCallback(() => {
    setTimeout(() => {
      ingredientCategoryTriggerRef.current?.focus()
      setIngredientCategoryOpen(true)
    }, FIELD_ADVANCE_DELAY_MS)
  }, [])

  const focusAndOpenIngredientUnit = useCallback(() => {
    setTimeout(() => {
      ingredientUnitTriggerRef.current?.focus()
      setIngredientUnitOpen(true)
    }, FIELD_ADVANCE_DELAY_MS)
  }, [])

  const focusAndOpenIngredientPresentation = useCallback(() => {
    setTimeout(() => {
      ingredientPresentationTriggerRef.current?.focus()
      setIngredientPresentationOpen(true)
    }, FIELD_ADVANCE_DELAY_MS)
  }, [])

  const handleIngredientNameKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault()
        focusAndOpenIngredientCategory()
      }
    },
    [focusAndOpenIngredientCategory],
  )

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

  // Drag and drop state
  const [isDragOver, setIsDragOver] = useState(false)

  const [activeSystem, setActiveSystem] = useState<"metric" | "imperial" | "mixed" | null>(null)

  // Load ingredients
  useEffect(() => {
    const loadIngredients = async () => {
      try {
        setIsLoading(true)
        await ensureIngredientsLoaded(businessId)
        const savedIngredients = getIngredients(businessId)
        setIngredients(savedIngredients)
        // Best-effort: solo se usa para el aviso de "recetas afectadas" al borrar,
        // no bloquea la carga de ingredientes si falla.
        await ensureRecipesLoaded(businessId)
        setRecipes(getRecipes(businessId))
      } catch (error) {
        console.error("Error loading ingredients:", error)
        showError(t("ingredientes_toast_load_error_title"), t("ingredientes_toast_load_error_desc"))
      } finally {
        setIsLoading(false)
      }
    }

    loadIngredients()

    // Listen for ingredient updates
    const handleIngredientsUpdate = (event: CustomEvent) => {
      if (event.detail.businessId === (businessId || "main")) {
        loadIngredients()
      }
    }

    window.addEventListener("ingredientsUpdated", handleIngredientsUpdate as EventListener)
    return () => window.removeEventListener("ingredientsUpdated", handleIngredientsUpdate as EventListener)
  }, [businessId, showError, t])

  const detectActiveSystem = useCallback(() => {
    if (ingredients.length === 0) {
      setActiveSystem(null)
      return
    }

    const metricUnits = ["gramos", "kilogramos", "mililitros", "litros"]
    const imperialUnits = ["onzas", "libras", "onzas fluidas", "onzas líquidas", "galones"]

    let metricCount = 0
    let imperialCount = 0
    let unitCount = 0

    ingredients.forEach((ingredient) => {
      if (ingredient.unit === "unidad") {
        unitCount++
      } else if (metricUnits.includes(ingredient.unit)) {
        metricCount++
      } else if (imperialUnits.includes(ingredient.unit)) {
        imperialCount++
      }
    })

    const totalCountableIngredients = metricCount + imperialCount

    if (totalCountableIngredients === 0) {
      setActiveSystem(null)
    } else if (metricCount > 0 && imperialCount === 0) {
      setActiveSystem("metric")
    } else if (imperialCount > 0 && metricCount === 0) {
      setActiveSystem("imperial")
    } else {
      setActiveSystem("mixed")
    }
  }, [ingredients])

  useEffect(() => {
    detectActiveSystem()
  }, [ingredients, detectActiveSystem])

  // Filter and sort ingredients
  const filteredAndSortedIngredients = useMemo(() => {
    let filtered = ingredients

    // Apply search filter
    if (searchQuery.length >= 2) {
      filtered = filtered.filter(
        (ingredient) =>
          ingredient.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          ingredient.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
          ingredient.supplier?.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    }

    // Apply category filter
    if (selectedCategory !== "Todas") {
      filtered = filtered.filter((ingredient) => ingredient.category === selectedCategory)
    }

    // Apply sorting
    filtered.sort((a, b) => {
      switch (sortBy) {
        case "name":
          return a.name.localeCompare(b.name)
        case "name-desc":
          return b.name.localeCompare(a.name)
        case "cost":
          return (a.pricing?.pricePerUnit || 0) - (b.pricing?.pricePerUnit || 0)
        case "cost-desc":
          return (b.pricing?.pricePerUnit || 0) - (a.pricing?.pricePerUnit || 0)
        case "category":
          return a.category.localeCompare(b.category)
        case "supplier":
          return (a.supplier || "").localeCompare(b.supplier || "")
        case "recent":
          return new Date(b.metadata?.updatedAt || 0).getTime() - new Date(a.metadata?.updatedAt || 0).getTime()
        default:
          return 0
      }
    })

    return filtered
  }, [ingredients, searchQuery, selectedCategory, sortBy])

  // Calculate statistics
  const stats = useMemo(() => {
    const totalIngredients = ingredients.length
    const subRecipes = ingredients.filter((i) => i.category === "Sub Receta / produccion (Mise en place)").length
    const avgCost =
      ingredients.length > 0
        ? ingredients.reduce((sum, i) => sum + (i.pricing?.pricePerUnit || 0), 0) / ingredients.length
        : 0
    const categoriesCount = [...new Set(ingredients.map((i) => i.category))].length
    const totalValue = ingredients.reduce((sum, i) => sum + (i.pricing?.purchasePrice || 0), 0)

    return { totalIngredients, subRecipes, avgCost, categories: categoriesCount, totalValue }
  }, [ingredients])

  // Handle drag and drop
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDragOver(false)

      const files = Array.from(e.dataTransfer.files)
      const excelFile = files.find(
        (file) =>
          file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
          file.type === "application/vnd.ms-excel" ||
          /\.(xlsx|xlsm|xls|csv|txt)$/i.test(file.name),
      )

      if (excelFile) {
        setImportFile(excelFile)
        setShowImportDialog(true)
        processImportFile(excelFile)
      } else {
        showError(t("ingredientes_toast_invalid_file_title"), t("ingredientes_toast_invalid_file_desc"))
      }
    },
    [showError, t],
  )

  // Process import file
  const processImportFile = async (file: File) => {
    // Cualquier formato (docs/345): una foto o un PDF se leen como ticket o factura; Word,
    // RTF, HTML o texto, como una lista pegada; el resto, como hoja de cálculo.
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
      const index = pickIngredientSheet(sheets)
      setImportSheets(sheets)
      setImportSheet(index)
      const rows = mapIngredientRows(sheets[index]?.rows ?? [], { currency: getCurrentCurrencyCode() })
      setImportRows(rows)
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

      await saveIngredients(updatedIngredients, businessId)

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

  // Handle form navigation
  const nextStep = () => {
    if (currentStep < FORM_STEPS.length - 1) {
      setCurrentStep(currentStep + 1)
    }
  }

  const prevStep = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1)
    }
  }

  // Validate current step
  const isStepValid = () => {
    switch (currentStep) {
      case 0: // Basic info
        return formData.name?.trim() && formData.category && formData.unit
      case 1: // Pricing
        return (
          formData.pricing?.purchasePrice !== undefined &&
          formData.pricing?.netContent !== undefined &&
          formData.pricing.purchasePrice > 0 &&
          formData.pricing.netContent > 0
        )
      case 2: // Supplier
        return true // Optional step
      case 3: // Additional
        return true // Optional step
      default:
        return false
    }
  }

  // Handle form submission
  const handleSubmit = async () => {
    if (!isStepValid()) {
      showError(t("ingredientes_toast_incomplete_title"), t("ingredientes_toast_incomplete_desc"))
      return
    }

    try {
      const currentTimestamp = new Date().toISOString()

      // Precio por unidad sobre el contenido APROVECHABLE (docs/187): si el ingrediente tiene
      // merma activa, el contenido escrito es el del envase y se le aplica la merma.
      const enteredContent = formData.pricing?.netContent || 1
      const usableContent = usableContentAfterMerma(enteredContent, formData.merma, formData.category || "OTROS")
      const pricePerUnit = (formData.pricing?.purchasePrice || 0) / (usableContent || 1)

      const ingredientData: Ingredient = {
        ...formData,
        ...(formData.merma?.enabled ? { originalNetContent: enteredContent } : {}),
        pricing: {
          ...formData.pricing!,
          netContent: usableContent,
          pricePerUnit,
          lastUpdated: currentTimestamp,
        },
        metadata: {
          ...formData.metadata!,
          updatedAt: currentTimestamp,
        },
      } as Ingredient

      if (ingredientToEdit) {
        // Detectar si el precio de compra cambió, para preguntar antes de
        // recalcular en cascada las recetas afectadas (lib/recalculate.ts
        // ya tenía esta lógica escrita, pero ninguna pantalla la llamaba).
        const oldPurchasePrice = ingredientToEdit.pricing?.purchasePrice || 0
        const newPurchasePrice = ingredientData.pricing?.purchasePrice || 0
        // BUG CORREGIDO (docs/187): también cuenta un cambio de contenido neto (p. ej. de
        // 500 g a 1000 g), que cambia el precio por unidad aunque el precio sea el mismo;
        // antes las recetas se quedaban con el costo viejo.
        const oldUnitPrice = ingredientToEdit.pricing?.pricePerUnit || 0
        const newUnitPrice = ingredientData.pricing?.pricePerUnit || 0
        const contentOnlyChanged = oldPurchasePrice === newPurchasePrice && Math.abs(oldUnitPrice - newUnitPrice) > 1e-9
        const priceChanged = oldPurchasePrice !== newPurchasePrice || contentOnlyChanged

        // Update existing ingredient
        const updatedIngredients = ingredients.map((ing) =>
          ing.id === ingredientToEdit.id ? { ...ingredientData, id: ingredientToEdit.id } : ing,
        )

        setIngredients(updatedIngredients)
        saveIngredients(updatedIngredients, businessId)

        if (priceChanged) {
          const confirmRecalculate = await askConfirm(
            t("ingredientes_confirm_price_changed")
              .replace("{old}", contentOnlyChanged ? formatCurrency(oldUnitPrice) : formatCurrency(oldPurchasePrice))
              .replace("{new}", contentOnlyChanged ? formatCurrency(newUnitPrice) : formatCurrency(newPurchasePrice)),
            { title: t("ingredientes_confirm_price_title"), confirmLabel: t("ingredientes_confirm_price_ok") },
          )

          if (confirmRecalculate) {
            try {
              const result = await updateIngredientPriceAndRecalculate(
                businessId || "main",
                ingredientToEdit.id,
                newPurchasePrice,
              )
              if (result.affectedRecipes.length > 0) {
                showSuccess(
                  t("ingredientes_toast_recipes_recalculated_title"),
                  t("ingredientes_toast_recipes_recalculated_desc").replace(
                    "{count}",
                    String(result.affectedRecipes.length),
                  ),
                )
              }
              const priceRule = logPriceRuleChanges(result.priceChanges, user, businessId || null)
              if (priceRule.raised + priceRule.kept > 0) {
                showSuccess(
                  t("price_rule_toast_title"),
                  t("price_rule_toast_desc").replace("{raised}", String(priceRule.raised)).replace("{kept}", String(priceRule.kept)),
                )
              }
              requestSubRecipePricePrompt(businessId || "main", [result], ingredientData.name)
            } catch (error) {
              console.error("Error al recalcular recetas afectadas:", error)
              showError(t("ingredientes_toast_recalc_error_title"), t("ingredientes_toast_recalc_error_desc"))
            }
          }
        }

        window.dispatchEvent(
          new CustomEvent("ingredientsUpdated", {
            detail: {
              businessId: businessId || "main",
              action: "update",
              ingredientId: ingredientToEdit.id,
            },
          }),
        )

        // Track activity
        if (typeof window !== "undefined") {
          ActivityTracker.addActivity(
            t("ingredientes_activity_updated").replace("{name}", ingredientData.name),
            "ingredient",
            businessId || undefined,
            { action: "update", ingredientId: ingredientToEdit.id },
          )
        }

        if (user) {
          logActivity({
            user,
            businessId: businessId && businessId !== "main" ? businessId : null,
            module: "ingredientes",
            action: "updated",
            entityLabel: ingredientData.name,
            // docs/347: /admin muestra si es un ingrediente de subreceta.
            ...(ingredientData.recipeId || ingredientData.category === "Sub Receta / produccion (Mise en place)" ? { metadata: { kind: "subrecipe" } } : {}),
          })
        }

        showSuccess(t("ingredientes_toast_updated_title"), t("ingredientes_toast_updated_desc"))
        setShowEditDialog(false)
        setIngredientToEdit(null)
      } else {
        // Add new ingredient
        const newIngredient: Ingredient = {
          ...ingredientData,
          id: generateUniqueId(),
          metadata: {
            ...ingredientData.metadata!,
            createdAt: currentTimestamp,
          },
        }

        const updatedIngredients = [...ingredients, newIngredient]
        setIngredients(updatedIngredients)
        saveIngredients(updatedIngredients, businessId)

        window.dispatchEvent(
          new CustomEvent("ingredientsUpdated", {
            detail: {
              businessId: businessId || "main",
              action: "create",
              ingredientId: newIngredient.id,
            },
          }),
        )

        // Track activity
        if (typeof window !== "undefined") {
          ActivityTracker.addActivity(
            t("ingredientes_activity_created").replace("{name}", newIngredient.name),
            "ingredient",
            businessId || undefined,
            { action: "create", ingredientId: newIngredient.id },
          )
        }

        if (user) {
          logActivity({
            user,
            businessId: businessId && businessId !== "main" ? businessId : null,
            module: "ingredientes",
            action: "created",
            entityLabel: newIngredient.name,
            ...(newIngredient.recipeId || newIngredient.category === "Sub Receta / produccion (Mise en place)" ? { metadata: { kind: "subrecipe" } } : {}),
          })
        }

        showSuccess(t("ingredientes_toast_created_title"), t("ingredientes_toast_created_desc"))
        ingredientDraft.clear()
        setShowAddDialog(false)
        trackEvent("first_ingredient_created", businessId)
      }

      // Reset form
      resetForm()
    } catch (error) {
      console.error("Error saving ingredient:", error)
      showError(t("ingredientes_toast_save_error_title"), t("ingredientes_toast_save_error_desc"))
    }
  }

  // Reset form
  const resetForm = () => {
    setCurrentStep(0)
    setFormData({
      name: "",
      category: "OTROS",
      unit: "gramos",
      presentation: "Bolsa",
      pricing: {
        purchasePrice: 0,
        netContent: 1,
        pricePerUnit: 0,
        lastUpdated: new Date().toISOString(),
      },
      supplier: "",
      notes: "",
      metadata: {
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      },
    })
  }

  // Handle edit
  const handleEdit = (ingredient: Ingredient) => {
    setIngredientToEdit(ingredient)
    // Con merma activa, el formulario muestra el contenido FÍSICO del envase (docs/187);
    // al guardar se vuelve a aplicar la merma. Antes mostraba lo aprovechable y, si la
    // persona lo «corregía» al tamaño real, la merma se perdía sin aviso.
    setFormData(
      ingredient.merma?.enabled && ingredient.originalNetContent
        ? { ...ingredient, pricing: { ...ingredient.pricing, netContent: ingredient.originalNetContent } }
        : ingredient,
    )
    setCurrentStep(0)
    setShowEditDialog(true)
  }

  // Handle delete - PERMITIR ELIMINAR INGREDIENTES DE SUB-RECETAS
  // Antes no había forma de saber, antes de confirmar, qué recetas quedarían con un
  // ingrediente roto/faltante al borrarlo — pedido explícito: avisar cuáles se
  // afectan (mismo filtro que ya usa lib/recalculate.ts para el caso de cambio de
  // precio, aplicado aquí al borrado).
  const handleDelete = (ingredient: Ingredient) => {
    setIngredientToDelete(ingredient)
    setRecipesUsingIngredientToDelete(
      recipes.filter((recipe) => recipe.ingredients?.some((item) => item.ingredientId === ingredient.id)),
    )
    setShowDeleteDialog(true)
  }

  // Selección múltiple (docs/345): migrar a otro negocio o borrar varios ingredientes de una vez.
  const bulk = useBulkSelection()
  const keepSelected = bulk.keepOnly
  useEffect(() => keepSelected(filteredAndSortedIngredients.map((i) => i.id)), [filteredAndSortedIngredients, keepSelected])
  const [showBulkMigrate, setShowBulkMigrate] = useState(false)
  const [showBulkDelete, setShowBulkDelete] = useState(false)
  const allBusinessesForBulk = useAllBusinesses()
  // Copiar ingredientes lleva su precio: solo quien ve costos, y no en la Vista previa de equipo (docs/353).
  const { active: bulkTeamPreview } = useTeamPreview()
  const bulkTargets = useMemo(() => {
    const current = businessId || "main"
    return [
      ...(current !== "main" ? [{ id: "main", name: t("misrecetas_main_dashboard") }] : []),
      ...allBusinessesForBulk.filter((b) => b.id !== current).map((b) => ({ id: b.id, name: b.name })),
    ]
  }, [allBusinessesForBulk, businessId, t])
  const bulkAffectedRecipes = useMemo(
    () => (showBulkDelete ? recipes.filter((r) => r.ingredients?.some((item) => !!item.ingredientId && bulk.ids.has(item.ingredientId))) : []),
    [showBulkDelete, recipes, bulk.ids],
  )
  const confirmBulkDelete = async () => {
    const count = ingredients.filter((ing) => bulk.ids.has(ing.id)).length
    const updated = ingredients.filter((ing) => !bulk.ids.has(ing.id))
    setIngredients(updated)
    await saveIngredients(updated, businessId)
    window.dispatchEvent(new CustomEvent("ingredientsUpdated", { detail: { businessId: businessId || "main", action: "delete" } }))
    if (user && count > 0) {
      logActivity({
        user,
        businessId: businessId && businessId !== "main" ? businessId : null,
        module: "ingredientes",
        action: "deleted",
        entityLabel: t("bulk_ingredients_deleted").replace("{count}", String(count)),
        metadata: { count, bulk: true },
      })
    }
    showSuccess(t("ingredientes_toast_deleted_title"), t("bulk_ingredients_deleted").replace("{count}", String(count)))
    setShowBulkDelete(false)
    bulk.stop()
  }

  // Confirm delete - PERMITIR ELIMINAR INGREDIENTES DE SUB-RECETAS
  const confirmDelete = () => {
    if (!ingredientToDelete) return

    try {
      const updatedIngredients = ingredients.filter((ing) => ing.id !== ingredientToDelete.id)
      setIngredients(updatedIngredients)
      saveIngredients(updatedIngredients, businessId)

      window.dispatchEvent(
        new CustomEvent("ingredientsUpdated", {
          detail: {
            businessId: businessId || "main",
            action: "delete",
            ingredientId: ingredientToDelete.id,
          },
        }),
      )

      // Track activity
      if (typeof window !== "undefined") {
        ActivityTracker.addActivity(
          t("ingredientes_activity_deleted").replace("{name}", ingredientToDelete.name),
          "ingredient",
          businessId || undefined,
          { action: "delete", ingredientId: ingredientToDelete.id },
        )
      }

      if (user) {
        logActivity({
          user,
          businessId: businessId && businessId !== "main" ? businessId : null,
          module: "ingredientes",
          action: "deleted",
          entityLabel: ingredientToDelete.name,
        })
      }

      showSuccess(t("ingredientes_toast_deleted_title"), t("ingredientes_toast_deleted_desc"))
      setShowDeleteDialog(false)
      setIngredientToDelete(null)
      setRecipesUsingIngredientToDelete([])
    } catch (error) {
      console.error("Error deleting ingredient:", error)
      showError(t("ingredientes_toast_delete_error_title"), t("ingredientes_toast_delete_error_desc"))
    }
  }

  // Export ingredients
  const handleExport = () => {
    try {
      const exportData = ingredients.map((ing) => ({
        [t("ingredientes_export_col_name")]: ing.name,
        [t("ingredientes_export_col_category")]: ing.category,
        [t("ingredientes_export_col_unit")]: ing.unit,
        [t("ingredientes_export_col_presentation")]: ing.presentation,
        [t("ingredientes_col_purchase_price")]: ing.pricing?.purchasePrice || 0,
        [t("ingredientes_col_net_content")]: ing.pricing?.netContent || 0,
        [t("ingredientes_col_price_per_unit")]: ing.pricing?.pricePerUnit || 0,
        [t("ingredientes_col_supplier")]: ing.supplier || "",
        [t("ingredientes_export_col_notes")]: ing.notes || "",
        [t("ingredientes_export_col_created_at")]: ing.metadata?.createdAt || "",
        [t("ingredientes_export_col_updated_at")]: ing.metadata?.updatedAt || "",
      }))

      const csvContent = [
        Object.keys(exportData[0]).join(","),
        ...exportData.map((row) => Object.values(row).join(",")),
      ].join("\n")

      const blob = new Blob([csvContent], { type: "text/csv" })
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `ingredientes_${fileDate()}.csv`
      a.click()
      window.URL.revokeObjectURL(url)
      // Aviso al celular del dueño (docs/295).
      notifyAdminActivity({ module: "ingredientes", action: "exported", businessId, count: exportData.length })

      showSuccess(t("ingredientes_toast_export_success_title"), t("ingredientes_toast_export_success_desc"))
    } catch (error) {
      console.error("Error exporting:", error)
      showError(t("ingredientes_toast_export_error_title"), t("ingredientes_toast_export_error_desc"))
    }
  }

  const handleMermaSave = async (updatedIngredients: Ingredient[]) => {
    // Actualizar el estado local inmediatamente
    setIngredients(updatedIngredients)

    // Se espera al guardado: después la ventana de merma recalcula las recetas (docs/228).
    await saveIngredients(updatedIngredients, businessId)

    // Mostrar confirmación
    showSuccess(t("ingredientes_toast_merma_updated_title"), t("ingredientes_toast_merma_updated_desc"))

    setTimeout(() => {
      // Trigger a re-render by updating the state again
      const currentData = getIngredients(businessId)
      if (currentData) {
        setIngredients([...currentData])
      }
    }, 100)
  }

  useEffect(() => {
    const handleIngredientsUpdate = (event: CustomEvent) => {
      if (event.detail.businessId === (businessId || "main") && event.detail.action === "merma-update") {
        // Actualizar con los datos del evento
        if (event.detail.data) {
          setIngredients([...event.detail.data])
        } else {
          const currentData = getIngredients(businessId)
          if (currentData) {
            setIngredients([...currentData])
          }
        }
      }
    }

    if (typeof window !== "undefined") {
      window.addEventListener("ingredientsUpdated", handleIngredientsUpdate as EventListener)

      return () => {
        window.removeEventListener("ingredientsUpdated", handleIngredientsUpdate as EventListener)
      }
    }
  }, [businessId])

  // Convierte todo el catálogo a un sistema sin cambiar costos (docs/187): la unidad nueva
  // la decide convertAllIngredientsToSystem; aquí se convierten contenido, precio por
  // unidad, recetas, inventario e historial. Antes solo se guardaba la unidad nueva.
  const convertCatalogToSystem = useCallback(
    (targetSystem: "metric" | "imperial") => {
      const targets = convertAllIngredientsToSystem(ingredients, targetSystem)
      const changes: UnitChange[] = []
      const updatedIngredients = ingredients.map((ing, i) => {
        const newUnit = targets[i]?.unit
        const factor = newUnit ? unitFactor(ing.unit, newUnit) : null
        if (!newUnit || newUnit === ing.unit || !factor) return ing
        changes.push({ ingredientId: ing.id, newUnit, factor })
        return convertIngredientUnit(ing, newUnit, factor)
      })
      return { updatedIngredients, changes }
    },
    [ingredients],
  )

  // Conversión métrico ⇄ imperial del catálogo (switch y conversión masiva). Espera a que se
  // guarden los ingredientes y sus recetas, inventario e historial (docs/204): antes los
  // guardados no se esperaban, el aviso de éxito salía antes de saber si se guardó y un error
  // quedaba sin manejar — la pantalla mostraba todo convertido aunque la base no.
  const applySystemConversion = useCallback(
    async (targetSystem: "metric" | "imperial", successToast: (count: number) => void) => {
      const previous = ingredients
      const previousSystem = activeSystem
      const { updatedIngredients, changes } = convertCatalogToSystem(targetSystem)
      setIngredients([...updatedIngredients])
      setActiveSystem(targetSystem)
      try {
        await saveIngredients(updatedIngredients, businessId)
        await persistUnitChangeSideEffects(changes, businessId)
        successToast(updatedIngredients.length)
        window.dispatchEvent(
          new CustomEvent("ingredientsUpdated", {
            detail: { businessId: businessId || "main", data: updatedIngredients, action: "unit-conversion", targetSystem },
          }),
        )
        setIngredients([...getIngredients(businessId)])
      } catch (error) {
        console.error("[ingredientes] Error al convertir el sistema de unidades:", error)
        setIngredients(previous)
        setActiveSystem(previousSystem)
        showError(targetSystem === "metric" ? t("ingredientes_toast_convert_metric_error") : t("ingredientes_toast_convert_imperial_error"))
      }
    },
    [ingredients, activeSystem, convertCatalogToSystem, businessId, showError, t],
  )

  const convertToMetric = useCallback(
    () => applySystemConversion("metric", (count) => showSuccess(t("ingredientes_toast_converted_metric").replace("{count}", String(count)))),
    [applySystemConversion, showSuccess, t],
  )

  const convertToImperial = useCallback(
    () => applySystemConversion("imperial", (count) => showSuccess(t("ingredientes_toast_converted_imperial").replace("{count}", String(count)))),
    [applySystemConversion, showSuccess, t],
  )

  const handleMassUnitConversion = useCallback(
    (targetSystem: "metric" | "imperial") =>
      applySystemConversion(targetSystem, (count) => {
        const systemName = targetSystem === "metric" ? t("ingredientes_system_metric_name") : t("ingredientes_system_imperial_name")
        const baseUnits = targetSystem === "metric" ? t("ingredientes_units_metric_base") : t("ingredientes_units_imperial_base")
        showSuccess(
          t("ingredientes_toast_mass_conversion_title").replace("{system}", systemName),
          t("ingredientes_toast_mass_conversion_desc").replace("{count}", String(count)).replace("{units}", baseUnits),
        )
      }),
    [applySystemConversion, showSuccess, t],
  )

  if (!authChecked) {
    return null
  }

  if (!isLoggedIn) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <p>{t("ingredientes_please_login")}</p>
      </div>
    )
  }

  if (canAccessIngredients === null) {
    return null
  }

  if (!canAccessIngredients) {
    return <AdminRestrictedPage sectionName={t("nav_ingredientes")} />
  }

  return (
    <div
      className="flex min-h-screen bg-background"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <Sidebar />
      <div className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto">
          <IngredientesTour
            onOpenImport={() => setShowImportDialog(true)}
            hasIngredients={!isLoading && ingredients.some((ing) => ing.category !== SUBRECIPE_CLASSIFICATION)}
            hasRecipes={!isLoading && recipes.length > 0}
          />
          {/* Drag overlay */}
          {isDragOver && (
            <div className="fixed inset-0 bg-primary/20 backdrop-blur-sm z-50 flex items-center justify-center">
              <div className="bg-card p-8 rounded-xl border-2 border-dashed border-primary">
                <div className="text-center">
                  <Upload className="h-16 w-16 text-primary mx-auto mb-4" />
                  <h3 className="text-xl font-semibold mb-2">{t("ingredientes_drag_drop_title")}</h3>
                  <p className="text-muted-foreground">{t("ingredientes_drag_drop_desc")}</p>
                </div>
              </div>
            </div>
          )}

          {/* Header Section */}
          <div className="flex flex-col gap-6 mb-8">
            {importedCount > 0 && (
              <div className="rounded-xl border border-primary/40 bg-primary-soft/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t("ingredientes_next_recipes_title").replace("{count}", String(importedCount))}
                  </p>
                  <p className="text-xs text-text-3">{t("ingredientes_next_recipes_desc")}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link href={`/mis-recetas?import=1${businessId ? `&business=${businessId}` : ""}`}>
                    <Button size="sm" className="bg-primary text-primary-foreground hover:bg-primary/90">
                      {t("ingredientes_next_recipes_cta")}
                    </Button>
                  </Link>
                  <Button size="sm" variant="ghost" onClick={() => setImportedCount(0)} aria-label={t("common_close")}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-2 md:gap-4">
                <Link href={businessId ? `/business/${businessId}` : "/dashboard"}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-2 hover:bg-accent hover:text-accent-foreground transition-all duration-200"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    {t("common_back")}
                  </Button>
                </Link>
                <div data-tour="ing-header">
                  <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">
                    {t("ingredientes_page_title")}
                  </h1>
                  <p className="text-sm md:text-base text-muted-foreground">{t("ingredientes_page_subtitle")}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 md:gap-3">
                {ingredients.some((ing) => ing.merma?.enabled) && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-success-soft border rounded-md">
                    <div className="w-2 h-2 bg-success rounded-full animate-pulse"></div>
                    <span className="text-sm font-medium text-success">
                      {t("ingredientes_merma_system_active_badge")}
                    </span>
                  </div>
                )}

                <Button
                  data-tour="ing-new"
                  onClick={() => setShowAddDialog(true)}
                  className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  <Plus className="h-4 w-4" />
                  {t("ingredientes_new_ingredient_button")}
                </Button>
                <Button
                  data-tour="ing-import"
                  variant="outline"
                  onClick={() => setShowImportDialog(true)}
                  className="gap-2 hover:bg-accent hover:text-accent-foreground border-border"
                >
                  <Upload className="h-4 w-4" />
                  {t("ingredientes_import_excel_button")}
                </Button>
                <Button
                  variant="outline"
                  onClick={handleExport}
                  className="gap-2 hover:bg-accent hover:text-accent-foreground border-border bg-transparent"
                  disabled={ingredients.length === 0}
                >
                  <Download className="h-4 w-4" />
                  {t("common_export")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    hasFeatureAccess("merma")
                      ? setShowMermaDialog(true)
                      : showInfo(t("ingredientes_merma_locked_title"), t("ingredientes_merma_locked_desc"))
                  }
                  className="gap-2 hover:bg-accent hover:text-accent-foreground border-border"
                  disabled={ingredients.length === 0}
                  data-tour="ingredientes-merma-button"
                >
                  <Settings className="h-4 w-4" />
                  {t("ingredientes_manage_merma_button")}
                  {canAccessMerma === false && <Lock className="h-3.5 w-3.5 opacity-60" />}
                </Button>
                {ingredients.length > 0 && (
                  <Button
                    data-tour="ing-select"
                    variant={bulk.active ? "default" : "outline"}
                    onClick={bulk.active ? bulk.stop : bulk.start}
                    aria-pressed={bulk.active}
                    className="gap-2"
                  >
                    <ListChecks className="h-4 w-4" />
                    {t("bulk_select")}
                  </Button>
                )}
              </div>
            </div>

            {/* Statistics Dashboard */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 md:gap-4">
              <Card className="border-border transition-all duration-300 bg-card">
                <CardContent className="p-3 md:p-4">
                  <div className="flex items-center gap-2 md:gap-3">
                    <div className="p-2 bg-info-soft rounded-lg shrink-0">
                      <Package className="h-5 w-5 text-info" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold text-foreground">{stats.totalIngredients}</p>
                      <p className="text-sm text-muted-foreground">{t("ingredientes_stat_total")}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border transition-all duration-300 bg-card">
                <CardContent className="p-3 md:p-4">
                  <div className="flex items-center gap-2 md:gap-3">
                    <div className="p-2 bg-success-soft rounded-lg shrink-0">
                      <CheckCircle className="h-5 w-5 text-success" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold text-foreground">{stats.subRecipes}</p>
                      <p className="text-sm text-muted-foreground">{t("ingredientes_stat_subrecipes")}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {seeCosts && (
              <Card className="border-border transition-all duration-300 bg-card">
                <CardContent className="p-3 md:p-4">
                  <div className="flex items-center gap-2 md:gap-3">
                    <div className="p-2 bg-warning-soft rounded-lg shrink-0">
                      <DollarSign className="h-5 w-5 text-warning" />
                    </div>
                    <div className={STAT_AMOUNT_BOX}>
                      <StatAmount value={formatCurrency(stats.avgCost)} />
                      <p className="text-sm text-muted-foreground">{t("ingredientes_stat_avg_cost")}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              )}

              <Card className="border-border transition-all duration-300 bg-card">
                <CardContent className="p-3 md:p-4">
                  <div className="flex items-center gap-2 md:gap-3">
                    <div className="p-2 bg-primary-soft rounded-lg shrink-0">
                      <Tag className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold text-foreground">{stats.categories}</p>
                      <p className="text-sm text-muted-foreground">{t("ingredientes_stat_categories")}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {seeCosts && (
              <Card className="col-span-2 xl:col-span-1 border-border transition-all duration-300 bg-card">
                <CardContent className="p-3 md:p-4">
                  <div className="flex items-center gap-2 md:gap-3">
                    <div className="p-2 bg-danger-soft rounded-lg shrink-0">
                      <TrendingUp className="h-5 w-5 text-destructive" />
                    </div>
                    <div className={STAT_AMOUNT_BOX}>
                      <StatAmount value={formatCurrency(stats.totalValue)} />
                      <p className="text-sm text-muted-foreground">{t("ingredientes_stat_total_value")}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              )}
            </div>

            {/* Filters and Search */}
            <Card className="border-border bg-card" data-tour="ing-search">
              <CardContent className="p-6">
                <div className="flex flex-col md:flex-row gap-4">
                  <div className="flex-1 relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                    <Input
                      type="text"
                      placeholder={t("ingredientes_search_placeholder")}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-10 border-border focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:flex">
                    <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                      <SelectTrigger className="w-full sm:w-48 border-border focus:ring-2 focus:ring-primary">
                        <Filter className="h-4 w-4 mr-2" />
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Todas">{t("ingredientes_all_categories")}</SelectItem>
                        {categories.map((category) => (
                          <SelectItem key={category} value={category}>
                            {getCategoryLabel(category, language)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select value={sortBy} onValueChange={setSortBy}>
                      <SelectTrigger className="w-full sm:w-48 border-border focus:ring-2 focus:ring-primary">
                        <TrendingUp className="h-4 w-4 mr-2" />
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {sortOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Results Summary */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-muted/30 rounded-xl border border-border">
              <div className="flex items-center gap-3">
                <Badge variant="secondary" className="rounded-lg px-3 py-1 bg-muted text-foreground font-medium">
                  {t("ingredientes_found_count").replace("{count}", String(filteredAndSortedIngredients.length))}
                </Badge>
                {selectedCategory !== "Todas" && (
                  <Badge
                    variant="outline"
                    className="rounded-lg px-3 py-1 border-info/30 text-info bg-info-soft"
                  >
                    {selectedCategory}
                  </Badge>
                )}
                {searchQuery && (
                  <Badge variant="outline" className="rounded-lg px-3 py-1 text-success bg-success-soft">
                    {t("ingredientes_search_label")}:"{searchQuery}"
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
                {activeSystem === "mixed" && (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <AlertCircle className="h-3 w-3" />
                    {t("ingredientes_mixed_system")}
                  </div>
                )}
                <div className="flex items-center gap-2" data-tour="ing-unit-switch">
                  <Scale
                    className={`h-4 w-4 ${activeSystem === "metric" ? "text-info" : "text-muted-foreground"}`}
                  />
                  <span
                    className={`text-sm font-medium ${activeSystem === "metric" ? "text-foreground" : "text-muted-foreground"}`}
                  >
                    {t("ingredientes_metric_label")}
                  </span>
                  <SwitchPrimitives.Root
                    checked={activeSystem === "imperial"}
                    onCheckedChange={(checked) => (checked ? convertToImperial() : convertToMetric())}
                    disabled={ingredients.length === 0}
                    aria-label={t("ingredientes_unit_switch_aria")}
                    className="peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input"
                  >
                    <SwitchPrimitives.Thumb
                      className={`pointer-events-none block h-5 w-5 rounded-full bg-background ring-0 transition-transform ${
                        activeSystem === "metric"
                          ? "translate-x-0"
                          : activeSystem === "imperial"
                            ? "translate-x-5"
                            : "translate-x-2.5"
                      }`}
                    />
                  </SwitchPrimitives.Root>
                  <span
                    className={`text-sm font-medium ${activeSystem === "imperial" ? "text-foreground" : "text-muted-foreground"}`}
                  >
                    {t("ingredientes_imperial_label")}
                  </span>
                  <Ruler
                    className={`h-4 w-4 ${activeSystem === "imperial" ? "text-warning" : "text-muted-foreground"}`}
                  />
                </div>
                <div className="text-sm text-muted-foreground">{t("ingredientes_drag_hint")}</div>
              </div>
            </div>
          </div>

          {/* Main Content */}
          {!isLoading && (
            <AllergenReviewBanner ingredients={ingredients} onOpen={() => setShowAllergenReview(true)} className="mb-4" />
          )}
          <AllergenReviewDialog open={showAllergenReview} onOpenChange={setShowAllergenReview} ingredients={ingredients} businessId={businessId} />
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
            </div>
          ) : filteredAndSortedIngredients.length === 0 ? (
            <Card className="border-border bg-card">
              <CardContent className="flex flex-col items-center justify-center py-16">
                <Package className="h-16 w-16 text-muted-foreground mb-6" />
                <h3 className="text-xl font-semibold mb-3 text-foreground">
                  {ingredients.length === 0
                    ? t("ingredientes_empty_no_ingredients")
                    : t("ingredientes_empty_not_found")}
                </h3>
                <p className="text-muted-foreground text-center mb-8">
                  {ingredients.length === 0
                    ? t("ingredientes_empty_no_ingredients_desc")
                    : t("ingredientes_empty_not_found_desc")}
                </p>
                {/* Sin ingredientes (docs/145): la importación masiva va primero y destacada,
                    con la opción manual siempre visible al lado. */}
                {ingredients.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center -mt-4 mb-6 max-w-md">{t("ingredientes_empty_import_hint")}</p>
                )}
                <div className={`flex flex-col sm:flex-row gap-4 ${ingredients.length === 0 ? "sm:flex-row-reverse" : ""}`}>
                  <Button
                    variant={ingredients.length === 0 ? "outline" : "default"}
                    onClick={() => setShowAddDialog(true)}
                    className={ingredients.length === 0 ? "border-border hover:bg-accent" : "bg-primary text-primary-foreground hover:bg-primary/90"}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    {ingredients.length === 0
                      ? t("ingredientes_add_first_button")
                      : t("ingredientes_new_ingredient_button")}
                  </Button>
                  <Button
                    variant={ingredients.length === 0 ? "default" : "outline"}
                    onClick={() => setShowImportDialog(true)}
                    className={ingredients.length === 0 ? "bg-primary text-primary-foreground hover:bg-primary/90" : "border-border hover:bg-accent"}
                  >
                    <Upload className="h-4 w-4 mr-2" />
                    {t("ingredientes_import_from_excel_button")}
                  </Button>
                  {ingredients.length > 0 && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchQuery("")
                        setSelectedCategory("Todas")
                      }}
                      className="border-border hover:bg-accent"
                    >
                      {t("ingredientes_clear_filters_button")}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-border bg-card" data-tour="ing-table">
              <CardContent className="p-0">
                <IngredientsTable
                  items={filteredAndSortedIngredients}
                  allItems={ingredients}
                  businessId={businessId}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onChange={(updated) => {
                    setIngredients(updated)
                    saveIngredients(updated, businessId)
                  }}
                  onUnitChange={() => setActiveSystem(null)}
                  mermaSystemEnabled={ingredients.some((ing) => ing.merma?.enabled)}
                  onOpenDetails={setDetailIngredient}
                  selection={bulk.active ? bulk : undefined}
                />
                {bulk.active && <div className="h-24" aria-hidden />}

                {/* Tabla Resumen al Final (preservada) */}
                <div className="border-t border-border bg-muted/20 p-4">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
                    <div className="text-center">
                      <span className="font-semibold text-foreground">{t("ingredientes_summary_total_label")}</span>
                      <p className="text-xl font-bold text-primary">{filteredAndSortedIngredients.length}</p>
                    </div>
                    {seeCosts && (
                    <div className="text-center">
                      <span className="font-semibold text-foreground">
                        {t("ingredientes_summary_total_value_label")}
                      </span>
                      <p className="text-xl font-bold text-success">
                        {formatCurrency(
                          filteredAndSortedIngredients.reduce((sum, ing) => sum + (ing.pricing?.purchasePrice || 0), 0),
                        )}
                      </p>
                    </div>
                    )}
                    {seeCosts && (
                    <div className="text-center">
                      <span className="font-semibold text-foreground">{t("ingredientes_summary_avg_cost_label")}</span>
                      <p className="text-xl font-bold text-warning">
                        {formatCurrency(
                          filteredAndSortedIngredients.length > 0
                            ? filteredAndSortedIngredients.reduce(
                                (sum, ing) => sum + (ing.pricing?.pricePerUnit || 0),
                                0,
                              ) / filteredAndSortedIngredients.length
                            : 0,
                        )}
                      </p>
                    </div>
                    )}
                    <div className="text-center">
                      <span className="font-semibold text-foreground">
                        {t("ingredientes_summary_unique_categories_label")}
                      </span>
                      <p className="text-xl font-bold text-primary">
                        {[...new Set(filteredAndSortedIngredients.map((ing) => ing.category))].length}
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Add/Edit Ingredient Dialog - Wizard Style */}
      <Dialog
        open={showAddDialog || showEditDialog}
        onOpenChange={(open) => {
          if (!open) {
            setShowAddDialog(false)
            setShowEditDialog(false)
            setIngredientToEdit(null)
            resetForm()
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl bg-card border-border max-h-[90vh] overflow-y-auto" data-journey="ing-dialog">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
              {ingredientToEdit ? <Edit className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
              {ingredientToEdit ? t("ingredientes_dialog_edit_title") : t("ingredientes_dialog_add_title")}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {ingredientToEdit ? t("ingredientes_dialog_edit_desc") : t("ingredientes_dialog_add_desc")}
            </DialogDescription>
          </DialogHeader>

          {!ingredientToEdit && (
            <DraftRestoredNotice
              kind="ingredient"
              restoredAt={ingredientDraft.restoredAt}
              onDiscard={() => {
                ingredientDraft.discard()
                resetForm()
              }}
              onDismiss={ingredientDraft.dismissNotice}
            />
          )}

          {/* docs/299: una salsa o masa propia va en Ficha Técnica como Subreceta, no aquí. */}
          <SubrecipeTip
            place="ingredientes"
            show={!ingredientToEdit && currentStep === 0 && !isLoading && !ingredients.some((ing) => ing.category === SUBRECIPE_CLASSIFICATION)}
            fichaHref={businessId ? `/ficha-tecnica?business=${businessId}` : "/ficha-tecnica"}
          />

          {/* Progress indicator */}
          <div className="flex items-center justify-between mb-6">
            {FORM_STEPS.map((step, index) => (
              <div key={step.id} className="flex items-center">
                <div
                  className={`flex items-center justify-center w-8 h-8 rounded-full border-2 transition-colors ${
                    index <= currentStep
                      ? "bg-primary border-primary text-primary-foreground"
                      : "border-muted-foreground text-muted-foreground"
                  }`}
                >
                  {index < currentStep ? <CheckCircle className="h-4 w-4" /> : <step.icon className="h-4 w-4" />}
                </div>
                <div className="ml-2 hidden sm:block">
                  <p
                    className={`text-sm font-medium ${
                      index <= currentStep ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {step.title}
                  </p>
                </div>
                {index < FORM_STEPS.length - 1 && <ChevronRight className="h-4 w-4 text-muted-foreground mx-2" />}
              </div>
            ))}
          </div>

          <Progress value={((currentStep + 1) / FORM_STEPS.length) * 100} className="mb-6" />

          {/* Form Steps */}
          <div className="space-y-6">
            {/* Step 1: Basic Information */}
            {currentStep === 0 && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 mb-4">
                  <Package className="h-5 w-5 text-primary" />
                  <h3 className="text-lg font-semibold">{t("ingredientes_step_basic_title")}</h3>
                </div>

                <div className="space-y-2" data-journey="ing-name">
                  <Label htmlFor="name" className="text-foreground font-medium">
                    {t("ingredientes_field_name_label")}
                  </Label>
                  <Input
                    id="name"
                    ref={ingredientNameInputRef}
                    value={formData.name || ""}
                    onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                    onKeyDown={handleIngredientNameKeyDown}
                    placeholder={t("ingredientes_field_name_placeholder")}
                    className="border-border focus:ring-2 focus:ring-primary"
                    required
                  />
                  {(() => {
                    // docs/222: ya hay uno con ese nombre. No se bloquea (puede ser de otro
                    // proveedor o tipo): se avisa para distinguirlos con el proveedor o una nota.
                    const key = (formData.name || "").trim().toLowerCase()
                    const same = key ? ingredients.filter((i) => i.id !== formData.id && i.name.trim().toLowerCase() === key) : []
                    if (!same.length) return null
                    const suppliers = same.map((i) => [i.supplier, i.notes].map((v) => (v || "").trim()).filter(Boolean).join(" · ") || "—").join(", ")
                    return (
                      <p className="text-xs text-warning">
                        {t("ingredient_name_exists").replace("{name}", same[0].name).replace("{suppliers}", suppliers)}
                      </p>
                    )
                  })()}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4" data-journey="ing-classify">
                  <div className="space-y-2">
                    <Label htmlFor="category" className="text-foreground font-medium">
                      {t("ingredientes_field_category_label")}
                    </Label>
                    <Select
                      value={formData.category || ""}
                      onValueChange={(value) => {
                        setFormData((prev) => ({ ...prev, category: value as any }))
                        focusAndOpenIngredientUnit()
                      }}
                      open={ingredientCategoryOpen}
                      onOpenChange={setIngredientCategoryOpen}
                    >
                      <SelectTrigger
                        ref={ingredientCategoryTriggerRef}
                        className="border-border focus:ring-2 focus:ring-primary"
                      >
                        <SelectValue placeholder={t("ingredientes_select_placeholder")} />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((category) => (
                          <SelectItem key={category} value={category}>
                            {getCategoryLabel(category, language)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="unit" className="text-foreground font-medium">
                      {t("ingredientes_field_unit_label")}
                    </Label>
                    <Select
                      value={formData.unit || ""}
                      onValueChange={(value) => {
                        setFormData((prev) => ({ ...prev, unit: value as any }))
                        focusAndOpenIngredientPresentation()
                      }}
                      open={ingredientUnitOpen}
                      onOpenChange={setIngredientUnitOpen}
                    >
                      <SelectTrigger
                        ref={ingredientUnitTriggerRef}
                        className="border-border focus:ring-2 focus:ring-primary"
                      >
                        <SelectValue placeholder={t("ingredientes_select_placeholder")} />
                      </SelectTrigger>
                      <SelectContent>
                        {units.map((unit) => (
                          <SelectItem key={unit} value={unit}>
                            {getUnitLabel(unit, language)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="presentation" className="text-foreground font-medium">
                      {t("ingredientes_field_presentation_label")}
                    </Label>
                    <Select
                      value={formData.presentation || ""}
                      onValueChange={(value) => setFormData((prev) => ({ ...prev, presentation: value as any }))}
                      open={ingredientPresentationOpen}
                      onOpenChange={setIngredientPresentationOpen}
                    >
                      <SelectTrigger
                        ref={ingredientPresentationTriggerRef}
                        className="border-border focus:ring-2 focus:ring-primary"
                      >
                        <SelectValue placeholder={t("ingredientes_select_placeholder")} />
                      </SelectTrigger>
                      <SelectContent>
                        {presentations.map((presentation) => (
                          <SelectItem key={presentation} value={presentation}>
                            {getPresentationLabel(presentation, language)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Pricing */}
            {currentStep === 1 && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 mb-4">
                  <DollarSign className="h-5 w-5 text-primary" />
                  <h3 className="text-lg font-semibold">{t("ingredientes_step_pricing_title")}</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-journey="ing-pricing">
                  <div className="space-y-2">
                    <Label htmlFor="purchasePrice" className="text-foreground font-medium">
                      {t("ingredientes_field_purchase_price_label")}
                    </Label>
                    {/* BUG REAL encontrado en vivo: este campo usaba <Input type="number" min="0">
                        en vez de <NumericInput> (el componente que ya usa el resto de la app para
                        números — ver components/ui/numeric-input.tsx). El atributo HTML `min` de un
                        input nativo solo se aplica a las flechitas del spinner y a la validación del
                        <form>, NO bloquea escribir un número negativo con el teclado — se pudo
                        escribir "-50" y quedaba aceptado en el campo. isStepValid() sí rechazaba el
                        precio negativo, pero eso solo dejaba el botón "Siguiente" deshabilitado sin
                        ninguna explicación — silencioso, sin mensaje. NumericInput bloquea el guion
                        al teclear, así que ahora ni siquiera se puede escribir un precio negativo. */}
                    {!showPrice ? (
                      <p className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">{t("cost_gate_price_locked")}</p>
                    ) : (
                    <NumericInput
                      id="purchasePrice"
                      min={0}
                      decimalPlaces={2}
                      value={formData.pricing?.purchasePrice ?? 0}
                      onChange={(value) =>
                        setFormData((prev) => ({
                          ...prev,
                          pricing: {
                            ...prev.pricing!,
                            purchasePrice: value,
                          },
                        }))
                      }
                      placeholder="0.00"
                      className="border-border focus:ring-2 focus:ring-primary"
                      required
                    />
                    )}
                    {showPrice && <p className="text-xs text-muted-foreground">{t("ingredientes_field_purchase_price_hint")}</p>}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="netContent" className="text-foreground font-medium">
                      {t("ingredientes_field_net_content_label")}
                    </Label>
                    <NumericInput
                      id="netContent"
                      min={0.01}
                      decimalPlaces={2}
                      value={formData.pricing?.netContent ?? 0}
                      onChange={(value) =>
                        setFormData((prev) => ({
                          ...prev,
                          pricing: {
                            ...prev.pricing!,
                            netContent: value,
                          },
                        }))
                      }
                      placeholder="1.00"
                      className="border-border focus:ring-2 focus:ring-primary"
                      required
                    />
                    <p className="text-xs text-muted-foreground">
                      {t("ingredientes_field_net_content_hint").replace(
                        "{unit}",
                        formData.unit ? getUnitLabel(formData.unit, language) : "unidades",
                      )}
                    </p>
                  </div>
                </div>

                {/* Example calculation */}
                {showPrice && (
                <div className="p-3 bg-muted/30 rounded-lg text-sm">
                  <p className="font-medium mb-2">{t("ingredientes_example_calc_label")}</p>
                  <p className="text-muted-foreground">
                    {t("ingredientes_example_calc_text")
                      .replace("{netContent}", String(formData.pricing?.netContent || 1))
                      // «un paquete de 1 kilogramo… cada kilogramo» (docs/218): la primera según la
                      // cantidad, la segunda siempre en singular.
                      .replace("{unit}", formData.unit ? getUnitLabelFor(formData.unit, language, formData.pricing?.netContent || 1) : "unidades")
                      .replace("{unit}", formData.unit ? getUnitLabelFor(formData.unit, language, 1) : "unidad")
                      .replace("{price}", formatCurrency(formData.pricing?.purchasePrice || 0))
                      .replace(
                        "{perUnit}",
                        formatUnitPrice((formData.pricing?.purchasePrice || 0) / (formData.pricing?.netContent || 1)),
                      )}
                  </p>
                </div>
                )}
              </div>
            )}

            {/* Step 3: Supplier */}
            {currentStep === 2 && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 mb-4">
                  <Truck className="h-5 w-5 text-primary" />
                  <h3 className="text-lg font-semibold">{t("ingredientes_step_supplier_full_title")}</h3>
                </div>

                <div className="space-y-2" data-journey="ing-supplier">
                  <Label htmlFor="supplier" className="text-foreground font-medium">
                    {t("ingredientes_field_supplier_label")}
                  </Label>
                  <Input
                    id="supplier"
                    value={formData.supplier || ""}
                    onChange={(e) => setFormData((prev) => ({ ...prev, supplier: e.target.value }))}
                    placeholder={t("ingredientes_field_supplier_placeholder")}
                    className="border-border focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
            )}

            {/* Step 4: Additional Information */}
            {currentStep === 3 && (
              <div className="space-y-4" data-journey="ing-extra">
                <div className="flex items-center gap-2 mb-4">
                  <Info className="h-5 w-5 text-primary" />
                  <h3 className="text-lg font-semibold">{t("ingredientes_step_additional_title")}</h3>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="notes" className="text-foreground font-medium">
                    {t("ingredientes_field_notes_label")}
                  </Label>
                  <Textarea
                    id="notes"
                    value={formData.notes || ""}
                    onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder={t("ingredientes_field_notes_placeholder")}
                    className="border-border focus:ring-2 focus:ring-primary min-h-[100px]"
                  />
                </div>

                {/* Alérgenos sugeridos y tipo de ingrediente (docs/137, docs/324). */}
                <IngredientAllergenFields value={formData} onChange={(patch) => setFormData((prev) => ({ ...prev, ...patch }))} />

                {/* Summary */}
                <div className="p-4 bg-muted/30 rounded-lg">
                  <h4 className="font-semibold mb-3">{t("ingredientes_summary_title")}</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>{t("ingredientes_summary_name_label")}</span>
                      <span className="font-medium">{formData.name || t("ingredientes_summary_no_name")}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>{t("ingredientes_summary_category_label")}</span>
                      <span className="font-medium">{formData.category ? getCategoryLabel(formData.category, language) : ""}</span>
                    </div>
                    {showPrice && (
                    <div className="flex justify-between">
                      <span>{t("ingredientes_summary_purchase_price_label")}</span>
                      <span className="font-medium">{formatCurrency(formData.pricing?.purchasePrice || 0)}</span>
                    </div>
                    )}
                    <div className="flex justify-between">
                      <span>{t("ingredientes_summary_net_content_label")}</span>
                      <span className="font-medium">
                        {formData.pricing?.netContent || 0}{" "}
                        {formData.unit ? getUnitLabel(formData.unit, language) : ""}
                      </span>
                    </div>
                    {showPrice && (
                    <div className="flex justify-between">
                      <span>{t("ingredientes_summary_price_per_unit_label")}</span>
                      <span className="font-medium text-primary">
                        {formatUnitPrice((formData.pricing?.purchasePrice || 0) / (formData.pricing?.netContent || 1))}
                      </span>
                    </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex justify-between">
            <div className="flex gap-2">
              {currentStep > 0 && (
                <Button variant="outline" onClick={prevStep} className="border-border bg-transparent">
                  {t("ingredientes_prev_button")}
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setShowAddDialog(false)
                  setShowEditDialog(false)
                  setIngredientToEdit(null)
                  resetForm()
                }}
                className="border-border"
              >
                {t("common_cancel")}
              </Button>
              {currentStep < FORM_STEPS.length - 1 ? (
                <Button
                  onClick={nextStep}
                  disabled={!isStepValid()}
                  data-journey="ing-next"
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {t("ingredientes_next_button")}
                  <ChevronRight className="h-4 w-4 ml-2" />
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  disabled={!isStepValid()}
                  data-journey="ing-submit"
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {ingredientToEdit ? <Edit className="h-4 w-4 mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
                  {ingredientToEdit ? t("ingredientes_update_button") : t("ingredientes_add_button")}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import Dialog */}
      <Dialog open={showImportDialog} onOpenChange={setShowImportDialog}>
        <DialogContent className="sm:max-w-4xl bg-card border-border max-h-[90vh] overflow-y-auto" data-journey="ing-import-dialog">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
              <Upload className="h-5 w-5" />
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
                      }}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>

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
            <Button variant="outline" onClick={() => setShowImportDialog(false)} className="border-border">
              {t("common_cancel")}
            </Button>
            <Button
              onClick={handleImport}
              disabled={!importFile || isImporting}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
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

      {/* Selección múltiple (docs/345) */}
      {bulk.active && (
        <BulkSelectBar
          count={bulk.ids.size}
          total={filteredAndSortedIngredients.length}
          onSelectAll={() => bulk.setAll(filteredAndSortedIngredients.map((i) => i.id))}
          onClear={bulk.clear}
          onDone={bulk.stop}
          onMigrate={seeCosts && !bulkTeamPreview && bulkTargets.length > 0 ? () => setShowBulkMigrate(true) : undefined}
          onDelete={() => setShowBulkDelete(true)}
        />
      )}
      <BulkMigrateDialog
        open={showBulkMigrate}
        onOpenChange={setShowBulkMigrate}
        count={bulk.ids.size}
        description={t("bulk_ingredients_migrate_desc")}
        targets={bulkTargets}
        run={async (targetId, onProgress) => {
          const total = bulk.ids.size
          onProgress(0, total)
          const res = await copyIngredientsToBusiness({
            sourceBusinessId: businessId || "main",
            targetBusinessId: targetId,
            ingredientIds: [...bulk.ids],
          })
          onProgress(total, total)
          if (user && res.copied > 0) {
            logActivity({
              user,
              businessId: targetId !== "main" ? targetId : null,
              module: "ingredientes",
              action: "migrated",
              entityLabel: `→ ${bulkTargets.find((b) => b.id === targetId)?.name ?? targetId}`,
              metadata: { count: res.copied, bulk: true },
            })
          }
          bulk.stop()
          return {
            done: res.copied,
            skipped: res.skipped,
            failed: [],
            note: res.fromSubrecipe > 0 ? t("bulk_ingredients_subrecipe_note").replace("{count}", String(res.fromSubrecipe)) : undefined,
          }
        }}
      />
      <BulkDeleteDialog
        open={showBulkDelete}
        onOpenChange={setShowBulkDelete}
        title={t("bulk_ingredients_delete_title").replace("{count}", String(bulk.ids.size))}
        description={t("bulk_ingredients_delete_desc")}
        confirmLabel={t("common_delete")}
        onConfirm={confirmBulkDelete}
      >
        {bulkAffectedRecipes.length > 0 && (
          <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
            {t("bulk_ingredients_affected").replace("{names}", bulkAffectedRecipes.map((r) => r.name).join(", "))}
          </p>
        )}
      </BulkDeleteDialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              {t("ingredientes_delete_dialog_title")}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {t("ingredientes_delete_dialog_desc_prefix")} <strong>"{ingredientToDelete?.name}"</strong>
              {t("ingredientes_delete_dialog_desc_suffix")}
              {ingredientToDelete?.category === "Sub Receta / produccion (Mise en place)" && (
                <div className="mt-2 p-2 bg-warning-soft border border-warning/30 rounded text-warning text-sm">
                  <strong>{t("ingredientes_note_label")}</strong> {t("ingredientes_delete_subrecipe_warning")}
                </div>
              )}
              {recipesUsingIngredientToDelete.length > 0 && (
                <div className="mt-2 p-3 bg-danger-soft border border-destructive/30 rounded text-sm">
                  <p className="font-medium text-destructive">
                    {t("ingredientes_delete_affected_recipes_title").replace(
                      "{count}",
                      String(recipesUsingIngredientToDelete.length),
                    )}
                  </p>
                  <ul className="mt-1.5 space-y-0.5 list-disc list-inside text-muted-foreground">
                    {recipesUsingIngredientToDelete.slice(0, 8).map((recipe) => (
                      <li key={recipe.id}>{recipe.name}</li>
                    ))}
                    {recipesUsingIngredientToDelete.length > 8 && (
                      <li>
                        {t("ingredientes_delete_affected_recipes_more").replace(
                          "{count}",
                          String(recipesUsingIngredientToDelete.length - 8),
                        )}
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteDialog(false)} className="border-border">
              {t("common_cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              <Trash2 className="h-4 w-4 mr-2" />
              {t("ingredientes_delete_confirm_button")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Merma Management Dialog */}
      {confirmDialog}

      {/* Panel de acciones del ingrediente: clic o toque en su fila (docs/219). */}
      <DetailPanel
        open={detailIngredient !== null}
        onOpenChange={(open) => !open && setDetailIngredient(null)}
        title={detailIngredient?.name ?? ""}
        badges={
          detailIngredient
            ? [
                { label: getCategoryLabel(detailIngredient.category, language) },
                ...(detailIngredient.merma?.enabled ? [{ label: t("panel_merma_active"), tone: "accent" as const }] : []),
              ]
            : []
        }
        stats={
          detailIngredient
            ? [
                ...(seeCosts ? [{ label: t("panel_purchase_price"), value: formatCurrency(detailIngredient.pricing?.purchasePrice || 0) }] : []),
                {
                  label: t("panel_net_content"),
                  value: `${detailIngredient.pricing?.netContent || 0} ${getUnitLabelFor(detailIngredient.unit, language, detailIngredient.pricing?.netContent || 0)}`,
                },
                ...(seeCosts ? [{ label: t("panel_price_per_unit"), value: formatUnitPrice(detailIngredient.pricing?.pricePerUnit || 0) }] : []),
                {
                  label: t("panel_used_in"),
                  value: getRecipes(businessId || "main").filter((r) => r.ingredients?.some((i) => i.ingredientId === detailIngredient.id)).length,
                },
                { label: t("ingredientes_col_supplier"), value: detailIngredient.supplier || "—" },
                {
                  label: t("panel_merma"),
                  value: !detailIngredient.merma?.enabled
                    ? t("panel_merma_none")
                    : detailIngredient.merma.useGlobal
                      ? `${Number(detailIngredient.merma.globalPercentage || 0).toFixed(0)}%`
                      : detailIngredient.merma.customType === "percentage"
                        ? `${Number(detailIngredient.merma.customPercentage || 0).toFixed(0)}%`
                        : t("panel_merma_active"),
                },
              ]
            : []
        }
        actions={
          detailIngredient
            ? [
                { key: "edit", label: t("ingredientes_tooltip_edit_ingredient"), icon: Edit, primary: true, onClick: () => handleEdit(detailIngredient) },
                {
                  key: "merma",
                  label: t("ingredientes_manage_merma_button"),
                  icon: Settings,
                  onClick: () =>
                    hasFeatureAccess("merma")
                      ? setShowMermaDialog(true)
                      : showInfo(t("ingredientes_merma_locked_title"), t("ingredientes_merma_locked_desc")),
                },
              ]
            : []
        }
        danger={
          detailIngredient
            ? { key: "delete", label: t("ingredientes_tooltip_delete_ingredient"), icon: Trash2, onClick: () => handleDelete(detailIngredient) }
            : undefined
        }
      />

      {/* Pistas por acción (docs/219): con 3 ingredientes, invitar a la merma; y el primer panel. */}
      <ActionHint
        id="ingredients-merma"
        when={!isLoading && ingredients.filter((ing) => ing.category !== SUBRECIPE_CLASSIFICATION).length >= 3 && canAccessMerma === true}
        selector='[data-tour="ingredientes-merma-button"]'
        title={t("hint_ingredients_merma_title")}
        description={t("hint_ingredients_merma_desc")}
        tip={t("hint_ingredients_merma_tip")}
        actionLabel={t("hint_ingredients_merma_cta")}
        onAction={() => setShowMermaDialog(true)}
        delay={1500}
      />
      <ActionHint
        id="ingredients-panel"
        when={detailIngredient !== null}
        selector='[data-tour="detail-panel-actions"]'
        title={t("hint_ingredients_panel_title")}
        description={t("hint_ingredients_panel_desc")}
        delay={900}
      />

      <MermaManagementDialog
        open={showMermaDialog}
        onOpenChange={setShowMermaDialog}
        businessId={businessId}
        ingredients={ingredients}
        onSave={handleMermaSave}
      />
    </div>
  )
}
