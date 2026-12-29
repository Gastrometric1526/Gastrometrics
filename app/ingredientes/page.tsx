"use client"

import { ReplaceIngredientDialog } from "@/components/ingredients/replace-ingredient-dialog"
import { useActiveMembership } from "@/lib/plan-access"
import { NextStepCard } from "@/components/next-step-card"
import { useCanSeeCosts } from "@/components/cost-gate"
import { InfoHint } from "@/components/info-hint"
import { ingredientsMissingPrice } from "@/lib/ingredient-completeness"
import { AuthGuard } from "@/components/auth-guard"
import type React from "react"
import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from "react"
import dynamic from "next/dynamic"
import { hasFeatureAccess, useFeatureAccess, useTeamPreview } from "@/lib/plan-access"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { IngredientBarcodeScanner } from "@/components/ingredients/ingredient-barcode-scanner"
import { IngredientBarcodePanel } from "@/components/ingredients/ingredient-barcode-panel"
import { IngredientBarcodeWorkbook } from "@/components/ingredients/ingredient-barcode-workbook"
import { QuickScannedIngredient } from "@/components/ingredients/quick-scanned-ingredient"
import { PendingBarcodeLink, type PendingIngredientCode } from "@/components/ingredients/pending-barcode-link"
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
  ChevronDown,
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
import { formatCurrency } from "@/lib/currency"

import { matchCategoryLabel } from "@/lib/ingredient-labels"
import type { Ingredient } from "@/types/ingredient"
import { categories, units, presentations } from "@/types/ingredient"
import { getCategoryLabel, getUnitLabel, getUnitLabelFor, getPresentationLabel } from "@/lib/ingredient-labels"
import { getIngredients, saveIngredientRows, ensureIngredientsLoaded, useIngredients, useIngredientsLoaded, deleteIngredientsBatch } from "@/lib/storage/ingredients"
import { useRecipes, useRecipesLoaded, refreshRecipesForIngredientDeletion } from "@/lib/storage/recipes"
import { findIngredientRecipeUsage, recipesUsingAnyIngredient } from "@/lib/ingredient-recipe-usage"
import { IngredientUsageList, type IngredientRecipeUsageStatus } from "@/components/ingredients/ingredient-recipe-usage"
// Excel (xlsx + exceljs, ~370 KB comprimidos) se carga al importar o exportar, no al abrir la pantalla (docs/359).
import { mapIngredientRows, splitPastedList, parseLocaleNumber, pickIngredientSheet, hasSuspiciousContent, type ImportedIngredientRow } from "@/lib/ingredient-import"
import { classifyWorkbook } from "@/lib/workbook-kind"
import { setPendingFile, takePendingFile } from "@/lib/pending-file"
import { guessCategory } from "@/lib/recipe-import/guess-category"
import { getCurrentCurrencyCode } from "@/lib/currency"
import { parseReceiptText } from "@/lib/receipt-import"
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
import { updateIngredientPricesAndRecalculate, requestSubRecipePricePrompt, type RecalculationResult } from "@/lib/recalculate"
import { ActivityTracker } from "@/lib/activity-tracker"
import { trackEvent } from "@/lib/analytics/track-event"
import { logActivity, logPriceRuleChanges, importFormat, notifyAdminActivity } from "@/lib/services/activity-log"
import { ingredientCreationSource } from "@/lib/services/activity-push"
import { IngredientAllergenFields } from "@/components/ingredient-allergen-fields"
import { AllergenReviewBanner, AllergenReviewDialog } from "@/components/allergen-review-dialog"
import { formatUnitPrice } from "@/lib/currency"
import { fileDate } from "@/lib/date-format"
import { rowsToCsv } from "@/lib/safe-csv"
import { useFormDraft } from "@/hooks/use-form-draft"
import { useContinueParam } from "@/hooks/use-continue-param"
import { DraftRestoredNotice } from "@/components/draft-restored-notice"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { DetailPanel } from "@/components/detail-panel"
import { ActionHint } from "@/components/action-hint"
import { isBeverageCategory,getPackageContent } from "@/lib/beverage"
import { AdviceSignal,hasGuidanceFact } from "@/lib/contextual-guidance/client"
import {pendingSuggestions} from "@/lib/allergen-suggest"
import { isExampleIngredientName, isExampleRecipeName } from "@/lib/example-seed"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import { SubrecipeTip } from "@/components/subrecipe-tip"
import { documentKind, documentText } from "@/lib/file-text"
import { BulkDeleteDialog, BulkMigrateDialog, BulkSelectBar, useBulkSelection } from "@/components/bulk-actions"
import { copyIngredientsToBusiness } from "@/lib/subrecipe/bulk-migration"
import { useAllBusinesses } from "@/lib/storage/businesses"

const IngredientImportDialog = dynamic(() => import("@/components/ingredients/ingredient-import-dialog").then((m) => m.IngredientImportDialog), { ssr: false })
const MermaManagementDialog = dynamic(() => import("@/components/merma-management-dialog").then((m) => m.MermaManagementDialog), { ssr: false })
const INGREDIENT_PAGE_SIZE = 100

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
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business")
  const { isLoggedIn, authChecked, user } = useAuth()
  const canAccessIngredients = useFeatureAccess("ingredients")
  const { t } = useLanguage()

  // Wait for the authenticated account BEFORE mounting catalog consumers.
  // Never start a catalog fetch with an unconfirmed session, or retain local
  // form/list state from a different account or business.
  if (!authChecked || !isLoggedIn || !user) return <AuthGuard>{null}</AuthGuard>
  if (canAccessIngredients === null) return null
  if (!canAccessIngredients) return <AdminRestrictedPage sectionName={t("nav_ingredientes")} />
  return <IngredientesPageContent key={JSON.stringify([user.id, businessId || "main"])} businessId={businessId} />
}

function IngredientesPageContent({ businessId }: { businessId: string | null }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const mounted=useRef(false)
  useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  const activeBusinessRef = useRef(businessId || "main")
  activeBusinessRef.current = businessId || "main"
  const { user } = useAuth()
  const activeAccountRef = useRef(user?.id)
  activeAccountRef.current = user?.id
  const canAccessMerma = useFeatureAccess("merma")
  const canAccessRecipes = useFeatureAccess("recipes")
  const { showSuccess, showError, showInfo } = useNotification()
  const { t, language } = useLanguage()
  // Precios de compra, costo promedio y valor solo para quien puede ver costos (docs/304).
  const seeCosts = useCanSeeCosts()
  // Pregunta de recálculo con la ventana de la app, no window.confirm (docs/218).
  const [askConfirm, confirmDialog] = useConfirmDialog()

  const sortOptions = useMemo(() => getSortOptions(t), [t])
  const FORM_STEPS = useMemo(() => getFormSteps(t), [t])

  // Una sola fuente reactiva del catálogo confirmado. Un segundo estado local
  // copiaba la primera lectura fría ([]) y quedaba obsoleto tras el reset/reintento
  // de la caché; el ingrediente existía en el servidor pero no se veía al recargar.
  const recipes = useRecipes(businessId)
  const recipesLoaded = useRecipesLoaded(businessId)
  const ingredients = useIngredients(businessId)
  const ingredientsLoaded = useIngredientsLoaded(businessId)
  const isLoading = !ingredientsLoaded
  const ownGuidanceIngredients = useMemo(()=>ingredients.filter(i=>i.category!==SUBRECIPE_CLASSIFICATION&&!i.recipeId&&!isExampleIngredientName(i.name)),[ingredients])
  const [justCreatedIngredient,setJustCreatedIngredient]=useState<string|null>(null)
  const guidanceAllergenPending=useMemo(()=>ownGuidanceIngredients.some(i=>pendingSuggestions(i).length>0),[ownGuidanceIngredients])
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [loadTimedOut, setLoadTimedOut] = useState(false)
  const [convertingSystem, setConvertingSystem] = useState(false)
  const conversionRunning=useRef(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("Todas")
  // Solo los ingredientes sin precio (docs/421); ?revisar=sin-precio lo abre desde el Dashboard.
  const [onlyMissingPrice, setOnlyMissingPrice] = useState(false)
  const [sortBy, setSortBy] = useState("name")

  // Dialog states
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [pendingCode,setPendingCode]=useState<PendingIngredientCode|null>(null)
  const [newCodeIngredient,setNewCodeIngredient]=useState<Ingredient|null>(null)
  const [scanRequest,setScanRequest]=useState(0)
  const pendingCodeRef=useRef<PendingIngredientCode|null>(null),pendingSaveRunning=useRef(false)
  const clearPendingCode=useCallback(()=>{pendingCodeRef.current=null;setPendingCode(null);setNewCodeIngredient(null)},[])
  const [showEditDialog, setShowEditDialog] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [importMounted, setImportMounted] = useState(false)
  useEffect(() => { if (showImportDialog) setImportMounted(true) }, [showImportDialog])
  // Tras importar ingredientes, se sugiere el siguiente paso: traer las recetas (docs/148).
  const [importedCount, setImportedCount] = useState(0)
  // ?continuar=1 («Continúa donde lo dejaste», docs/407): abre el formulario con el borrador.
  useContinueParam(() => setShowAddDialog(true))
  // ?import=1 (desde "Tu camino" del Dashboard): abre directo la importación.
  useEffect(() => {
    if (searchParams.get("import") !== "1") return
    setShowImportDialog(true)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("import")
    router.replace(params.size ? `/ingredientes?${params}` : "/ingredientes")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  // ?import=file: un libro de Excel que llega de Importar receta con su lista de
  // ingredientes (docs/394) se abre directo en la vista previa.
  useEffect(() => {
    if (searchParams.get("import") !== "file") return
    const file = takePendingFile("ingredients")
    const params = new URLSearchParams(searchParams.toString())
    params.delete("import")
    router.replace(params.size ? `/ingredientes?${params}` : "/ingredientes")
    if (!file) return
    setImportInitialFile(file)
    setShowImportDialog(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  // El libro también (o solo) trae una receta (docs/394): se ofrece llevarla a Mis Recetas.
  const [recipeFileAfter, setRecipeFileAfter] = useState<File | null>(null)
  const sendRecipeToImport = (file: File) => {
    setPendingFile("recipe", file)
    setShowImportDialog(false)
    setRecipeFileAfter(null)
    router.push(`/mis-recetas?import=file${businessId ? `&business=${encodeURIComponent(businessId)}` : ""}`)
  }
  // Revisar alérgenos sugeridos (docs/324); ?review=allergens la abre (aviso del Dashboard).
  const [showAllergenReview, setShowAllergenReview] = useState(false)
  useEffect(() => {
    if (searchParams.get("revisar") === "sin-precio") setOnlyMissingPrice(true)
    if (searchParams.get("review") !== "allergens") return
    setShowAllergenReview(true)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("review")
    router.replace(params.size ? `/ingredientes?${params}` : "/ingredientes")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  const [showMermaDialog, setShowMermaDialog] = useState(false)
  const [mermaMounted, setMermaMounted] = useState(false)
  useEffect(() => { if (showMermaDialog) setMermaMounted(true) }, [showMermaDialog])
  const [ingredientToEdit, setIngredientToEdit] = useState<Ingredient | null>(null)
  // Sin permiso de costos: el precio se escribe al crear un ingrediente, pero el de uno que ya
  // existe no se muestra ni se cambia (docs/304).
  const showPrice = seeCosts || !ingredientToEdit
  const [deleteSelection, setDeleteSelection] = useState<{ ingredient: Ingredient; businessId: string } | null>(null)
  const ingredientToDelete = deleteSelection?.businessId === (businessId || "main") ? deleteSelection.ingredient : null
  const [deletingIngredient, setDeletingIngredient] = useState(false)
  const [replaceSource, setReplaceSource] = useState<string | null>(null)
  const { active: replacementIsMember } = useActiveMembership()
  useEffect(() => { setReplaceSource(null) }, [user?.id, businessId])
  // Panel de acciones del ingrediente (docs/219).
  const [detailSelection, setDetailSelection] = useState<{ id: string; businessId: string } | null>(null)
  const detailIngredient = detailSelection?.businessId === (businessId || "main")
    ? ingredients.find(ingredient => ingredient.id === detailSelection.id) ?? null
    : null
  const setDetailIngredient = (ingredient: Ingredient | null) =>
    setDetailSelection(ingredient ? { id: ingredient.id, businessId: businessId || "main" } : null)
  const usageStatus: IngredientRecipeUsageStatus = canAccessRecipes !== true
    ? "restricted"
    : !recipesLoaded || !ingredientsLoaded ? "unavailable"
    // El storage pagina hasta el final y no publica una lista parcial ante error.
    : "ready"
  const usageCanList = usageStatus === "ready"
  const ingredientUsages = useMemo(
    () => detailIngredient && usageCanList
      ? findIngredientRecipeUsage(detailIngredient.id, ingredients, recipes)
      : [],
    [detailIngredient, usageCanList, ingredients, recipes],
  )
  const deletionDataVerified = usageStatus === "ready"
  const deletionUsages = useMemo(
    () => ingredientToDelete && usageCanList
      ? findIngredientRecipeUsage(ingredientToDelete.id, ingredients, recipes)
      : [],
    [ingredientToDelete, usageCanList, ingredients, recipes],
  )
  const deleteBlocked = !ingredientToDelete || !deletionDataVerified || deletionUsages.length > 0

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
    active: showAddDialog && !showEditDialog && !pendingCode,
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

  // Archivo que se abre ya leído en la importación (soltado aquí o desde Importar receta, docs/394).
  const [importInitialFile, setImportInitialFile] = useState<File | null>(null)

  // Drag and drop state
  const [isDragOver, setIsDragOver] = useState(false)

  const [activeSystem, setActiveSystem] = useState<"metric" | "imperial" | "mixed" | null>(null)

  // The cache itself handles retries and publishes each accepted snapshot.
  // Distinguish an unavailable catalog from a genuinely empty one.
  useEffect(()=>{
    setLoadTimedOut(false)
    if(ingredientsLoaded)return
    const timeout=setTimeout(()=>setLoadTimedOut(true),12000)
    return()=>clearTimeout(timeout)
  },[ingredientsLoaded,loadAttempt])
  const retryCatalog=()=>{
    setLoadAttempt(n=>n+1)
    void ensureIngredientsLoaded(businessId)
  }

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

  const missingPrice = useMemo(() => ingredientsMissingPrice(ingredients), [ingredients])
  const missingItems = useMemo(() => new Set(missingPrice), [missingPrice])
  // Filter and sort ingredients
  const filteredAndSortedIngredients = useMemo(() => {
    let filtered = ingredients
    const query = searchQuery.toLowerCase()

    // Apply search filter
    if (searchQuery.length >= 2) {
      filtered = filtered.filter(
        (ingredient) =>
          ingredient.name.toLowerCase().includes(query) ||
          ingredient.category.toLowerCase().includes(query) ||
          ingredient.supplier?.toLowerCase().includes(query),
      )
    }

    if (onlyMissingPrice) filtered = filtered.filter((i) => missingItems.has(i))

    // Apply category filter
    if (selectedCategory !== "Todas") {
      filtered = filtered.filter((ingredient) => ingredient.category === selectedCategory)
    }

    // Apply sorting
    const dates = sortBy === "recent" ? new Map(filtered.map((i) => [i, new Date(i.metadata?.updatedAt || 0).getTime()])) : undefined
    return [...filtered].sort((a, b) => {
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
          return dates!.get(b)! - dates!.get(a)!
        default:
          return 0
      }
    })

  }, [ingredients, searchQuery, selectedCategory, sortBy, onlyMissingPrice, missingItems])
  const [visibleLimit, setVisibleLimit] = useState(INGREDIENT_PAGE_SIZE)
  useEffect(() => { setVisibleLimit(INGREDIENT_PAGE_SIZE) }, [businessId, searchQuery, selectedCategory, sortBy, onlyMissingPrice])
  const shownIngredients = useMemo(() => filteredAndSortedIngredients.slice(0, visibleLimit), [filteredAndSortedIngredients,visibleLimit])
  const filteredIds = useMemo(() => filteredAndSortedIngredients.map((i) => i.id), [filteredAndSortedIngredients])
  const filteredSummary = useMemo(() => {
    let value = 0, cost = 0
    const categories = new Set<string>()
    for (const i of filteredAndSortedIngredients) {
      value += i.pricing?.purchasePrice || 0
      cost += i.pricing?.pricePerUnit || 0
      categories.add(i.category)
    }
    return { value, avgCost: filteredAndSortedIngredients.length ? cost / filteredAndSortedIngredients.length : 0, categories: categories.size }
  }, [filteredAndSortedIngredients])
  // Sin ingredientes sin precio, el filtro no tiene nada que mostrar (docs/423): se quita solo
  // en vez de dejar «0 ingredientes encontrados». Espera a que la lista esté cargada.
  useEffect(() => {
    if (onlyMissingPrice && ingredients.length > 0 && missingPrice.length === 0) setOnlyMissingPrice(false)
  }, [onlyMissingPrice, ingredients.length, missingPrice.length])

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
        setImportInitialFile(excelFile)
        setShowImportDialog(true)
      } else {
        showError(t("ingredientes_toast_invalid_file_title"), t("ingredientes_toast_invalid_file_desc"))
      }
    },
    [showError, t],
  )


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
    if (!ingredientsLoaded || !mounted.current || pendingSaveRunning.current) return
    if (!isStepValid() || (pendingCode && !ingredientToEdit && (!formData.name?.trim() || !formData.category || !(units as readonly string[]).includes(formData.unit || "") || !Number.isFinite(formData.pricing?.purchasePrice) || !Number.isFinite(formData.pricing?.netContent) || Number(formData.pricing?.purchasePrice)<=0 || Number(formData.pricing?.netContent)<=0))) {
      showError(t("ingredientes_toast_incomplete_title"), t("ingredientes_toast_incomplete_desc"))
      return
    }

    if(pendingCode)pendingSaveRunning.current=true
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
        const replacement = { ...ingredientData, id: ingredientToEdit.id }
        let savedByCascade = false

        if (priceChanged) {
          const confirmRecalculate = await askConfirm(
            t("ingredientes_confirm_price_changed")
              .replace("{old}", contentOnlyChanged ? formatCurrency(oldUnitPrice) : formatCurrency(oldPurchasePrice))
              .replace("{new}", contentOnlyChanged ? formatCurrency(newUnitPrice) : formatCurrency(newPurchasePrice)),
            { title: t("ingredientes_confirm_price_title"), confirmLabel: t("ingredientes_confirm_price_ok") },
          )

          if (confirmRecalculate) {
            try {
              const result = await updateIngredientPricesAndRecalculate(
                businessId || "main",
                [{ id: ingredientToEdit.id, price: newPurchasePrice, replacement }], user?.id,
              )
              savedByCascade = true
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
              showError(t("ingredientes_toast_recalc_error_title"), t("cost_recalc_unconfirmed"))
              return
            }
          }
        }

        if (!savedByCascade) await saveIngredientRows([replacement], businessId, user?.id)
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

        await saveIngredientRows([newIngredient], businessId, user?.id)
        if(user?.id&&mounted.current&&activeAccountRef.current===user.id)setJustCreatedIngredient(newIngredient.id)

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
            metadata: {
              source: ingredientCreationSource(pendingCode),
              ...(newIngredient.recipeId || newIngredient.category === "Sub Receta / produccion (Mise en place)" ? { kind: "subrecipe" } : {}),
            },
          })
        }

        showSuccess(t("ingredientes_toast_created_title"), t("ingredientes_toast_created_desc"))
        if(!pendingCode)ingredientDraft.clear()
        if(pendingCode&&pendingCodeRef.current===pendingCode&&mounted.current&&activeAccountRef.current===user?.id)setNewCodeIngredient(newIngredient)
        setShowAddDialog(false)
        trackEvent("first_ingredient_created", businessId)
      }

      // Reset form
      resetForm()
    } catch (error) {
      console.error("Error saving ingredient:", error)
      showError(t("ingredientes_toast_save_error_title"), t("ingredientes_toast_save_error_desc"))
    } finally {pendingSaveRunning.current=false}
  }

  // Same storage, scope, activity and cost conventions as the full wizard.
  // The quick dialog supplies a stable ID for uncertain retries and separately
  // confirms the scoped barcode link with its own immutable operation ID.
  const persistQuickIngredient = async (item: Ingredient) => {
    if (!pendingCode || pendingCodeRef.current !== pendingCode || !ingredientsLoaded || !mounted.current || !user || activeAccountRef.current !== user.id || !hasFeatureAccess("ingredients")) throw Error("scope")
    await saveIngredientRows([item], businessId, user.id)
    if(!mounted.current||activeAccountRef.current!==user.id||pendingCodeRef.current!==pendingCode)throw Error("scope")
    setJustCreatedIngredient(item.id)
    window.dispatchEvent(new CustomEvent("ingredientsUpdated",{detail:{businessId:businessId||"main",action:"create",ingredientId:item.id}}))
    ActivityTracker.addActivity(t("ingredientes_activity_created").replace("{name}",item.name),"ingredient",businessId||undefined,{action:"create",ingredientId:item.id})
    logActivity({user,businessId:businessId&&businessId!=="main"?businessId:null,module:"ingredientes",action:"created",entityLabel:item.name,metadata:{source:ingredientCreationSource(pendingCode)}})
    trackEvent("first_ingredient_created",businessId)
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

  // Mostrar las referencias existentes antes de ofrecer el borrado.
  // Antes no había forma de saber, antes de confirmar, qué recetas quedarían con un
  // ingrediente roto/faltante al borrarlo — pedido explícito: avisar cuáles se
  // afectan (mismo filtro que ya usa lib/recalculate.ts para el caso de cambio de
  // precio, aplicado aquí al borrado).
  const handleDelete = (ingredient: Ingredient) => {
    setDeleteSelection({ ingredient, businessId: businessId || "main" })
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
    () => showBulkDelete && usageCanList ? recipesUsingAnyIngredient(recipes, bulk.ids) : [],
    [showBulkDelete, usageCanList, recipes, bulk.ids],
  )
  const bulkDeleteBlocked = !deletionDataVerified || bulkAffectedRecipes.length > 0
  // Revalidar en el servidor antes de la acción destructiva: otra persona podría
  // haber añadido una referencia después de que se abrió esta pantalla.
  const verifyNoReferences = async (ids: ReadonlySet<string>, scope: string | null): Promise<boolean> => {
    const accountId = activeAccountRef.current
    if (!accountId || !hasFeatureAccess("recipes") || !hasFeatureAccess("ingredients")) return false
    const fresh = await refreshRecipesForIngredientDeletion(scope)
    return mounted.current && activeBusinessRef.current === (scope || "main") && activeAccountRef.current === accountId
      && hasFeatureAccess("recipes") && hasFeatureAccess("ingredients")
      && fresh !== null
      && recipesUsingAnyIngredient(fresh, ids).length === 0
  }
  const confirmBulkDelete = async () => {
    if (bulkDeleteBlocked || !(await verifyNoReferences(bulk.ids, businessId))) {
      showInfo(t("ingredientes_delete_dialog_title"), t("ingredient_delete_verify"))
      return
    }
    const selectedIds = [...bulk.ids]
    const accountId = activeAccountRef.current
    const deleted = await deleteIngredientsBatch(selectedIds, businessId)
    if (!mounted.current || activeBusinessRef.current !== (businessId || "main") || activeAccountRef.current !== accountId) return
    const count = deleted.length
    const failed = count !== selectedIds.length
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
    if (failed) showError(t("ingredientes_toast_delete_error_title"), t("ingredient_delete_partial").replace("{count}", String(count)).replace("{total}", String(selectedIds.length)))
    else showSuccess(t("ingredientes_toast_deleted_title"), t("bulk_ingredients_deleted").replace("{count}", String(count)))
    setShowBulkDelete(false)
    bulk.stop()
  }

  // Borrar solo ingredientes sin referencias confirmadas.
  const confirmDelete = async () => {
    if (!ingredientToDelete || deleteBlocked || deletingIngredient) return
    setDeletingIngredient(true)

    try {
      if (!(await verifyNoReferences(new Set([ingredientToDelete.id]), businessId))) {
        showInfo(t("ingredientes_delete_dialog_title"), t("ingredient_delete_verify"))
        return
      }
      const accountId = activeAccountRef.current
      const deleted = await deleteIngredientsBatch([ingredientToDelete.id], businessId)
      if (!mounted.current || activeBusinessRef.current !== (businessId || "main") || activeAccountRef.current !== accountId) return
      if (!deleted.includes(ingredientToDelete.id)) throw new Error("Ingredient deletion failed")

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
      setDeleteSelection(null)
    } catch (error) {
      console.error("Error deleting ingredient:", error)
      showError(t("ingredientes_toast_delete_error_title"), t("ingredientes_toast_delete_error_desc"))
    } finally {
      setDeletingIngredient(false)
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

      const csvContent = rowsToCsv(exportData)

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" })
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
    if(!ingredientsLoaded || !mounted.current) throw new Error("ingredient-catalog-unavailable")
    const current = new Map(getIngredients(businessId).map(i => [i.id, i]))
    const changed = updatedIngredients.filter(i => JSON.stringify(current.get(i.id)) !== JSON.stringify(i))
    await saveIngredientRows(changed, businessId, user?.id)
    // The merma dialog announces success only after dependent recipe costs are confirmed.
  }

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
      if (!ingredientsLoaded || conversionRunning.current) return
      conversionRunning.current=true
      setConvertingSystem(true)
      try {
        const { updatedIngredients, changes } = convertCatalogToSystem(targetSystem)
        const changedIds=new Set(changes.map(c=>c.ingredientId))
        await saveIngredientRows(updatedIngredients.filter(i => changedIds.has(i.id)), businessId, user?.id)
        await persistUnitChangeSideEffects(changes, businessId)
        successToast(updatedIngredients.length)
        window.dispatchEvent(
          new CustomEvent("ingredientsUpdated", {
            detail: { businessId: businessId || "main", data: updatedIngredients, action: "unit-conversion", targetSystem },
          }),
        )
      } catch (error) {
        console.error("[ingredientes] Error al convertir el sistema de unidades:", error)
        showError(targetSystem === "metric" ? t("ingredientes_toast_convert_metric_error") : t("ingredientes_toast_convert_imperial_error"))
      } finally {
        conversionRunning.current=false
        if(mounted.current)setConvertingSystem(false)
      }
    },
    [ingredientsLoaded, convertCatalogToSystem, businessId, user?.id, showError, t],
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
              <div className="bg-card p-8 rounded-lg border-2 border-dashed border-primary">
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
              <div className="rounded-lg border border-primary/40 bg-primary-soft/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t("ingredientes_next_recipes_title").replace("{count}", String(importedCount))}
                  </p>
                  <p className="text-xs text-text-3">{t("ingredientes_next_recipes_desc")}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {recipeFileAfter ? (
                    <Button size="sm" onClick={() => sendRecipeToImport(recipeFileAfter)}>
                      {t("ingredientes_import_recipe_cta")}
                    </Button>
                  ) : (
                    <Link href={`/mis-recetas?import=1${businessId ? `&business=${businessId}` : ""}`}>
                      <Button size="sm">
                        {t("ingredientes_next_recipes_cta")}
                      </Button>
                    </Link>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setImportedCount(0)} aria-label={t("common_close")}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
            <div className="flex flex-col items-start gap-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
              <div className="flex flex-col items-start sm:flex-row sm:items-center gap-2 md:gap-4">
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
                  <div className="flex items-center gap-2">
                    <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">
                      {t("ingredientes_page_title")}
                    </h1>
                    <InfoHint about={t("ingredientes_page_title")}>{t("ingredientes_page_subtitle")}</InfoHint>
                  </div>
                </div>
              </div>

              <div data-testid="ingredients-primary-actions" className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-start md:gap-3 2xl:justify-end max-sm:[&>button]:h-auto max-sm:[&>button]:min-h-11 max-sm:[&>button]:whitespace-normal max-sm:[&>button]:py-2">
                {ingredients.some((ing) => ing.merma?.enabled) && (
                  <div className="col-span-2 flex min-h-11 items-center gap-2 py-2 sm:col-span-1">
                    <div className="w-2 h-2 shrink-0 bg-success rounded-full"></div>
                    <span className="text-sm font-semibold text-success">
                      {t("ingredientes_merma_system_active_badge")}
                    </span>
                  </div>
                )}

                <Button
                  data-tour="ing-new"
                  onClick={() => setShowAddDialog(true)}
                  disabled={isLoading}
                  className="col-span-2 gap-2 sm:col-span-1"
                >
                  <Plus className="h-4 w-4" />
                  {t("ingredientes_new_ingredient_button")}
                </Button>
                {user && !bulkTeamPreview && <div className="col-span-2 min-w-0 sm:col-span-1"><IngredientBarcodeScanner key={JSON.stringify([user.id,businessId])} userId={user.id} businessId={businessId} ingredients={ingredients} disabled={isLoading||!!pendingCode} openRequest={scanRequest} onCreate={(identity,provider,method)=>{if(showAddDialog||showEditDialog||pendingCodeRef.current||!mounted.current||pendingSaveRunning.current)return false;const parked={identity,provider,method};pendingCodeRef.current=parked;setPendingCode(parked);setNewCodeIngredient(null);return true}}/></div>}
                <Button
                  data-tour="ing-import"
                  variant="outline"
                  onClick={() => setShowImportDialog(true)}
                  disabled={isLoading}
                  className="gap-2"
                >
                  <Upload className="h-4 w-4" />
                  {t("ingredientes_import_excel_button")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    hasFeatureAccess("merma")
                      ? setShowMermaDialog(true)
                      : showInfo(t("ingredientes_merma_locked_title"), t("ingredientes_merma_locked_desc"))
                  }
                  className="gap-2"
                  disabled={ingredients.length === 0}
                  data-tour="ingredientes-merma-button"
                >
                  <Settings className="h-4 w-4" />
                  {t("ingredientes_manage_merma_button")}
                  {canAccessMerma === false && <Lock className="h-3.5 w-3.5 opacity-60" />}
                </Button>
                <details className="relative min-w-0 col-span-2 sm:col-span-1" data-tour="ing-more-actions">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-2 rounded-lg border-[1.5px] border-foreground/75 bg-transparent px-3 py-2 text-sm font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden" role="button" data-testid="ingredients-more-actions">
                    {t("scanner_more_actions")}<ChevronDown className="h-4 w-4 shrink-0" aria-hidden/>
                  </summary>
                  <div className="mt-2 grid min-w-0 gap-2 rounded-lg border bg-card p-2 shadow-sm sm:absolute sm:right-0 sm:z-20 sm:w-64" onClick={e=>{if((e.target as HTMLElement).closest("button:not(:disabled)"))e.currentTarget.closest("details")?.removeAttribute("open")}}>
                <Button
                  variant="outline"
                  onClick={handleExport}
                  className="gap-2"
                  disabled={ingredients.length === 0}
                >
                  <Download className="h-4 w-4" />
                  {t("common_export")}
                </Button>
                {ingredients.length > 0 && (
                  <Button
                    data-tour="ing-select"
                    variant={bulk.active ? "selected" : "outline"}
                    onClick={bulk.active ? bulk.stop : bulk.start}
                    aria-pressed={bulk.active}
                    className="gap-2"
                  >
                    <ListChecks className="h-4 w-4" />
                    {t("bulk_select")}
                  </Button>
                )}
                  {user && !replacementIsMember && !bulkTeamPreview && <IngredientBarcodeWorkbook key={JSON.stringify([user.id,businessId])} userId={user.id} businessId={businessId} ingredients={ingredients}/>}
                  </div>
                </details>
              </div>
            </div>

            {/* Cifras en una franja (identidad «Oficio de cocina», docs/371). */}
            <StatStrip>
              <StatStripItem value={stats.totalIngredients} label={t("ingredientes_stat_total")} />
              <StatStripItem value={stats.subRecipes} label={t("ingredientes_stat_subrecipes")} />
              {seeCosts && <StatStripItem value={<StatAmount value={formatCurrency(stats.avgCost)} />} label={t("ingredientes_stat_avg_cost")} />}
              <StatStripItem value={stats.categories} label={t("ingredientes_stat_categories")} />
              {seeCosts && <StatStripItem wide value={<StatAmount value={formatCurrency(stats.totalValue)} />} label={t("ingredientes_stat_total_value")} />}
            </StatStrip>

            {/* Ingredientes sin precio (docs/421): se avisa siempre, con un filtro para verlos. */}
            {missingPrice.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning-soft/50 p-3 sm:flex-row sm:items-center sm:justify-between" data-testid="ingredients-missing-price">
                <p className="flex items-start gap-2 text-sm text-foreground">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <span>
                    <span className="font-semibold">
                      {(missingPrice.length === 1 ? t("ingredientes_missing_price_one") : t("ingredientes_missing_price_many")).replace("{n}", String(missingPrice.length))}
                    </span>{" "}
                    <span className="text-muted-foreground">{t("ingredientes_missing_price_desc")}</span>
                  </span>
                </p>
                <Button
                  size="sm"
                  variant={onlyMissingPrice ? "selected" : "outline"}
                  aria-pressed={onlyMissingPrice}
                  className="shrink-0"
                  onClick={() => setOnlyMissingPrice((v) => !v)}
                >
                  {onlyMissingPrice ? t("ingredientes_missing_price_show_all") : t("ingredientes_missing_price_show")}
                </Button>
              </div>
            )}

            <NextStepCard place="ingredients" businessId={businessId} />

            {/* Barra de búsqueda y filtros en una fila, sin caja (identidad «Oficio de cocina», docs/371). */}
            <div className="space-y-2" data-tour="ing-search">
              <div className="flex flex-col gap-2 md:flex-row">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder={t("ingredientes_search_placeholder")}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:flex">
                    <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                    <SelectTrigger className="w-full sm:w-60">
                      <Filter className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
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
                    <SelectTrigger className="w-full sm:w-60">
                      <TrendingUp className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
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
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border pb-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">
                    {t("ingredientes_found_count").replace("{count}", String(filteredAndSortedIngredients.length))}
                  </span>
                  {selectedCategory !== "Todas" && (
                    <Badge variant="outline">{getCategoryLabel(selectedCategory, language)}</Badge>
                  )}
                  {searchQuery && (
                    <Badge variant="outline">
                      {t("ingredientes_search_label")}: «{searchQuery}»
                    </Badge>
                  )}
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                  {activeSystem === "mixed" && (
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <AlertCircle className="h-3 w-3" />
                      {t("ingredientes_mixed_system")}
                    </div>
                  )}
                  <div className="flex items-center gap-2" data-tour="ing-unit-switch">
                    <Scale
                      className={`h-4 w-4 ${activeSystem === "metric" ? "text-foreground" : "text-muted-foreground"}`}
                    />
                    <span
                      className={`text-sm font-medium ${activeSystem === "metric" ? "text-foreground" : "text-muted-foreground"}`}
                    >
                      {t("ingredientes_metric_label")}
                    </span>
                    <SwitchPrimitives.Root
                      checked={activeSystem === "imperial"}
                      onCheckedChange={(checked) => (checked ? convertToImperial() : convertToMetric())}
                      disabled={isLoading || convertingSystem || ingredients.length === 0}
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
                      /
                  >
                    </SwitchPrimitives.Root>
                    <span
                      className={`text-sm font-medium ${activeSystem === "imperial" ? "text-foreground" : "text-muted-foreground"}`}
                    >
                      {t("ingredientes_imperial_label")}
                    </span>
                    <Ruler
                      className={`h-4 w-4 ${activeSystem === "imperial" ? "text-foreground" : "text-muted-foreground"}`}
                    />
                  </div>
                  <div className="hidden text-xs text-muted-foreground md:block">{t("ingredientes_drag_hint")}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Main Content */}
          {!isLoading && (
            <AllergenReviewBanner ingredients={ingredients} onOpen={() => setShowAllergenReview(true)} className="mb-4" />
          )}
          <AllergenReviewDialog open={showAllergenReview} onOpenChange={setShowAllergenReview} ingredients={ingredients} businessId={businessId} />
          {isLoading && loadTimedOut ? (
            <Card className="border-border bg-card" role="alert" data-testid="ingredients-load-error">
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12">
                <AlertCircle className="h-8 w-8 text-muted-foreground" aria-hidden />
                <h3 className="text-lg font-semibold">{t("ingredientes_toast_load_error_title")}</h3>
                <p className="text-sm text-muted-foreground">{t("ingredientes_toast_load_error_desc")}</p>
                <Button variant="outline" onClick={retryCatalog}>{t("admin_ui_retry")}</Button>
              </CardContent>
            </Card>
          ) : isLoading ? (
            <div className="flex items-center justify-center py-16" role="status" aria-busy="true">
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
                <div className={`flex gap-4 ${ingredients.length === 0 ? "flex-col-reverse sm:flex-row-reverse" : "flex-col sm:flex-row"}`}>
                  <Button
                    variant={ingredients.length === 0 ? "outline" : "default"}
                    onClick={() => setShowAddDialog(true)}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    {ingredients.length === 0
                      ? t("ingredientes_add_first_button")
                      : t("ingredientes_new_ingredient_button")}
                  </Button>
                  <Button
                    variant={ingredients.length === 0 ? "default" : "outline"}
                    onClick={() => setShowImportDialog(true)}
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
                  items={shownIngredients}
                  selectionScope={filteredIds}
                  allItems={ingredients}
                  businessId={businessId}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onChange={(updated) => {
                    const previous = new Map(ingredients.map(i => [i.id, i]))
                    const changed = updated.filter(i => previous.get(i.id) !== i)
                    void saveIngredientRows(changed, businessId, user?.id).catch(
                      () => showError(t("ingredientes_toast_save_error_title"), t("ingredientes_toast_save_error_desc")),
                    )
                  }}
                  onUnitChange={() => setActiveSystem(null)}
                  mermaSystemEnabled={ingredients.some((ing) => ing.merma?.enabled)}
                  onOpenDetails={setDetailIngredient}
                  selection={bulk.active ? bulk : undefined}
                />
                {shownIngredients.length < filteredAndSortedIngredients.length && (
                  <div className="flex justify-center p-4 border-t border-border">
                    <Button variant="outline" className="min-h-11 whitespace-normal" onClick={() => setVisibleLimit((n) => n + INGREDIENT_PAGE_SIZE)} data-testid="ingredients-show-more">
                      {t("catalog_show_more").replace("{shown}", String(shownIngredients.length)).replace("{total}", String(filteredAndSortedIngredients.length))}
                    </Button>
                  </div>
                )}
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
                          filteredSummary.value,
                        )}
                      </p>
                    </div>
                    )}
                    {seeCosts && (
                    <div className="text-center">
                      <span className="font-semibold text-foreground">{t("ingredientes_summary_avg_cost_label")}</span>
                      <p className="text-xl font-bold text-warning">
                        {formatCurrency(
                          filteredSummary.avgCost,
                        )}
                      </p>
                    </div>
                    )}
                    <div className="text-center">
                      <span className="font-semibold text-foreground">
                        {t("ingredientes_summary_unique_categories_label")}
                      </span>
                      <p className="text-xl font-bold text-primary">
                        {filteredSummary.categories}
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {pendingCode&&!newCodeIngredient&&user&&!showAddDialog&&!showEditDialog&&<QuickScannedIngredient key={JSON.stringify([pendingCode.identity.kind,pendingCode.identity.canonical])} pending={pendingCode} userId={user.id} businessId={businessId} ingredients={ingredients}
        onSave={persistQuickIngredient} onClose={clearPendingCode}
        onDone={next=>{showSuccess(t("ingredientes_toast_created_title"),t("barcode_catalog_saved"));clearPendingCode();if(next)setScanRequest(n=>n+1)}}
        onAdvanced={value=>{
          const now=new Date().toISOString()
          setFormData({name:value.name,category:value.category,unit:value.unit||"gramos",presentation:value.presentation,supplier:value.supplier,notes:"",
            pricing:{purchasePrice:value.price,netContent:value.content,pricePerUnit:0,lastUpdated:now},
            metadata:{createdAt:now,updatedAt:now,version:1}})
          setCurrentStep(0);setShowAddDialog(true)
        }}/>}
      {pendingCode&&newCodeIngredient&&user&&!showAddDialog&&<PendingBarcodeLink key={newCodeIngredient.id} pending={pendingCode} ingredient={newCodeIngredient} userId={user.id} businessId={businessId} onClose={clearPendingCode}/>}
      {/* Add/Edit Ingredient Dialog - Wizard Style */}
      <Dialog
        open={showAddDialog || showEditDialog}
        onOpenChange={(open) => {
          if (!open) {
            if(pendingSaveRunning.current)return
            if(!newCodeIngredient)clearPendingCode()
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

          {pendingCode&&!ingredientToEdit&&<div className="rounded border p-2 text-sm"><p>{t("barcode_catalog_parked")}</p><code className="break-all text-xs">{pendingCode.identity.canonical}</code></div>}
          {!ingredientToEdit && !pendingCode && (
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

                {/* Alérgenos primero (docs/421): antes quedaban debajo de las notas y no se veían. */}
                <IngredientAllergenFields value={formData} onChange={(patch) => setFormData((prev) => ({ ...prev, ...patch }))} />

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
                <Button variant="outline" onClick={prevStep}>
                  {t("ingredientes_prev_button")}
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  if(pendingSaveRunning.current)return
                  clearPendingCode()
                  setShowAddDialog(false)
                  setShowEditDialog(false)
                  setIngredientToEdit(null)
                  resetForm()
                }}
              >
                {t("common_cancel")}
              </Button>
              {currentStep < FORM_STEPS.length - 1 ? (
                <Button
                  onClick={nextStep}
                  disabled={!isStepValid()}
                  data-journey="ing-next"
                >
                  {t("ingredientes_next_button")}
                  <ChevronRight className="h-4 w-4 ml-2" />
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  disabled={isLoading || !isStepValid()}
                  data-journey="ing-submit"
                >
                  {ingredientToEdit ? <Edit className="h-4 w-4 mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
                  {ingredientToEdit ? t("ingredientes_update_button") : t("ingredientes_add_button")}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Importar ingredientes: su propio componente desde docs/412 (también se abre en la bienvenida). */}
      {(showImportDialog || importMounted) && <IngredientImportDialog
        open={showImportDialog && ingredientsLoaded}
        onOpenChange={(open) => {
          setShowImportDialog(open)
          if (!open) setImportInitialFile(null)
        }}
        businessId={businessId}
        initialFile={importInitialFile}
        onImported={(count, recipeFile) => {
          if (count > 0) setImportedCount(count)
          setRecipeFileAfter(recipeFile)
        }}
      />}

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
        confirmDisabled={bulkDeleteBlocked}
        onConfirm={confirmBulkDelete}
      >
        {bulkDeleteBlocked && (
          <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
            {deletionDataVerified
              ? t("ingredient_delete_bulk_linked").replace("{names}", bulkAffectedRecipes.map(r => r.name).join(", "))
              : t("ingredient_delete_verify")}
          </p>
        )}
      </BulkDeleteDialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog && ingredientToDelete !== null} onOpenChange={(open) => !deletingIngredient && setShowDeleteDialog(open)}>
        <DialogContent className="bg-card border-border max-h-[85dvh] overflow-y-auto">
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
            </DialogDescription>
          </DialogHeader>
          {deleteBlocked && (
            <>
              <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
                {deletionDataVerified ? t("ingredient_delete_linked") : t("ingredient_delete_verify")}
              </p>
              <IngredientUsageList businessId={businessId} status={usageStatus} usages={deletionUsages} editDirect={seeCosts === true} />
              {user && !replacementIsMember && seeCosts === true && ingredientToDelete && deletionUsages.some(u => u.direct) && !ingredientToDelete.recipeId && !ingredientToDelete.recipeData?.originalRecipeId &&
                <Button variant="outline" onClick={() => { setReplaceSource(ingredientToDelete.id); setShowDeleteDialog(false) }}>{t("ingredient_replace_title")}</Button>}
            </>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={deletingIngredient} onClick={() => setShowDeleteDialog(false)}>
              {t("common_cancel")}
            </Button>
            <Button variant="destructive" disabled={deleteBlocked || deletingIngredient} onClick={confirmDelete}>
              <Trash2 className="h-4 w-4 mr-2" />
              {t("ingredientes_delete_confirm_button")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {replaceSource && user && !replacementIsMember && <ReplaceIngredientDialog key={`${user.id}:${businessId}:${replaceSource}`} userId={user.id} businessId={businessId} sourceId={replaceSource} onClose={() => setReplaceSource(null)} />}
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
                  value: usageStatus === "ready" ? ingredientUsages.length : "—",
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
      >
        {detailIngredient && (
          <>
          <IngredientUsageList businessId={businessId} status={usageStatus} usages={ingredientUsages} />
          {user && !bulkTeamPreview && <IngredientBarcodePanel key={JSON.stringify([user.id,businessId,detailIngredient.id])} userId={user.id} businessId={businessId} ingredient={detailIngredient} supplierIngredients={ingredients}/>}
          </>
        )}
      </DetailPanel>

      <AdviceSignal id="ingredientes-16" when={ingredientsLoaded&&ownGuidanceIngredients.length>0&&hasGuidanceFact(user?.id,businessId,"barcode-unlinked-reviewed")&&!hasGuidanceFact(user?.id,businessId,"barcode-linked")&&!pendingCode} selector='[data-testid="scanner-open-catalog"]'/>
      <AdviceSignal id="ingredientes-17" when={ingredientsLoaded&&hasGuidanceFact(user?.id,businessId,"unknown-scan-dismissed")&&!hasGuidanceFact(user?.id,businessId,"barcode-linked")&&!pendingCode} selector='[data-testid="scanner-open-catalog"]'/>
      <AdviceSignal id="extra-03" when={ingredientsLoaded&&ownGuidanceIngredients.length>0&&hasGuidanceFact(user?.id,businessId,"internal-code-created")&&!hasGuidanceFact(user?.id,businessId,"internal-label-viewed")&&!pendingCode} selector='[data-tour="ing-table"]'/>
      <AdviceSignal id="extra-04" when={ingredientsLoaded&&ownGuidanceIngredients.length>0&&hasGuidanceFact(user?.id,businessId,"barcode-multiple-confirmed")&&!hasGuidanceFact(user?.id,businessId,"barcode-workbook-exported")&&!pendingCode} selector='[data-tour="ing-more-actions"]'/>
      <AdviceSignal id="ingredientes-02" when={ingredientsLoaded&&ownGuidanceIngredients.length===1&&ownGuidanceIngredients.some(i=>i.id===justCreatedIngredient&&(!i.supplier?.trim()||!i.presentation))} selector='[data-tour="ing-table"]'/>
      <AdviceSignal id="ingredientes-08" when={ingredientsLoaded&&ownGuidanceIngredients.some(i=>i.id===justCreatedIngredient&&i.allergens===undefined)} selector='[data-tour="ing-table"]'/>
      <AdviceSignal id="barra-02" when={ingredientsLoaded&&ownGuidanceIngredients.filter(i=>isBeverageCategory(i.category)).length===1&&ownGuidanceIngredients.some(i=>i.id===justCreatedIngredient&&isBeverageCategory(i.category)&&getPackageContent(i)>0)} selector='[data-tour="ing-table"]'/>
      <AdviceSignal id="ingredientes-07" when={ingredientsLoaded&&ownGuidanceIngredients.some(i=>i.merma?.enabled===true&&i.merma.customType==="quantity"&&i.merma.customValue>0&&!i.yieldTest)} selector='[data-tour="ingredientes-merma-button"]'/>
      <AdviceSignal id="ingredientes-05" when={ingredientsLoaded&&ownGuidanceIngredients.length===0&&recipesLoaded&&recipes.some(r=>!isExampleRecipeName(r.name))} selector='[data-tour="ing-import"]'/>
      <AdviceSignal id="ingredientes-09" when={ingredientsLoaded&&guidanceAllergenPending} selector='[data-tour="ing-allergen-review"]'/>
      {/* Pistas por acción (docs/219): con 3 ingredientes, invitar a la merma; y el primer panel. */}
      <ActionHint
        id="ingredients-merma"
        when={ingredientsLoaded && ownGuidanceIngredients.length >= 3 && !ownGuidanceIngredients.some(ing=>ing.merma?.enabled) && canAccessMerma === true}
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

      {(showMermaDialog || mermaMounted) && <MermaManagementDialog
        open={showMermaDialog && ingredientsLoaded}
        onOpenChange={setShowMermaDialog}
        businessId={businessId}
        ingredients={ingredients}
        onSave={handleMermaSave}
      />}
    </div>
  )
}
