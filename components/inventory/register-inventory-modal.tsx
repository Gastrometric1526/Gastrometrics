"use client"
import {markGuidanceFact} from "@/lib/contextual-guidance/client"

import { documentKind } from "@/lib/file-text"
import { abortOcrWait } from "@/lib/recipe-import/ocr-cancel"
import { packageContentLabel } from "@/lib/presentation-label"
import type React from "react"
import { flushSync } from "react-dom"

import { useState, useEffect, useRef, useMemo, useCallback, useDeferredValue } from "react"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { ContextualScannerButton, type ScannerAdapter, type ScannerLine } from "@/components/barcode/contextual-scanner"
import { useFeatureAccess, hasFeatureAccess } from "@/lib/plan-access"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { resolveCatalogBarcode } from "@/lib/storage/barcode-catalog"
import { catalogIdentity, countLookup, verifyCountBinding, verifyCountLine } from "@/lib/inventory-barcode-count"
import { fetchMenusForReport } from "@/lib/menus"
import { fetchRecipesForReport } from "@/lib/storage/recipes"
import { fetchIngredientsForReport } from "@/lib/storage/ingredients"
import { fetchStationsForReport } from "@/lib/storage/stations"
import { inventoryMenuScope } from "@/lib/inventory-menu-scope"
import { recordScannerMetric } from "@/lib/scanner-metrics"
import type { BarcodeIdentity } from "@/lib/barcode/identity"
import type { Ingredient, Presentation } from "@/types/ingredient"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select"
import { Calendar } from "@/components/ui/calendar"
import { CalendarIcon, ChevronRight, ChevronLeft, CircleHelp, Search, AlertCircle, ScanText, Loader2, CheckCircle2, X } from "lucide-react"
import { matchCountLines, sheetRowsToLines, scopeCountIngredients, reviewCountMatches, type CountResult } from "@/lib/inventory-import"
import { useOcrUsage } from "@/lib/ocr-usage"
import { WeighCountPopover } from "@/components/inventory/weigh-count-popover"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { es, enUS, da, fr, ptBR, zhCN } from "date-fns/locale"
import { Label } from "@/components/ui/label"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { logActivity, logPriceRuleChanges, importFormat } from "@/lib/services/activity-log"
import { ActivityTracker } from "@/lib/activity-tracker"
import { v4 as uuidv4 } from "uuid"
import { Badge } from "@/components/ui/badge"

import { saveInventoryRows, getInventory, saveInventorySnapshotConfirmed, getInventoryHistory } from "@/lib/storage/inventory"
import { getIngredients, saveIngredientRows } from "@/lib/storage/ingredients"
import { presentations } from "@/types/ingredient"
import { getCategoryLabel, getPresentationLabel, getUnitLabel, getUnitLabelFor } from "@/lib/ingredient-labels"
import type { InventoryItem, InventorySnapshot } from "@/types/inventory"
import { updateIngredientPricesAndRecalculate, requestSubRecipePricePrompt } from "@/lib/recalculate"
import { computeWeightedAverageCost } from "@/lib/utils/weighted-average-cost"
import { landedCost, taxToCostShare } from "@/lib/purchase-tax"
import { useTaxProfile } from "@/lib/storage/tax-profile"
import { InfoHint } from "@/components/info-hint"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { getPackageContent, isBeverageCategory, type BottleWeights } from "@/lib/beverage"
import { lossesByReason } from "@/lib/stock-losses"
import { stockValue } from "@/lib/inventory-value"
import { formatQuantity } from "@/lib/stock-amount"
import { formatDate, toDate } from "@/lib/date-format"
import { useInventoryCountDraft } from "@/hooks/use-inventory-count-draft"
import { sparseCountEntries, editedLegacyEntries, inventoryDraftScope, countPage, type InventoryDraftEntry } from "@/lib/inventory-count-view"
import { useIsMobile } from "@/hooks/use-mobile"
import { DraftRestoredNotice } from "@/components/draft-restored-notice"
import { unitCostsFor } from "@/lib/inventory-valuation"
import type { Station } from "@/lib/stations"

// Borrador del registro de inventario (docs/171): lo que la persona cambia por producto,
// más el tipo, la fecha, las notas y el paso. Vale la pena desde que empezó a contar (paso 2).
type InventoryDraft = {
  version?: 2
  step: number
  inventoryType: "inicial" | "final" | "nueva compra"
  period: "diario" | "semanal" | "mensual"
  date: string | null
  division: string
  notes: string
  inventoryMode: "metric" | "presentation"
  presentationDrafts: Record<string, string>
  entries: Record<string, InventoryDraftEntry>
}
function isInventoryDraftMeaningful(d: InventoryDraft): boolean {
  return d.step >= 2 || d.notes.trim() !== "" || Object.keys(d.presentationDrafts || {}).length > 0
}

import { decodeCountSheetQr, manifestCountProposals, manifestRowMatches, countSheetId, type CountManifestRow } from "@/lib/inventory-count-manifest"
import { hasActiveMembership } from "@/lib/plan-access"
import { loadCountSheetManifest, deleteCountSheetManifest } from "@/lib/storage/count-sheet-manifest"
import type { InventoryMenuOption } from "@/lib/inventory-menu-scope"

interface RegisterInventoryModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  ingredients: Ingredient[]
  businessId?: string | null
  /** Estaciones del negocio (docs/424): se puede contar solo una. */
  stations?: Station[]
  /** Abre el conteo ya en esta estación («Contar estación»). */
  initialStationId?: string | null
  initialMenuId?: string
  menuOptions?: InventoryMenuOption[]
}

interface IngredientWithQuantity extends Ingredient {
  quantity: number
  /**
   * Contado en este registro (docs/423). Solo lo contado se guarda: un campo vacío no cambia el
   * stock y un 0 escrito registra que se agotó. Antes se guardaba todo lo que fuera > 0 (el 0
   * nunca llegaba) y la lista empezaba llena con el stock anterior, así que lo no tocado se
   * guardaba como contado de nuevo.
   */
  counted?: boolean
  countTouched?: boolean
  calculatedQuantity?: number
  // Copia plana de ing.pricing.purchasePrice — este modal la mantiene aparte porque la
  // calcula y la muestra/edita directamente (ver el useEffect que inicializa este estado),
  // sin pasar siempre por el objeto pricing anidado.
  price: number
  /** Impuesto de esta compra en %, sobre el precio escrito (docs/439). Vacío = el precio es el costo. */
  taxPercent?: number
  // Nunca se asigna en este archivo — se lee de forma defensiva (item.previousPrice ||
  // item.price) al armar el snapshot de inventario, así que en la práctica siempre
  // termina usando item.price. Se deja opcional para no alterar ese comportamiento.
  previousPrice?: number
}

// Algunos ingredientes guardados antes de que el precio/contenido neto vivieran bajo
// `pricing` pudieron quedar con esos campos"planos"en la fila real — por eso el código
// de abajo revisa ambas formas. Este tipo solo documenta esa forma heredada para el
// type-checker; `Ingredient` (types/ingredient.ts) ya no la declara.
type LegacyIngredient = Ingredient & { purchasePrice?: number; netContent?: number | string }

const classifications = ["Bebidas", "Comida", "Limpieza"]

// BUG CORREGIDO: este modal maneja el tipo de conteo en español ("inicial"/"final"/
//"nueva compra"— mismos valores usados en su propio <Select>, en la comparación de
// costo promedio ponderado más abajo, y en el label mostrado al usuario), pero
// InventorySnapshot.type está en inglés ("initial"/"final"/"purchase") — es lo que leen
// tanto app/inventario/history-view.tsx (para elegir el badge"Inicial"/"Final") como
// lib/pdf/inventory-pdf-generator.ts (para el título del PDF). Sin este mapeo, todo
// snapshot guardado por este modal tenía type="inicial"/"final"/"nueva compra", que
// nunca coincidía con esas comparaciones — el badge de historial siempre caía en su rama
//"Final"y el PDF siempre mostraba"Compra", sin importar el tipo real elegido.
const inventoryTypeToSnapshotType: Record<"inicial" | "final" | "nueva compra", InventorySnapshot["type"]> = {
  inicial: "initial",
  final: "final",
  "nueva compra": "purchase",
}

export function RegisterInventoryModal({ open, onOpenChange, ingredients, businessId, stations = [], initialStationId = null, initialMenuId = "", menuOptions = [] }: RegisterInventoryModalProps) {
  const { t, language } = useLanguage()
  const isMobile = useIsMobile()
  const [pendingOnly, setPendingOnly] = useState(false)
  const classificationLabels: Record<string, string> = {
    "Inventario Global": t("inventario_register_division_global"),
    Bebidas: t("inventario_division_beverages"),
    Comida: t("inventario_division_food"),
    Limpieza: t("inventario_division_cleaning"),
  }
  const [step, setStep] = useState(1)
  const [isSavingCount, setIsSavingCount] = useState(false)
  const [countSaveUncertain, setCountSaveUncertain] = useState(false)
  const savingCountRef = useRef(false)
  const [inventoryType, setInventoryType] = useState<"inicial" | "final" | "nueva compra">("inicial")
  const [period, setPeriod] = useState<"diario" | "semanal" | "mensual">("diario")
  const [date, setDate] = useState<Date | undefined>(new Date())
  const [division, setDivision] = useState("Inventario Global")
  // Conteo por estación (docs/424): «station:<id>» en el mismo selector de qué se cuenta. Solo
  // muestra los productos de esa estación; como solo se guarda lo contado (docs/423), el resto
  // del inventario no cambia.
  const STATION_DIVISION = "station:"
  const countedStation = division.startsWith(STATION_DIVISION) ? stations.find((s) => s.id === division.slice(STATION_DIVISION.length)) : undefined
  const countedMenu = division.startsWith("menu:") ? menuOptions.find(m => m.id === division.slice(5)) : undefined
  const divisionLabel = (d: string) =>
    d.startsWith("menu:") ? countedMenu?.name ?? t("inventory_menu_incomplete") :
    d.startsWith(STATION_DIVISION) ? (stations.find((s) => `${STATION_DIVISION}${s.id}` === d)?.name ?? d) : classificationLabels[d] || d
  useEffect(() => {
    if (!open) return
    // «Contar estación» abre en esa estación; «Contar existencias» vuelve a todo el inventario.
    setDivision((d) => (initialStationId ? `${STATION_DIVISION}${initialStationId}` : initialMenuId ? `menu:${initialMenuId}` : d.startsWith(STATION_DIVISION) || d.startsWith("menu:") ? "Inventario Global" : d))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialStationId, initialMenuId])
  const [notes, setNotes] = useState("")
  const [windowHeight, setWindowHeight] = useState(0)
  const [searchTerm, setSearchTerm] = useState("")
  const contentRef = useRef<HTMLDivElement>(null)
  const [contentHeight, setContentHeight] = useState(0)
  const { toast } = useToast()
  const { user } = useAuth()
  const canBarcodeCount=useFeatureAccess("inventory")===true
  const [ingredientsWithQuantity, setIngredientsWithQuantity] = useState<IngredientWithQuantity[]>([])
  const [editedIds, setEditedIds] = useState<ReadonlySet<string>>(() => new Set())
  const markEdited = (ids: Iterable<string>) => {
    const keys = [...ids]
    setEditedIds(prev => {
      const next = new Set(prev)
      for (const id of keys) next.add(id)
      return next.size === prev.size ? prev : next
    })
  }
  const catalogueScope = JSON.stringify([user?.id, businessId || "main"])
  const rowScopeRef = useRef(catalogueScope)
  const [countPageNumber, setCountPageNumber] = useState(0)
  const [summaryPageNumber, setSummaryPageNumber] = useState(0)
  const [availablePresentations, setAvailablePresentations] = useState<string[]>([...(presentations || [])])

  // Primero, agregar el estado para el modo de inventario
  // Añadir después de la declaración de otros estados, cerca de la línea 70

  const [inventoryMode, setInventoryMode] = useState<"metric" | "presentation">("presentation") // por presentación por defecto (pedido del dueño, docs/421)
  // Texto que se está tecleando en el conteo por envases ("2." mientras se escribe "2.3").
  const [presentationDrafts, setPresentationDrafts] = useState<Record<string, string>>({})

  // Declare missing variables
  const [orderName, setOrderName] = useState("Inventario")
  const [orderNumber, setOrderNumber] = useState(1)
  const [selectedRecipes, setSelectedRecipes] = useState([])
  // Conteo leído de una foto, PDF o Excel (docs/152)
  const countFileRef = useRef<HTMLInputElement>(null)
  const countCameraRef = useRef<HTMLInputElement>(null)
  const [countProgress, setCountProgress] = useState<number | null>(null)
  const [sheetCode, setSheetCode] = useState("")
  const [boundSheet, setBoundSheet] = useState<{id:string; rows:CountManifestRow[]} | null>(null)
  const [sheetDeleteConfirm,setSheetDeleteConfirm]=useState(false)
  const [sheetAmounts, setSheetAmounts] = useState<Record<string,string>>({})
  const [countResult, setCountResult] = useState<CountResult | null>(null)
  const [countApplied, setCountApplied] = useState(false)
  const [ocrMatchPage, setOcrMatchPage] = useState(0)
  const [ocrIssuePage, setOcrIssuePage] = useState(0)
  const [countSource, setCountSource] = useState<{ name: string; format: ReturnType<typeof importFormat> } | null>(null)
  // Reading is asynchronous: discard stale results after switching business,
  // station, step or dialog. A deleted station must never fall back to global.
  const countScopeKey = useMemo(() => JSON.stringify([open, step, user?.id, businessId || "main", division, countedStation?.productIds, countedMenu?.complete ? [...countedMenu.ids].sort() : null]), [open, step, user?.id, businessId, division, countedStation?.productIds, countedMenu])
  const scopeRef = useRef(countScopeKey)
  scopeRef.current = countScopeKey
  const catalogRef = useRef(ingredients)
  catalogRef.current = ingredients
  const readSequence = useRef(0)
  const readController = useRef<AbortController | null>(null)
  useEffect(() => {
    readSequence.current++
    readController.current?.abort()
    readController.current = null
    setCountProgress(null)
    setCountResult(null)
    setCountApplied(false)
    setCountSource(null)
    setOcrMatchPage(0)
    setOcrIssuePage(0)
    return () => readController.current?.abort()
  }, [countScopeKey, ingredients])
  // El conteo con foto/PDF/Excel viene con Inventario; solo se registra el uso del OCR (docs/153)
  const logOcrRead = useOcrUsage()
  const [purchaseOrderData, setPurchaseOrderData] = useState([])

  // Necesitamos modificar la inicialización de ingredientsWithQuantity para incluir la información de presentación y contenido neto
  // Buscar el useEffect que inicializa ingredientsWithQuantity (alrededor de la línea 80) y reemplazar:

  // Initialize ingredients with quantity
  useEffect(() => {
    if (ingredients.length > 0) {
      const allIngredients = getIngredients(businessId)

      const currentInventory = getInventory(businessId)

      // Guardar el estado actual de ingredientsWithQuantity para preservar valores importantes
      const currentIngredients = rowScopeRef.current === catalogueScope ? ingredientsWithQuantity : []
      rowScopeRef.current = catalogueScope
      const previousById = new Map(currentIngredients.map(i => [i.id, i]))
      const catalogueById = new Map(allIngredients.map(i => [i.id, i]))
      const stockById = new Map(currentInventory.map(i => [i.id, i]))
      // Legacy inventory rows may have a separate id; retain the first matching name.
      const stockByName = new Map<string, typeof currentInventory[number]>()
      for (const item of currentInventory) if (!stockByName.has(item.name)) stockByName.set(item.name, item)

      const newIngredientsWithQuantity = ingredients.map((ingredient): IngredientWithQuantity => {
        const ing = ingredient as LegacyIngredient
        // Buscar el ingrediente en el estado actual para preservar valores importantes
        const currentIngredient = previousById.get(ing.id)

        // Buscar el ingrediente en la base de datos para obtener la información más actualizada
        const matchingIngredient = catalogueById.get(ing.id) as
          LegacyIngredient | undefined

        // Buscar el ingrediente en el inventario actual para obtener el stock existente
        const inventoryItem = stockById.get(ing.id) ?? stockByName.get(ing.name)

        // Determinar el contenido neto correcto SIEMPRE desde la base de datos
        let netContent = 0
        if (matchingIngredient && matchingIngredient.pricing && matchingIngredient.pricing.netContent) {
          netContent = matchingIngredient.pricing.netContent
        } else if (ing.pricing && ing.pricing.netContent) {
          netContent = ing.pricing.netContent
        }

        // Determinar el precio correcto SIEMPRE desde la base de datos
        let purchasePrice = 0
        if (matchingIngredient && matchingIngredient.pricing && matchingIngredient.pricing.purchasePrice) {
          purchasePrice = matchingIngredient.pricing.purchasePrice
        } else if (matchingIngredient && typeof matchingIngredient.purchasePrice === "number") {
          purchasePrice = matchingIngredient.purchasePrice
        } else if (ing.pricing && ing.pricing.purchasePrice) {
          purchasePrice = ing.pricing.purchasePrice
        }

        // Determinar la presentación correcta
        // Prioridad: 1) Valor actual, 2) BD ingrediente, 3) Ingrediente original
        const presentation =
          currentIngredient?.presentation || matchingIngredient?.presentation || ing.presentation || undefined

        // Determinar el stock actual
        // Prioridad: 1) Valor actual, 2) Inventario, 3) Valor por defecto
        const currentStock = currentIngredient ? currentIngredient.quantity : inventoryItem?.currentStock || 0

        // Obtener el proveedor
        // Prioridad: 1) Valor actual, 2) BD ingrediente, 3) Inventario, 4) Ingrediente original
        const supplier =
          currentIngredient?.supplier ||
          matchingIngredient?.supplier ||
          inventoryItem?.supplier ||
          ing.supplier ||
          "No especificado"

        return {
          ...ing,
          quantity: currentStock, // Stock anterior: se muestra como referencia, no cuenta como contado
          counted: currentIngredient?.counted ?? false,
          countTouched: currentIngredient?.countTouched ?? false,
          calculatedQuantity: currentStock, // Nuevo campo para almacenar la cantidad calculada
          presentation: presentation,
          price: currentIngredient && editedIds.has(ing.id) ? currentIngredient.price : purchasePrice,
          taxPercent: currentIngredient?.taxPercent,
          supplier: supplier, // Añadir el proveedor
          // Contenido físico del envase (sin la merma) y pesos de botella para contar por
          // peso — siempre desde Ingredientes (docs/136).
          originalNetContent: matchingIngredient?.originalNetContent ?? ing.originalNetContent,
          bottleWeights: currentIngredient?.bottleWeights ?? matchingIngredient?.bottleWeights ?? ing.bottleWeights,
          pricing: {
            ...(ing.pricing || {}),
            netContent: netContent,
            purchasePrice: purchasePrice,
          },
        }
      })

      setIngredientsWithQuantity(newIngredientsWithQuantity)

      // También actualizar las presentaciones disponibles desde la base de datos
      const dbPresentations = [
        ...new Set(allIngredients.map((ing) => ing.presentation).filter((p): p is NonNullable<typeof p> => Boolean(p))),
      ]

      if (dbPresentations.length > 0) {
        // Combinar con las presentations predefinidas, eliminando duplicados
        setAvailablePresentations([...new Set([...presentations, ...dbPresentations])])
      }
    } else {
      setIngredientsWithQuantity([])
    }
  }, [ingredients, catalogueScope]) // on catalogue refresh and account/business switch

  // Update window height on resize and initial load
  useEffect(() => {
    const updateDimensions = () => {
      setWindowHeight(window.innerHeight)
      if (contentRef.current) {
        setContentHeight(contentRef.current.clientHeight)
      }
    }

    // Set initial dimensions
    updateDimensions()

    // Add event listener
    window.addEventListener("resize", updateDimensions)

    // Clean up
    return () => window.removeEventListener("resize", updateDimensions)
  }, [])

  // Update content height when step changes
  useEffect(() => {
    if (contentRef.current) {
      setContentHeight(contentRef.current.clientHeight)
    }
  }, [step])

  // Calculate max content height based on window height
  const maxContentHeight = windowHeight ? Math.max(300, Math.min(windowHeight * 0.6, 500)) : 400

  // Calculate table height (leave space for search box and navigation)
  const tableMaxHeight = Math.max(200, maxContentHeight - 160)

  // Borrador automático (docs/171): si se cierra o se sale a mitad del conteo, al volver a
  // abrir «Registrar inventario» (hasta 3 días después) se recupera.
  // Construct a sparse snapshot only when the debounce/close actually saves.
  // Catalogue and row objects are not serialized on each input event.
  const getInventoryDraft = useCallback((): InventoryDraft => ({
    version: 2,
    step, inventoryType, period, date: date ? date.toISOString() : null,
    division, notes, inventoryMode, presentationDrafts,
    entries: sparseCountEntries(ingredientsWithQuantity, editedIds),
  }), [ingredientsWithQuantity, editedIds, step, inventoryType, period, date, division, notes, inventoryMode, presentationDrafts])
  const meaningfulDraft = step >= 2 || notes.trim() !== "" || editedIds.size > 0
  useEffect(() => {
    if (!open) return
    setStep(1)
    setCountSaveUncertain(false)
    setInventoryType("inicial")
    setSearchTerm("")
    setPendingOnly(false)
    setNotes("")
    setPresentationDrafts({})
    setEditedIds(new Set())
    pendingDraftEntriesRef.current = null
    setCountPageNumber(0)
    setSummaryPageNumber(0)
    const stock = getInventory(businessId)
    const stockById = new Map(stock.map(i => [i.id, i]))
    const stockByName = new Map<string, typeof stock[number]>()
    for (const item of stock) if (!stockByName.has(item.name)) stockByName.set(item.name, item)
    const catalog = new Map(getIngredients(businessId).map(i => [i.id, i]))
    setIngredientsWithQuantity(prev => prev.map(ing => {
      const current = (stockById.get(ing.id) ?? stockByName.get(ing.name))?.currentStock ?? 0
      return { ...ing, quantity: current, calculatedQuantity: current, counted: false, countTouched: false,
        price: catalog.get(ing.id)?.pricing?.purchasePrice ?? ing.pricing?.purchasePrice ?? 0, taxPercent: undefined }
    }))
  }, [open, catalogueScope, initialStationId, initialMenuId])
  const pendingDraftEntriesRef = useRef<InventoryDraft | null>(null)
  const draftScope = inventoryDraftScope(businessId, initialStationId || (initialMenuId ? `menu:${initialMenuId}` : null))
  const inventoryDraft = useInventoryCountDraft<InventoryDraft>({
    userId: user?.id,
    scope: draftScope,
    active: open,
    meaningful: meaningfulDraft,
    getSnapshot: getInventoryDraft,
    isMeaningful: isInventoryDraftMeaningful,
    onRestore: d => {
      setStep(d.step || 1)
      setInventoryType(d.inventoryType)
      setPeriod(d.period)
      setDate(toDate(d.date) ?? new Date())
      setDivision(d.division)
      setNotes(d.notes || "")
      setInventoryMode(d.inventoryMode || "metric")
      setPresentationDrafts(d.presentationDrafts || {})
      pendingDraftEntriesRef.current = d
    },
  })
  useEffect(() => {
    const draft = pendingDraftEntriesRef.current
    if (!draft || !ingredientsWithQuantity.length || !open || ingredients.length !== ingredientsWithQuantity.length || ingredients.some((i,index) => i.id !== ingredientsWithQuantity[index]?.id)) return
    pendingDraftEntriesRef.current = null
    const entries = draft.version === 2 ? draft.entries || {} :
      editedLegacyEntries(draft.entries || {}, ingredientsWithQuantity, draft.presentationDrafts || {}, draft.inventoryType === "nueva compra")
    setEditedIds(new Set(Object.keys(entries)))
    setIngredientsWithQuantity(prev => prev.map(ing => {
      const e = entries[ing.id]
      return e ? { ...ing, ...e, bottleWeights: (e.bottleWeights as typeof ing.bottleWeights) ?? ing.bottleWeights } as typeof ing : ing
    }))
  }, [open, catalogueScope, draftScope, ingredientsWithQuantity, ingredients])

  const handleDialogOpenChange = (next: boolean) => {
    if (savingCountRef.current) return
    if (!next && meaningfulDraft && !inventoryDraft.saveNow()) return
    onOpenChange(next)
  }

  const handleNext = () => {
    setStep(step + 1)
  }

  const handlePrevious = () => {
    setStep(step - 1)
  }

  // Update the handleSave function to properly save inventory data to both history and current inventory
  // and ensure data synchronization across the application

  // Replace the existing handleSave function with this improved version
  const taxShare = taxToCostShare(useTaxProfile(businessId)) ?? 1
  const purchaseCostOf = (ing: IngredientWithQuantity) =>
    inventoryType === "nueva compra" && ing.taxPercent ? landedCost(ing.price, (ing.price * ing.taxPercent) / 100, taxShare) : ing.price
  const handleSave = async () => {
    if (savingCountRef.current || countSaveUncertain) return
    // Create inventory snapshot with only ingredients that have quantities > 0
    // En una compra con impuesto, el precio que se guarda es lo que cuesta (docs/439).
    const ingredientsWithValues = scopedIngredients.filter((ing) => ing.counted).map((ing) => ({ ...ing, price: purchaseCostOf(ing) }))

    if (ingredientsWithValues.length === 0) {
      toast({
        title: t("inventario_toast_error_title"),
        description: t("inventario_toast_no_ingredients_desc"),
        variant: "destructive",
      })
      return
    }

    savingCountRef.current = true
    setIsSavingCount(true)
    try {
    // Recepciones de órdenes de compra desde el último conteo, por producto (docs/134).
    const receivedById = new Map(
      getInventory(businessId).map((inv) => [inv.id, (inv.stockReceipts ?? []).reduce((sum, r) => sum + r.quantity, 0)]),
    )
    // Pérdidas registradas desde el último conteo, por motivo (docs/283).
    const lostById = new Map(getInventory(businessId).map((inv) => [inv.id, lossesByReason(inv.stockLosses)]))

    // Create a new inventory snapshot for history
    // Ingredientes por id para el costo por unidad de cada método de valoración (docs/313).
    const ingredientsForValuation = new Map(getIngredients(businessId).map((ing) => [ing.id, ing]))
    const newInventorySnapshot: InventorySnapshot = {
      id: uuidv4(),
      date: date ? date.toISOString() : new Date().toISOString(),
      type: inventoryTypeToSnapshotType[inventoryType],
      periodicity: period,
      // Con estación, el registro dice su nombre y guarda su id (docs/424).
      division: countedStation ? countedStation.name : countedMenu ? countedMenu.name : division,
      ...(countedStation ? { stationId: countedStation.id } : {}),
      notes: notes,
      inventoryMode: inventoryMode, // Guardar el modo de inventario
      modifiedItems: ingredientsWithValues.length,
      // Precio del envase ÷ su contenido (lib/inventory-value.ts, docs/136) — antes
      // stock × precio del envase, que multiplicaba el valor por el contenido.
      totalValue: ingredientsWithValues.reduce(
        (sum, item) => sum + stockValue(item.calculatedQuantity || item.quantity, item.price, getPackageContent(item)),
        0,
      ),
      items: ingredientsWithValues.map((item) => ({
        id: item.id,
        name: item.name,
        category: item.category,
        quantity: inventoryMode === "presentation" ? item.calculatedQuantity || item.quantity : item.quantity,
        displayQuantity: item.quantity, // Guardar la cantidad mostrada al usuario
        unit: item.unit,
        price: item.price || 0,
        totalPrice: stockValue(item.calculatedQuantity || item.quantity, item.price, getPackageContent(item)),
        presentation: item.presentation, // Guardar la presentación
        netContent: getPackageContent(item), // Contenido físico del envase (sin merma)
        priceAtDate: item.price || 0,
        previousPrice: item.previousPrice || item.price || 0,
        supplier: item.supplier || "No especificado", // Guardar el proveedor
        receivedSincePrevious: receivedById.get(item.id) || 0,
        ...(Object.keys(lostById.get(item.id) ?? {}).length ? { lostSincePrevious: lostById.get(item.id) } : {}),
        // Costo por unidad en los tres métodos de valoración ese día (docs/313).
        unitCosts: unitCostsFor({ price: item.price || 0 }, ingredientsForValuation.get(item.id), getPackageContent(item)),
      })),
      createdAt: new Date().toISOString(),
      createdBy: user?.email || undefined,
    }


    // Update current inventory with new quantities
    // Get current inventory from the database
    const currentInventory = getInventory(businessId)

    // En la función handleSave, asegurarse de que se actualicen todos los campos necesarios
    // BUG CORREGIDO (docs/137): solo se emparejaba por id. Un producto creado a mano con
    // "Agregar producto" tiene su propio id (no el del ingrediente), así que un conteo nunca
    // actualizaba su stock — la lectura de arriba sí emparejaba también por nombre.
    const sameName = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()
    const catalog = getIngredients(businessId)
    const inventoryIds = new Set(currentInventory.map(i => i.id))
    const updatedInventory = currentInventory.map((item): InventoryItem => {
      const matchingItem =
        ingredientsWithValues.find((ing) => ing.id === item.id) ||
        (!catalog.some(ing => ing.id === item.id) &&
         currentInventory.filter(inv => sameName(inv.name, item.name)).length === 1 &&
         catalog.filter(ing => sameName(ing.name, item.name)).length === 1
          ? ingredientsWithValues.find(ing => !inventoryIds.has(ing.id) && sameName(ing.name, item.name))
          : undefined)
      if (matchingItem) {
        return {
          ...item,
          currentStock:
            inventoryMode === "presentation"
              ? matchingItem.calculatedQuantity || matchingItem.quantity
              : matchingItem.quantity, // Asegurar que se guarde la cantidad correcta
          lastUpdated: new Date().toISOString(),
          // Punto de partida del stock teórico (docs/134): este registro es un conteo real.
          stockCountedAt: newInventorySnapshot.date,
          stockReceipts: [],
          stockLosses: [],
          price: matchingItem.price, // Update purchase price
          presentation: matchingItem.presentation, // Asegurar que se actualice la presentación
          status:
            (matchingItem.calculatedQuantity || matchingItem.quantity) <= item.minStock
              ? "critical"
              : (matchingItem.calculatedQuantity || matchingItem.quantity) <= item.minStock * 2
                ? "low"
                : "normal",
        }
      }
      return item
    })


    // Also update ingredients with the new data from the database
    const allIngredients = getIngredients(businessId)

    // Costo promedio ponderado: solo tiene sentido en"nueva compra"(las otras
    // modalidades son conteos de inventario, no compras). La cantidad comprada se infiere
    // como el incremento sobre el stock previo. Se usa ing.currentStock (el registro de
    // ingredientes, ya confiable) en vez de currentInventory[].currentStock: esa colección
    // paralela nunca se popula de forma consistente (queda en null) y habría inflado la
    // cantidad comprada en cada compra sucesiva.
    const updatedIngredients = allIngredients.map((ing) => {
      const matchingItem: any = ingredientsWithValues.find((item) => item.id === ing.id)
      if (matchingItem) {
        const newPurchasePrice = matchingItem.price || ing.pricing?.purchasePrice || 0
        let weightedAverageCost = ing.pricing?.weightedAverageCost
        let weightedAverageQuantity = ing.pricing?.weightedAverageQuantity || 0

        let lastPurchase: { lastPurchasePrice: number; lastPurchaseAt: string; previousPurchasePrice?: number } | null = null
        if (inventoryType === "nueva compra" && matchingItem.price > 0) {
          // Último precio de compra por unidad (docs/313): solo cuando de verdad se compra.
          lastPurchase = {
            lastPurchasePrice: matchingItem.price / (matchingItem.pricing?.netContent || ing.pricing?.netContent || 1),
            lastPurchaseAt: new Date().toISOString(),
            // Para poder deshacerlo si se devuelve este lote (docs/380).
            previousPurchasePrice: ing.pricing?.lastPurchasePrice,
          }
          const newStock =
            inventoryMode === "presentation"
              ? matchingItem.calculatedQuantity || matchingItem.quantity
              : matchingItem.quantity
          const result = computeWeightedAverageCost({
            previousStock: (ing as any).currentStock || 0,
            newStock,
            purchasePrice: matchingItem.price,
            netContent: matchingItem.pricing?.netContent || ing.pricing?.netContent || 1,
            previousWeightedAverageCost: weightedAverageCost,
            previousWeightedAverageQuantity: weightedAverageQuantity,
          })
          weightedAverageCost = result.weightedAverageCost
          weightedAverageQuantity = result.weightedAverageQuantity
        }

        return {
          ...ing,
          ...(matchingItem.bottleWeights ? { bottleWeights: matchingItem.bottleWeights } : {}),
          currentStock:
            inventoryMode === "presentation"
              ? matchingItem.calculatedQuantity || matchingItem.quantity
              : matchingItem.quantity, // Asegurar que se guarde la cantidad correcta
          pricing: {
            ...(ing.pricing || {}),
            purchasePrice: newPurchasePrice,
            weightedAverageCost,
            weightedAverageQuantity,
            ...(lastPurchase ?? {}),
          },
          lastUpdated: new Date().toISOString(),
        }
      }
      return ing
    })

    const originals = new Map(allIngredients.map(i => [i.id, i]))
    const touched = updatedIngredients.filter(i => originals.get(i.id) !== i)
    const priceChanges = touched.filter(i => i.pricing?.purchasePrice !== originals.get(i.id)?.pricing?.purchasePrice)
    const changedIds = new Set(priceChanges.map(i => i.id))

    // One cascade for all changed prices. Include the complete touched ingredient's new
    // stock/weighted-cost values in the confirmed batch, not a second stale overwrite.
    if (priceChanges.length) {
      const result = await updateIngredientPricesAndRecalculate(businessId || "main", priceChanges.map(i => ({
        id: i.id,
        price: i.pricing.purchasePrice,
        replacement: { ...i, pricing: { ...i.pricing, pricePerUnit: i.pricing.purchasePrice / (i.pricing.netContent || 1) } },
      })), user?.id)
      logPriceRuleChanges(result.priceChanges, user, businessId || null)
      requestSubRecipePricePrompt(businessId || "main", [result])
    }
    await saveIngredientRows(touched.filter(i => !changedIds.has(i.id)), businessId, user?.id)
    const oldStock = new Map(currentInventory.map(i => [i.id, i]))
    await saveInventoryRows(updatedInventory.filter(i => oldStock.get(i.id) !== i), businessId, user?.id)
    await saveInventorySnapshotConfirmed(newInventorySnapshot, businessId, user?.id)

    // Show success only after all persistence steps confirm.
    toast({
      title: t("inventario_toast_registered_title"),
      description: t("inventario_toast_registered_desc").replace("{count}", String(ingredientsWithValues.length)),
      variant: "default",
    })

    const inventoryTypeLabel =
      inventoryType === "inicial"
        ? t("inventario_register_type_initial")
        : inventoryType === "final"
          ? t("inventario_register_type_final")
          : t("inventario_type_new_purchase")
    ActivityTracker.addActivity(
      t("inventario_activity_registered")
        .replace("{count}", String(ingredientsWithValues.length))
        .replace("{type}", inventoryTypeLabel),
      "inventory",
      businessId ?? undefined,
      { snapshotId: newInventorySnapshot.id, itemCount: ingredientsWithValues.length },
    )

    if (user) {
      logActivity({
        user,
        businessId: businessId && businessId !== "main" ? businessId : null,
        module: "inventario",
        action: "created",
        metadata: { count: ingredientsWithValues.length },
      })
    }

    inventoryDraft.clear()
    onOpenChange(false)

    } catch (error) {
      // These are still separate server transactions, so retrying the whole purchase could
      // double history/valuation. Preserve the draft and require a review before another save.
      console.error("Inventory save not fully confirmed:", error)
      setCountSaveUncertain(true)
      toast({ title: t("inventario_count_save_uncertain"), variant: "destructive", duration: 15000 })
    } finally {
      savingCountRef.current = false
      setIsSavingCount(false)
    }

  }

  // Modificar la función handleQuantityChange para manejar el cálculo automático
  // Buscar la función handleQuantityChange (alrededor de la línea 170) y reemplazar:

  // BUG CORREGIDO (ver docs/33): en modo presentación, esta función guardaba el
  // número crudo tipeado (ej."3"cajas) directo en `ing.quantity` — pero
  // `presentationCount` en el render se calcula como `Math.round(ing.quantity /
  // netContent)`, asumiendo que `quantity` ya está en unidad base (así arranca:
  // `quantity: currentStock` al inicializar, ver arriba). Resultado: al escribir"3",
  // en el siguiente render se recalculaba `Math.round(3 / netContent)` — con
  // netContent=5 eso es"1", el campo"saltaba"a un número distinto al que se
  // escribió, mientras el texto de ayuda de al lado sí mostraba el valor correcto.
  // Ahora `quantity` se mantiene siempre en unidad base (mismo significado en los
  // dos modos), multiplicando por netContent aquí en vez de en el render.
  /**
   * Lee una hoja de conteo (foto, PDF, Excel o texto), empareja cada línea con un
   * ingrediente y llena su cantidad (en la unidad del ingrediente). Lo no reconocido se
   * lista para cargarlo a mano (docs/152).
   */
  const cancelCountRead = () => {
    readSequence.current++
    readController.current?.abort()
    readController.current = null
    setCountProgress(null)
    setCountResult(null)
    setCountSource(null)
    toast({ title: t("inventario_count_read_cancelled") })
  }
  const bindSheet = async () => {
    const id = countSheetId(sheetCode)
    if (!user || !id || inventoryType === "nueva compra" || editedIds.size || countProgress !== null) return
    const scope = countScopeKey
    const request = ++readSequence.current
    const active = () => scopeRef.current === scope && request === readSequence.current
    setCountProgress(0)
    try {
      const rows = await loadCountSheetManifest(user.id,businessId,id)
      if (!active()) return
      markGuidanceFact(user.id,businessId,"count-sheet-bound")
      setBoundSheet({id,rows})
      setSheetAmounts({})
      setCountResult(null)
    } catch { if (active()) toast({title:t("inventory_manifest_error"),variant:"destructive"}) }
    finally { if (active()) setCountProgress(null) }
  }
  const removePaperSheet = async () => {
    if (!boundSheet || !user || hasActiveMembership() || editedIds.size || !sheetDeleteConfirm) return
    const scope = countScopeKey
    try {
      await deleteCountSheetManifest(user.id,businessId,boundSheet.id)
      if(scopeRef.current===scope){setBoundSheet(null);setSheetAmounts({});setSheetDeleteConfirm(false);setSheetCode("");setCountResult(null)}
    } catch { if(scopeRef.current===scope) toast({title:t("inventory_manifest_error"),variant:"destructive"}) }
  }
  const handleCountFile = async (file: File) => {
    readController.current?.abort()
    const controller = new AbortController()
    readController.current = controller
    const signal = controller.signal
    const scope = countScopeKey
    const readId = ++readSequence.current
    const active = () => !signal.aborted && scopeRef.current === scope && catalogRef.current === ingredients && readSequence.current === readId
    const progress = (p: number) => {
      if (active() && Number.isFinite(p)) setCountProgress(previous => Math.max(previous ?? 0, Math.min(0.99, Math.max(0, p))))
    }
    setCountProgress(0)
    setCountResult(null)
    setCountApplied(false)
    setOcrMatchPage(0)
    setOcrIssuePage(0)
    setCountSource({ name: file.name, format: importFormat(file) })
    try {
      const OCR_LANG: Record<string, string> = { es: "spa", en: "eng", pt: "por", fr: "fra", da: "dan", zh: "chi_sim" }
      const lang = OCR_LANG[language] || "spa"
      const latin = lang === "chi_sim" ? "eng" : lang
      const kind = documentKind(file)
      let text = ""
      let sheet = boundSheet
      if (kind === "image" && user) {
        const decoded = await decodeCountSheetQr(file).catch(() => null)
        if (!active()) return
        if (decoded && inventoryType === "nueva compra") throw new Error("manifest-physical-count-only")
        if (decoded && decoded !== sheet?.id) {
          if (editedIds.size) throw new Error("manifest-draft-not-empty")
          const rows = await loadCountSheetManifest(user.id,businessId,decoded)
          if (!active()) return
          markGuidanceFact(user.id,businessId,"count-sheet-bound")
          sheet = {id:decoded,rows}
          setBoundSheet(sheet)
          setSheetCode(decoded)
          setSheetAmounts({})
        }
      }
      if (kind === "spreadsheet" && !/\.(csv|tsv)$/i.test(file.name)) {
        const { parseWorkbookSheets } = await import("@/lib/excel-utils")
        const { pickIngredientSheet } = await import("@/lib/ingredient-import")
        if (!active()) return
        const sheets = await abortOcrWait(parseWorkbookSheets(file), signal)
        text = sheetRowsToLines(sheets[pickIngredientSheet(sheets)]?.rows ?? [])
      } else if (kind === "pdf") {
        const { openRecipePdf, ocrPdfPage } = await import("@/lib/recipe-import/pdf")
        if (!active()) return
        const info = await openRecipePdf(file, p => progress(p * 0.25), signal)
        if (!active()) return
        // Never present a partially-read PDF as a complete count; split beyond
        // the reader's existing text page limit before trying again.
        if (info.pages.length !== info.totalPages) {
          toast({ title: t("inventario_count_none_title"), description: t("inventario_count_pdf_limit"), variant: "destructive" })
          return
        }
        const scans = info.pages.filter(pg => !pg.text)
        if (scans.length) logOcrRead("inventory")
        let scanIndex = 0
        const pages: string[] = []
        for (const pg of info.pages) {
          if (!active()) return
          if (pg.text) pages.push(pg.text)
          else {
            const index = scanIndex++
            const result = await ocrPdfPage(file, pg.number, lang, latin,
              p => progress(0.25 + 0.73 * (index + p) / scans.length),
              { layout: "receipt", signal })
            pages.push(result.text)
          }
        }
        text = pages.join("\n").trim()
      } else if (kind === "image") {
        logOcrRead("inventory")
        const { recognizeWithLanguageCheck } = await import("@/lib/recipe-import/ocr")
        // Fila por fila, como un ticket: nombre y cantidad quedan en la misma línea
        if (!active()) return
        text = (await recognizeWithLanguageCheck(file, lang, latin, progress, { layout: "receipt", signal })).text
      } else {
        // Word, RTF, HTML, texto… (docs/345)
        const { documentText } = await import("@/lib/file-text")
        if (!active()) return
        text = await abortOcrWait(documentText(file), signal)
      }
      if (!active()) return
      // Match against this business; scope validation also prevents ambiguous
      // cross-station names being guessed or hidden rows being filled.
      if (!sheet && user) {
        // Printed sheet ID may also be read from a PDF or local OCR. Do not
        // interpret printed package content as handwritten quantity.
        const candidate = text.match(/\b[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\b/i)?.[0]
        if (candidate && /R\d{5}/i.test(text)) {
          if (inventoryType === "nueva compra") throw new Error("manifest-physical-count-only")
          if (editedIds.size) throw new Error("manifest-draft-not-empty")
          const rows = await loadCountSheetManifest(user.id,businessId,candidate)
          if (!active()) return
          sheet={id:candidate,rows}; setBoundSheet(sheet); setSheetCode(candidate); setSheetAmounts({})
        }
      }
      if (!sheet && /\bR\d{5}\b/i.test(text)) throw new Error("manifest-code-required")
      const current = scopeCountIngredients(ingredientsWithQuantity.filter(i => currentIngredientIds.has(i.id)), businessId, "Inventario Global", stations)
      const result = sheet ? manifestCountProposals(text,sheet.rows,current) : matchCountLines(text,current,language)
      setCountResult(result)
      if (!result.matched.length) {
        toast({ title: t("inventario_count_none_title"), description: t("inventario_count_none_desc"), variant: "destructive" })
      }
    } catch (error) {
      if (!active()) return
      console.error("[inventario] Conteo desde archivo:", error)
      toast({ title: t("inventario_count_none_title"), description: t("inventario_count_error_desc"), variant: "destructive" })
    } finally {
      if (active()) {
        readController.current = null
        setCountProgress(null)
      }
    }
  }

  const currentIngredientIds = useMemo(() => new Set(ingredients.map(i => i.id)), [ingredients])
  const scopedBase = useMemo(() => scopeCountIngredients(ingredientsWithQuantity.filter(i => currentIngredientIds.has(i.id)), businessId, division, stations, countedMenu), [ingredientsWithQuantity, currentIngredientIds, businessId, division, stations, countedMenu])
  const sheetRowsById = useMemo(() => new Map(boundSheet?.rows.map(r=>[r.id,r]) ?? []),[boundSheet])
  const scopedIngredients = useMemo(() => boundSheet ? scopedBase.filter(i=>{const row=sheetRowsById.get(i.id);return !!row && manifestRowMatches(row,i)}) : scopedBase,[boundSheet,scopedBase,sheetRowsById])
  // The reader stages only the current physical count. The existing final Save
  // remains the sole stock write, including the zero/blank distinction.
  const scannerScopeKey=JSON.stringify([countScopeKey,inventoryType,boundSheet?.id??null])
  const barcodeMounted=useRef(false),barcodeOps=useRef(new Map<string,string>())
  useEffect(()=>{barcodeMounted.current=true;return()=>{barcodeMounted.current=false;barcodeOps.current.clear()}},[])
  const scannerState=useRef({key:scannerScopeKey,allowed:false,userId:user?.id,rows:new Map<string,IngredientWithQuantity>(),drafts:presentationDrafts})
  const scannerAllowed=!!user&&canBarcodeCount&&open&&step===2&&inventoryType!=="nueva compra"&&!boundSheet&&!countSaveUncertain&&!isSavingCount&&countProgress===null&&scopedIngredients.length>0
  scannerState.current={key:scannerScopeKey,allowed:scannerAllowed,userId:user?.id,rows:new Map(scopedIngredients.map(i=>[i.id,i])),drafts:presentationDrafts}
  const scanActive=()=>barcodeMounted.current&&scannerState.current.allowed&&scannerState.current.key===scannerScopeKey&&scannerState.current.userId===user?.id&&hasFeatureAccess("inventory")
  const scanSession=async()=>{
    if(!scanActive()||!user?.id)throw Error("barcode_scope")
    const {data,error}=await getSupabaseBrowserClient().auth.getUser()
    if(error||data.user?.id!==user.id||!scanActive())throw Error("barcode_scope")
  }
  const lookupBarcode=(identity:BarcodeIdentity)=>resolveCatalogBarcode({op:"resolve",context:"inventory",businessId:businessId&&businessId!=="main"?businessId:null,identity:catalogIdentity(identity)})
  const barcodeUnit=(unit:string)=>getUnitLabel(unit,language)
  const verifyRemoteScope=async(ids:ReadonlySet<string>)=>{
    const workspace=businessId||"main"
    if(division.startsWith(STATION_DIVISION)){
      const fresh=await fetchStationsForReport(workspace)
      const station=fresh.stations.find(s=>s.id===division.slice(STATION_DIVISION.length))
      if(!station||![...ids].every(id=>station.productIds.includes(id)))return false
    }else if(division.startsWith("menu:")){
      const [menus,recipes,items]=await Promise.all([fetchMenusForReport(workspace),fetchRecipesForReport(businessId),fetchIngredientsForReport(businessId)])
      const current=inventoryMenuScope(menus.find(m=>m.id===division.slice(5)),items,recipes)
      if(!current.complete||![...ids].every(id=>current.ids.has(id)))return false
    }
    return scanActive()
  }
  const applyBarcodeCount=async(lines:readonly ScannerLine[],operationId:string)=>{
    const failed={status:"error" as const}
    const confirmed={status:"confirmed" as const}
    const operationKey=scannerScopeKey+":"+operationId
    const signature=JSON.stringify(lines)
    if(barcodeOps.current.has(operationKey))return barcodeOps.current.get(operationKey)===signature?confirmed:failed
    if(!lines.length||lines.length>500)return failed
    try{
      await scanSession()
      const ids=new Set(lines.map(l=>l.candidate.id))
      if(ids.size!==lines.length||!await verifyRemoteScope(ids))return failed
      const checked=()=>lines.every(line=>{const row=scannerState.current.rows.get(line.candidate.id);return !!row&&verifyCountLine(line,row,scannerState.current.drafts[row.id])})
      if(!checked())return failed
      // Each accumulated scan keeps every exact alias and physical presentation.
      // Limit simultaneous network requests. No writes or automatic retries.
      const checks=new Map<string,{identity:BarcodeIdentity;candidate:ScannerLine["candidate"]}>()
      for(const line of lines){
        for(const source of line.sourceChecks??[{identity:line.identity,candidate:line.candidate}]){
          if(source.candidate.id!==line.candidate.id)return failed
          checks.set(JSON.stringify([catalogIdentity(source.identity),source.candidate.bindingId,source.candidate.bindingVersion]),source)
        }
      }
      if(checks.size>1000)return failed
      const pending=[...checks.values()]
      for(let i=0;i<pending.length;i+=8){
        if(!scanActive())return failed
        const batch=await Promise.all(pending.slice(i,i+8).map(async source=>({source,result:await lookupBarcode(source.identity)})))
        for(const {source,result} of batch){
          const row=scannerState.current.rows.get(source.candidate.id)
          if(!row||!verifyCountBinding(source.candidate,source.identity,result,row,scannerState.current.drafts[row.id],barcodeUnit))return failed
        }
      }
      if(!await verifyRemoteScope(ids))return failed
      await scanSession()
      if(!checked())return failed
      const byId=new Map(lines.map(l=>[l.candidate.id,l]))
      let applied=false
      // Confirm all current rows again in the existing React state update.
      // A late manual/OCR edit aborts the entire batch rather than overwriting it.
      flushSync(()=>{
        setIngredientsWithQuantity(prev=>{
          if(!scanActive()||![...ids].every(id=>{const row=prev.find(r=>r.id===id);return !!row&&verifyCountLine(byId.get(id)!,row,scannerState.current.drafts[id])}))return prev
          applied=true
          return prev.map(row=>{const line=byId.get(row.id);return line?{...row,quantity:line.baseQuantity,calculatedQuantity:line.baseQuantity,counted:true,countTouched:true}:row})
        })
      })
      if(!applied)return failed
      // Preserve current draft metadata, clear only the scanned amount's input strings.
      flushSync(()=>{
        markEdited(ids)
        setPresentationDrafts(prev=>{const next={...prev};for(const id of ids)delete next[id];return next})
      })
      if(user?.id&&scanActive())markGuidanceFact(user.id,businessId,"barcode-count-used")
      barcodeOps.current.set(operationKey,signature)
      if(barcodeOps.current.size>100)barcodeOps.current.delete(barcodeOps.current.keys().next().value!)
      for(const method of ["camera","photo","manual"] as const){
        const n=lines.filter(l=>(l.method??"manual")===method).length
        if(n)try{recordScannerMetric({context:"inventory",method,outcome:"confirmed",businessId:businessId||null,count:n})}catch{/* diagnostic only */}
      }
      return confirmed
    }catch{return failed}
  }
  const inventoryScanner:ScannerAdapter|undefined=scannerAllowed?{
    kind:"inventory",scopeKey:scannerScopeKey,telemetryBusinessId:businessId??null,label:divisionLabel(division),active:scanActive,
    lookup:async identity=>{
      await scanSession()
      const result=await lookupBarcode(identity)
      await scanSession()
      return countLookup(result,scannerState.current.rows,scannerState.current.drafts,barcodeUnit)
    },
    confirm:applyBarcodeCount,
  }:undefined

  const submitPaperReview = () => {
    if (!boundSheet) return
    const text=Object.entries(sheetAmounts).map(([row,value])=>`${row} | ${value.trim()}`).join("\n")
    setCountResult(manifestCountProposals(text,boundSheet.rows,scopedIngredients))
    setCountApplied(false)
    setOcrMatchPage(0)
    setOcrIssuePage(0)
  }
  const [sheetPage,setSheetPage] = useState(0)
  const paperPage = countPage(boundSheet?.rows ?? [],sheetPage,40)
  useEffect(() => { setBoundSheet(null);setSheetCode("");setSheetAmounts({});setSheetPage(0);setSheetDeleteConfirm(false) }, [open,catalogueScope,division,inventoryType])
  const countReview = countResult && !countApplied
    ? reviewCountMatches(countResult, scopedIngredients, Object.keys(presentationDrafts))
    : countResult
  const applyCountReview = () => {
    if (!countResult || countApplied) return
    const review = reviewCountMatches(countResult, scopedIngredients, Object.keys(presentationDrafts))
    const matched = new Map(review.matched.map(m => [m.ingredientId, m]))
    markEdited(matched.keys())
    // Both metric and presentation modes keep the base amount internally.
    setIngredientsWithQuantity(prev => prev.map(ing => {
      const match = matched.get(ing.id)
      return match && !ing.counted && !ing.countTouched
        ? { ...ing, quantity: match.quantity, calculatedQuantity: match.quantity, counted: true }
        : ing
    }))
    setCountResult(review)
    setCountApplied(true)
    if (user && review.matched.length) {
      logActivity({
        user,
        businessId: businessId && businessId !== "main" ? businessId : null,
        module: "inventario",
        action: "imported",
        entityLabel: countSource?.name,
        metadata: { count: review.matched.length, unmatched: review.issues.length, format: countSource?.format },
      })
    }
  }

  const rowIndexById = useMemo(() => new Map(ingredients.map((ing, i) => [ing.id, i])), [ingredients])
  const updateCountRow = (id: string, update: (row: IngredientWithQuantity) => IngredientWithQuantity) => {
    setIngredientsWithQuantity(prev => {
      const guessed = rowIndexById.get(id)
      const index = guessed !== undefined && prev[guessed]?.id === id ? guessed : prev.findIndex(row => row.id === id)
      if (index < 0) return prev
      const next = prev.slice()
      next[index] = update(prev[index])
      return next
    })
  }
  const handleQuantityChange = (id: string, value: number) => {
    markEdited([id])
    updateCountRow(id, ing => {
      const netContent = getPackageContent(ing)
      const quantity = inventoryMode === "presentation" && ing.presentation && netContent > 0 ? value * netContent : value
      return { ...ing, quantity, calculatedQuantity: quantity, counted: true, countTouched: true }
    })
  }

  /** Borrar el campo deja el producto sin contar (docs/423): no es un 0. */
  const clearQuantity = (id: string) => {
    markEdited([id])
    updateCountRow(id, ing => ({ ...ing, counted: false, countTouched: true }))
  }

  // Conteo por peso (docs/136, Fase 4): llega en envases con decimales. Se traduce a la
  // unidad que espera handleQuantityChange según el modo, y los pesos de calibración de
  // la botella quedan en la fila para guardarse con el ingrediente al registrar.
  const applyWeighCount = (id: string, packages: number, packageContent: number, weights: BottleWeights) => {
    markEdited([id])
    setPresentationDrafts((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    const quantity = packages * packageContent
    updateCountRow(id, ing => ({ ...ing, bottleWeights: weights, quantity, calculatedQuantity: quantity, counted: true, countTouched: true }))
  }

  const handleCountInput = (id: string, value: string) => {
    const raw = value.replace(",", ".")
    if (!/^\d*\.?\d*$/.test(raw)) return
    const numeric = Number.parseFloat(raw)
    if (raw && raw !== "." && !Number.isFinite(numeric)) return
    setPresentationDrafts(prev => ({ ...prev, [id]: raw }))
    if (raw === "" || raw === ".") clearQuantity(id)
    else handleQuantityChange(id, numeric)
  }
  const finishCountInput = (id: string) => {
    setPresentationDrafts(prev => {
      const next = { ...prev }
      delete next[id]
      return next
    })
  }
  // Existing draft only lives on this browser for 3 days. Verify it was really
  // written before closing, rather than promising a server or offline backup.
  const saveDraftAndClose = () => {
    if (inventoryDraft.saveNow()) onOpenChange(false)
  }

  // Precio pagado en ESTA compra — el único lugar del sistema donde se espera que el
  // usuario escriba un precio. Al guardar, handleSave compara este valor contra el precio
  // que el ingrediente ya tenía y, si cambió, dispara la cascada de recálculo automático
  // sobre todas las recetas y subrecetas que lo usan (ver updateIngredientPriceAndRecalculate).
  const handlePriceFieldChange = (id: string, value: number) => {
    markEdited([id])
    updateCountRow(id, ing => ({ ...ing, price: value }))
  }

  const handleTaxFieldChange = (id: string, value: number) => {
    markEdited([id])
    const taxPercent = Math.min(100, Math.max(0, value)) || undefined
    updateCountRow(id, ing => ({ ...ing, taxPercent }))
  }

  // Mejorar la función handlePresentationChange para obtener correctamente el contenido neto de la base de datos
  // y asegurar que se actualice correctamente en la base de datos

  const handlePresentationChange = async (ingredientId: string, presentation: string) => {
    markEdited([ingredientId])
    // Buscar en la base de datos el ingrediente y toda su información relevante
    const allIngredients = getIngredients(businessId)
    if (!allIngredients) return

    const currentInventory = getInventory(businessId)

    const matchingIngredient = allIngredients.find((dbIng: any) => dbIng.id === ingredientId) as
      LegacyIngredient | undefined
    const inventoryItem = currentInventory.find((item: any) => item.id === ingredientId)

    // Obtener el ingrediente actual del estado para preservar valores importantes
    const currentIngredient = ingredientsWithQuantity.find((ing) => ing.id === ingredientId)

    // Obtener datos críticos de la base de datos
    let netContent = 0
    let purchasePrice = 0
    let supplier = ""

    // SIEMPRE obtener los datos desde la base de datos
    if (matchingIngredient) {
      // Obtener contenido neto
      if (matchingIngredient.pricing && typeof matchingIngredient.pricing.netContent === "number") {
        netContent = matchingIngredient.pricing.netContent
      }

      // Obtener precio de compra
      if (matchingIngredient.pricing && typeof matchingIngredient.pricing.purchasePrice === "number") {
        purchasePrice = matchingIngredient.pricing.purchasePrice
      } else if (typeof matchingIngredient.purchasePrice === "number") {
        purchasePrice = matchingIngredient.purchasePrice
      }

      // Obtener proveedor
      if (matchingIngredient.supplier) {
        supplier = matchingIngredient.supplier
      }
    }

    // Si no encontramos el proveedor en el ingrediente, buscarlo en el inventario
    if (!supplier && inventoryItem && inventoryItem.supplier) {
      supplier = inventoryItem.supplier
    }

    // Si todavía no tenemos proveedor, preservar el proveedor actual
    if (!supplier && currentIngredient && currentIngredient.supplier) {
      supplier = currentIngredient.supplier
    }

    // Actualizar el estado local con la información de la base de datos
    setIngredientsWithQuantity((prev) =>
      prev.map((ing): IngredientWithQuantity => {
        if (ing.id === ingredientId) {
          // Recalcular la cantidad según el modo y el contenido neto
          const currentQuantity = ing.quantity || 0
          const calculatedQuantity = currentQuantity

          return {
            ...ing,
            presentation: presentation as Presentation,
            // Preservar valores existentes
            quantity: ing.quantity,
            price: purchasePrice || ing.price,
            supplier: supplier || ing.supplier || "No especificado", // Preservar el proveedor
            pricing: {
              ...(ing.pricing || {}),
              netContent: netContent,
              purchasePrice: purchasePrice,
            },
            calculatedQuantity,
          }
        }
        return ing
      }),
    )

    // Actualizar la base de datos de ingredientes
    const updatedIngredients = allIngredients.map((ing: any) => {
      if (ing.id === ingredientId) {
        return {
          ...ing,
          presentation,
          supplier: supplier || ing.supplier, // Preservar el proveedor
          pricing: {
            ...(ing.pricing || {}),
            netContent: netContent,
            purchasePrice: purchasePrice,
          },
        }
      }
      return ing
    })

    // Actualizar también el inventario actual en la base de datos
    const updatedInventory = currentInventory.map((item: any) => {
      if (item.id === ingredientId) {
        return {
          ...item,
          presentation,
          price: purchasePrice || item.price,
          supplier: supplier || item.supplier, // Preservar el proveedor
        }
      }
      return item
    })

    try {
      await saveIngredientRows(updatedIngredients.filter(i => i.id === ingredientId), businessId, user?.id)
      await saveInventoryRows(updatedInventory.filter(i => i.id === ingredientId), businessId, user?.id)
      toast({
        title: t("inventario_toast_presentation_updated_title"),
        description: t("inventario_toast_presentation_updated_desc_register"),
        variant: "default",
      })
    } catch (error) {
      console.error("Ingredient presentation update failed", error)
      toast({ title: t("ingredientes_toast_save_error_title"), variant: "destructive" })
    }

  }

  // Search all products in scope, not only the current page; large lists mount at most 40 rows.
  const deferredSearch = useDeferredValue(searchTerm)
  const search = deferredSearch.trim().toLowerCase()
  const matchingIds = useMemo(() => new Set(ingredients.filter(i =>
    i.name.toLowerCase().includes(search) || i.category.toLowerCase().includes(search),
  ).map(i => i.id)), [ingredients, search])
  const filteredIngredients = scopedIngredients.filter(ingredient =>
    matchingIds.has(ingredient.id) && (!isMobile || !pendingOnly || !ingredient.counted || Object.hasOwn(presentationDrafts, ingredient.id)),
  )
  const ingredientsWithValues = scopedIngredients.filter(ing => ing.counted)
  const countPercent = scopedIngredients.length ? Math.round(100 * ingredientsWithValues.length / scopedIngredients.length) : 0
  const canReview = countProgress === null && !(countResult && !countApplied && countReview?.matched.length)
  const listPage = countPage(filteredIngredients, countPageNumber, 40)
  const summaryPage = countPage(ingredientsWithValues, summaryPageNumber, 40)
  const matchPage = countPage(countReview?.matched ?? [], ocrMatchPage, 40)
  const issuePage = countPage(countReview?.issues ?? [], ocrIssuePage, 40)
  useEffect(() => { setCountPageNumber(0) }, [division, deferredSearch, pendingOnly])
  useEffect(() => { if (step === 3) setSummaryPageNumber(0) }, [step])
  const pagination = (p: Pick<ReturnType<typeof countPage<unknown>>, "page"|"pages"|"start"|"end"|"total">, navigate: (page: number) => void) => p.pages > 1 && (
    <div className="flex items-center justify-between gap-2 p-2 text-xs" data-testid="inventory-count-pagination">
      <Button type="button" variant="outline" className="min-h-11 px-2" disabled={!p.page} onClick={() => navigate(p.page - 1)} aria-label={t("inventario_count_page_previous")}><ChevronLeft className="h-4 w-4" /></Button>
      <span className="text-center tabular-nums">{t("inventario_count_page_range").replace("{start}",String(p.start)).replace("{end}",String(p.end)).replace("{total}",String(p.total))}</span>
      <Button type="button" variant="outline" className="min-h-11 px-2" disabled={p.page >= p.pages - 1} onClick={() => navigate(p.page + 1)} aria-label={t("inventario_count_page_next")}><ChevronRight className="h-4 w-4" /></Button>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        className={`w-[95vw] sm:w-[90vw] ${inventoryType === "nueva compra" ? "max-w-4xl" : "max-w-3xl"} mx-auto my-1 p-3 sm:p-4 flex flex-col`}
        style={{
          maxHeight: "95vh",
        }}
      >
        <DialogHeader className="border-b pb-3 flex-shrink-0">
          <DialogTitle>{t(isMobile && step === 2 ? "inventario_count_button" : "inventario_register_button")}</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground mt-1">
            {isMobile && step === 2 ? divisionLabel(division) : (
            t("inventario_register_step_progress")
              .replace("{step}", String(step))
              .replace(
                "{stepName}",
                step === 1
                  ? t("inventario_register_step1_name")
                  : step === 2
                    ? t("inventario_register_step2_name")
                    : t("inventario_register_step3_name"),
              ))}
          </DialogDescription>
        </DialogHeader>

        <DraftRestoredNotice
          kind="inventory"
          restoredAt={inventoryDraft.restoredAt}
          onDiscard={() => {
            inventoryDraft.discard()
            setStep(1)
            setNotes("")
            setPresentationDrafts({})
            setEditedIds(new Set())
            setDate(new Date())
            // Cantidades y precios vuelven a lo guardado (stock actual y precio del ingrediente).
            const inv = getInventory(businessId)
            const saved = getIngredients(businessId)
            setIngredientsWithQuantity((prev) =>
              prev.map((ing) => {
                const item = inv.find((i: any) => i.id === ing.id || i.name === ing.name)
                const stock = item?.currentStock || 0
                const price = saved.find((x) => x.id === ing.id)?.pricing?.purchasePrice ?? ing.price
                return { ...ing, quantity: stock, calculatedQuantity: stock, price, counted: false, countTouched: false }
              }),
            )
          }}
          onDismiss={inventoryDraft.dismissNotice}
        />

        {inventoryDraft.error && <p role="alert" className="rounded-md border border-destructive/50 text-destructive text-xs p-2">{t("inventario_count_draft_error")}</p>}
        {/* Step Indicator */}
        <div className={isMobile && step === 2 ? "hidden" : "flex justify-center py-2 overflow-x-auto flex-shrink-0"}>
          <div className="flex items-center min-w-max px-2">
            <StepIndicator active={step >= 1} completed={step > 1} label={t("inventario_register_step1_short")} />
            <StepConnector active={step > 1} />
            <StepIndicator active={step >= 2} completed={step > 2} label={t("nav_ingredientes")} />
            <StepConnector active={step > 2} />
            <StepIndicator active={step >= 3} completed={false} label={t("inventario_register_step3_name")} />
          </div>
        </div>

        {/* Content Area with ref for measuring */}
        <div className="flex-grow overflow-auto min-h-0">
          {step === 1 && (
            <div
              className="py-2 overflow-y-auto px-1 scrollbar-thin scrollbar-thumb-rounded scrollbar-thumb-gray-300"
              style={{ maxHeight: `${maxContentHeight}px` }}
            >
              <Card className="border-none shadow-none">
                <CardContent className="p-0 sm:p-3">
                  <div className="grid gap-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        id="inventoryType"
                        label={t("inventario_register_type_label")}
                        tooltip={t("inventario_register_type_tooltip")}
                      >
                        <Select
                          value={inventoryType}
                          onValueChange={(value) => setInventoryType(value as "inicial" | "final" | "nueva compra")}
                        >
                          <SelectTrigger id="inventoryType" className="w-full h-9">
                            <SelectValue placeholder={t("inventario_register_select_type_placeholder")} />
                          </SelectTrigger>
                          <SelectContent
                            position="popper"
                            className="w-full"
                            style={{ maxWidth: "min(calc(95vw - 2rem), 400px)" }}
                          >
                            <SelectItem value="inicial">{t("inventario_register_type_initial")}</SelectItem>
                            <SelectItem value="final">{t("inventario_register_type_final")}</SelectItem>
                            <SelectItem value="nueva compra">{t("inventario_type_new_purchase")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormField>

                      <FormField
                        id="period"
                        label={t("inventario_period_label")}
                        tooltip={t("inventario_register_period_tooltip")}
                      >
                        <Select
                          value={period}
                          onValueChange={(value) => setPeriod(value as "diario" | "semanal" | "mensual")}
                        >
                          <SelectTrigger id="period" className="w-full h-9">
                            <SelectValue placeholder={t("inventario_register_select_period_placeholder")} />
                          </SelectTrigger>
                          <SelectContent
                            position="popper"
                            className="w-full"
                            style={{ maxWidth: "min(calc(95vw - 2rem), 400px)" }}
                          >
                            <SelectItem value="diario">{t("inventario_period_daily")}</SelectItem>
                            <SelectItem value="semanal">{t("inventario_period_weekly")}</SelectItem>
                            <SelectItem value="mensual">{t("inventario_period_monthly")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormField>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        id="date"
                        label={t("inventario_date_label")}
                        tooltip={t("inventario_register_date_tooltip")}
                      >
                        <div className="relative w-full">
                          <Input
                            id="date"
                            readOnly
                            value={date ? formatDate(date) : ""}
                            className="w-full h-9 pr-10"
                          />
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="absolute right-0 top-0 h-9 w-9"
                                aria-label={t("inventario_register_select_date_aria")}
                              >
                                <CalendarIcon className="h-4 w-4" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent
                              className="p-0"
                              align="end"
                              sideOffset={4}
                              style={{
                                maxWidth: "min(calc(95vw - 16px), 400px)",
                                width: "auto",
                              }}
                            >
                              <Calendar
                                autoFocus
                                mode="single"
                                selected={date}
                                onSelect={setDate}
                                locale={{ es, en: enUS, da, fr, pt: ptBR, zh: zhCN }[language] ?? es}
                              />
                            </PopoverContent>
                          </Popover>
                        </div>
                      </FormField>

                      <FormField
                        id="division"
                        label={t("inventario_register_division_label")}
                        tooltip={t("inventario_register_division_tooltip")}
                      >
                        <Select value={division} onValueChange={value => {
                          if (value !== division && editedIds.size) { toast({ title: t("inventario_count_switch_scope"), variant: "destructive" }); return }
                          setDivision(value)
                        }}>
                          <SelectTrigger id="division" className="w-full h-9">
                            <SelectValue placeholder={t("inventario_register_division_global")} />
                          </SelectTrigger>
                          <SelectContent
                            position="popper"
                            className="w-full"
                            style={{ maxWidth: "min(calc(95vw - 2rem), 400px)" }}
                          >
                            <div className="max-h-[200px] overflow-y-auto">
                              <SelectItem value="Inventario Global">
                                {t("inventario_register_division_global")}
                              </SelectItem>
                              {stations.map((s) => (
                                <SelectItem key={s.id} value={`${STATION_DIVISION}${s.id}`}>
                                  {t("stations_count_option").replace("{name}", s.name)}
                                </SelectItem>
                              ))}
                              {menuOptions.map(m => <SelectItem key={m.id} value={`menu:${m.id}`} disabled={!m.complete}>{m.name}</SelectItem>)}
                              {classifications.map((classification) => (
                                <SelectItem key={classification} value={classification}>
                                  {classificationLabels[classification] || classification}
                                </SelectItem>
                              ))}
                            </div>
                          </SelectContent>
                        </Select>
                      </FormField>
                    </div>
                    {division.startsWith("menu:") && !countedMenu?.complete && <p role="status" className="text-sm text-warning">{t("inventory_menu_incomplete")}</p>}

                    <FormField
                      id="notes"
                      label={t("inventario_register_notes_label")}
                      tooltip={t("inventario_register_notes_tooltip")}
                    >
                      <Input
                        id="notes"
                        placeholder={t("inventario_register_notes_placeholder")}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full h-9"
                      />
                    </FormField>
                  </div>
                  {/* Modificar el Step 1 para incluir la selección de modo de inventario
 Buscar la sección donde está el Step 1 (alrededor de la línea 200) y agregar después del último FormField: */}
                  <div className="space-y-2 mt-4">
                    <Label className="text-xs font-medium">{t("inventario_mode_label")}</Label>
                    <div className="flex flex-col space-y-2">
                      <div className="flex items-center space-x-2">
                        <input
                          type="radio"
                          id="presentationMode"
                          name="inventoryMode"
                          value="presentation"
                          checked={inventoryMode === "presentation"}
                          onChange={() => setInventoryMode("presentation")}
                          className="h-4 w-4 text-primary"
                        />
                        <Label htmlFor="presentationMode" className="text-sm font-normal cursor-pointer">
                          {t("inventario_register_mode_presentation_option")}
                        </Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <input
                          type="radio"
                          id="metricMode"
                          name="inventoryMode"
                          value="metric"
                          checked={inventoryMode === "metric"}
                          onChange={() => setInventoryMode("metric")}
                          className="h-4 w-4 text-primary"
                        />
                        <Label htmlFor="metricMode" className="text-sm font-normal cursor-pointer">
                          {t("inventario_register_mode_metric_option")}
                        </Label>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {inventoryMode === "presentation"
                        ? t("inventario_register_mode_presentation_help")
                        : t("inventario_register_mode_metric_help")}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {step === 2 && (
            <Card className={isMobile ? "border-none shadow-none" : "border mt-2"}>
              <CardHeader className={isMobile ? "p-0 pb-2" : "p-3 pb-0"}>
                {inventoryScanner&&<div className="flex flex-wrap gap-2"><ContextualScannerButton adapter={inventoryScanner}/></div>}
                <input
                  ref={countFileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleCountFile(f)
                    e.target.value = ""
                  }}
                />
                <input
                  ref={countCameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleCountFile(f)
                    e.target.value = ""
                  }}
                />
                <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2">
                  <ScanText className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-xs text-muted-foreground flex-1 min-w-[180px]">{t("inventario_count_hint")}</span>
                  {countProgress !== null ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {t("inventario_count_reading").replace("{p}", String(Math.floor(countProgress * 100)))}
                      </span>
                      <Button type="button" size="sm" variant="outline" className="min-h-11 text-xs" onClick={cancelCountRead}>{t("inventario_count_cancel_read")}</Button>
                    </div>
                  ) : (
                    <>
                      <Button type="button" size="sm" variant="outline" className={isMobile ? "min-h-11 flex-1 text-xs" : "h-7 text-xs"} onClick={() => countCameraRef.current?.click()}>
                        {t("inventario_count_photo")}
                      </Button>
                      <Button type="button" size="sm" variant="outline" className={isMobile ? "min-h-11 flex-1 text-xs" : "h-7 text-xs"} onClick={() => countFileRef.current?.click()}>
                        {t("inventario_count_file")}
                      </Button>
                    </>
                  )}
                </div>
                {inventoryType !== "nueva compra" && <div className="mb-2 rounded-md border p-2 text-sm space-y-2">
                  {!boundSheet ? <div className="flex flex-wrap gap-2"><Input aria-label={t("inventory_manifest_code")} placeholder={t("inventory_manifest_code")} value={sheetCode} onChange={e=>setSheetCode(e.target.value)} className="min-w-[180px] flex-1 min-h-11" disabled={!!editedIds.size || countProgress!==null}/><Button variant="outline" type="button" disabled={!countSheetId(sheetCode)||!!editedIds.size||countProgress!==null} onClick={bindSheet}>{t("inventory_manifest_load")}</Button></div> : <>
                    <p className="font-medium">{t("inventory_manifest_bound").replace("{n}",String(scopedIngredients.length))}</p>
                    <p className="text-xs text-muted-foreground">{t("inventory_manifest_review")}</p>
                    <div className="max-h-[28dvh] overflow-y-auto divide-y">
                      {paperPage.items.map(row=>{const i=scopedIngredients.find(i=>i.id===row.id);return <label key={row.id} className="flex items-center gap-2 p-2">
                        <span className="flex-1 min-w-0 break-words"><span className="font-mono text-xs">{row.code}</span> {i?.name ?? t("inventory_manifest_unavailable_row")} {i && <span className="text-xs text-muted-foreground">{row.factor!==1 ? `× ${row.factor} ${getUnitLabelFor(i.unit,language,row.factor)}` : getUnitLabelFor(i.unit,language,1)}</span>}</span>
                        <Input className="w-24 min-h-11" inputMode="decimal" aria-label={row.code} disabled={!i||i.counted||i.countTouched} value={sheetAmounts[row.code]??""} onChange={e=>setSheetAmounts(a=>({...a,[row.code]:e.target.value}))}/>
                      </label>})}
                    </div>
                    {pagination(paperPage,setSheetPage)}
                    <Button type="button" size="sm" onClick={submitPaperReview}>{t("inventory_manifest_prepare_review")}</Button>
                    {!editedIds.size && <Button variant="ghost" type="button" size="sm" onClick={()=>{setBoundSheet(null);setSheetAmounts({});setCountResult(null);setSheetDeleteConfirm(false)}}>{t("common_cancel")}</Button>}
                    {!editedIds.size && !hasActiveMembership() && !sheetDeleteConfirm && <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={()=>setSheetDeleteConfirm(true)}>{t("inventory_manifest_remove")}</Button>}
                    {sheetDeleteConfirm && <div className="rounded-md border p-2 text-sm"><p>{t("inventory_manifest_remove_confirm")}</p><Button type="button" variant="destructive" size="sm" onClick={removePaperSheet}>{t("common_delete")}</Button><Button type="button" variant="ghost" size="sm" onClick={()=>setSheetDeleteConfirm(false)}>{t("common_cancel")}</Button></div>}
                  </>}
                </div>}
                {countReview && (
                  <div className="mb-2 rounded-md border bg-muted/30 p-2 text-xs space-y-2" role="status">
                    <div className="flex items-start justify-between gap-2">
                      <p className="flex items-center gap-1.5 font-medium text-foreground">
                        {countApplied && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                        {t(countApplied ? "inventario_count_applied" : "inventario_count_review").replace("{count}", String(countReview.matched.length))}
                      </p>
                      <button type="button" onClick={() => setCountResult(null)} aria-label={t("common_close")}>
                        <X className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </div>
                    {!countApplied && countReview.matched.length > 0 && (
                      <>
                        <ul className="max-h-36 overflow-auto space-y-1">
                          {matchPage.items.map(m => (
                            <li key={m.ingredientId} className="break-words">
                              <span className="text-muted-foreground">{m.line} → </span>
                              <strong>{m.ingredientName}: {m.quantity} {getUnitLabelFor(m.unit, language, m.quantity)}</strong>
                            </li>
                          ))}
                        </ul>
                        {pagination(matchPage, setOcrMatchPage)}
                        <Button type="button" size="sm" onClick={applyCountReview}>{t("inventario_count_apply_review")} ({countReview.matched.length})</Button>
                      </>
                    )}
                    {countReview.issues.length > 0 && (
                      <div className="text-warning">
                        <p>{t("inventario_count_unmatched").replace("{count}", String(countReview.issues.length))}</p>
                        <ul className="max-h-36 overflow-auto space-y-1 mt-1">
                          {issuePage.items.map((issue, index) => (
                            <li key={index} className="break-words">
                              <span className="text-muted-foreground">{issue.line}</span>{" — "}
                              {t(`inventario_count_issue_${issue.reason}`)}
                              {issue.candidates?.length ? ` (${issue.candidates.join(", ")})` : ""}
                            </li>
                          ))}
                        </ul>
                        {pagination(issuePage, setOcrIssuePage)}
                      </div>
                    )}
                  </div>
                )}
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="search"
                    placeholder={t("inventario_register_search_ingredients_placeholder")}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className={isMobile ? "pl-8 h-12 text-base" : "pl-8 h-9"}
                  />
                </div>
                {isMobile ? (
                  <div className="space-y-2" data-testid="inventory-count-progress">
                    <div className="flex justify-between items-center text-sm font-medium gap-2">
                      <span>{t("inventario_count_progress").replace("{count}", String(ingredientsWithValues.length)).replace("{total}", String(scopedIngredients.length))}</span>
                      <span className="tabular-nums">{countPercent}%</span>
                    </div>
                    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={countPercent} aria-label={t("inventario_count_progress").replace("{count}", String(ingredientsWithValues.length)).replace("{total}", String(scopedIngredients.length))} className="h-2 w-full bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-primary rounded-full" style={{ width: `${countPercent}%` }} />
                    </div>
                    <div className="flex gap-2">
                      <Button type="button" className="flex-1 min-h-11 whitespace-normal" size="sm" variant={!pendingOnly ? "default" : "outline"} onClick={() => setPendingOnly(false)} aria-pressed={!pendingOnly}>{t("inventario_count_all")}</Button>
                      <Button type="button" className="flex-1 min-h-11 whitespace-normal" size="sm" variant={pendingOnly ? "default" : "outline"} onClick={() => setPendingOnly(true)} aria-pressed={pendingOnly}>{t("inventario_count_pending")}</Button>
                    </div>
                  </div>
                ) : (
                <div className="flex justify-between items-center mt-2 text-xs text-muted-foreground">
                  <span>
                    {t("inventario_register_ingredients_count")
                      .replace("{count}", String(filteredIngredients.length))
                      .replace("{total}", String(ingredients.length))}
                    {searchTerm && ` ${t("inventario_register_filtered_suffix")}`}
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">
                      {t("inventario_register_with_values_badge").replace(
                        "{count}",
                        String(ingredientsWithValues.length),
                      )}
                    </Badge>
                    <span className="italic">{t("inventario_register_scroll_hint")}</span>
                  </div>
                </div>
                )}
                {pagination(listPage, setCountPageNumber)}
              </CardHeader>

              <CardContent className="p-0">
                {isMobile ? (
                  <div className="space-y-2 pb-2" data-testid="inventory-count-mobile-list">
                    {listPage.items.map(ingredient => {
                      const content = getPackageContent(ingredient)
                      const byPackage = inventoryMode === "presentation" && !!ingredient.presentation && content > 0
                      const shown = byPackage ? Math.round(ingredient.quantity / content * 10000) / 10000 : ingredient.quantity
                      return (
                        <div key={ingredient.id} data-count-mobile-row={ingredient.id} className="rounded-lg border bg-card p-3 space-y-2">
                          <div className="flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-sm leading-tight break-words">{ingredient.name}</p>
                              <p className="mt-1 text-xs text-muted-foreground break-words">
                                {byPackage
                                  ? `${getPresentationLabel(ingredient.presentation || "", language)} · ${packageContentLabel({ content, unit: ingredient.unit })}`
                                  : `${t("inventario_table_unit")}: ${getUnitLabel(ingredient.unit, language)}`}
                              </p>
                            </div>
                            <Input
                              type="text"
                              inputMode="decimal"
                              value={presentationDrafts[ingredient.id] ?? (ingredient.counted ? String(shown) : "")}
                              onChange={e => handleCountInput(ingredient.id, e.target.value)}
                              onBlur={() => finishCountInput(ingredient.id)}
                              aria-label={t("inventario_count_field_label").replace("{name}", ingredient.name)}
                              placeholder="—"
                              className={`w-[5.5rem] h-12 shrink-0 text-lg font-semibold text-center tabular-nums ${ingredient.counted ? "" : "border-primary/60"}`}
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-muted-foreground tabular-nums break-words">
                              {!ingredient.counted ? t("inventario_count_not_counted") : byPackage
                                ? `= ${formatQuantity(ingredient.quantity)} ${getUnitLabelFor(ingredient.unit, language, ingredient.quantity)}`
                                : t("inventario_count_recorded")}
                            </span>
                            {isBeverageCategory(ingredient.category) && content > 0 && (
                              <WeighCountPopover ingredient={ingredient} packageContent={content} onApply={(packages, weights) => applyWeighCount(ingredient.id, packages, content, weights)} />
                            )}
                          </div>
                          {inventoryMode === "presentation" && !ingredient.presentation && (
                            <Select value="" onValueChange={value => handlePresentationChange(ingredient.id, value)}>
                              <SelectTrigger className="w-full min-h-11 text-xs"><SelectValue placeholder={t("inventario_select_placeholder")} /></SelectTrigger>
                              <SelectContent>
                                {availablePresentations.map(p => <SelectItem key={p} value={p}>{getPresentationLabel(p, language)}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          )}
                          {inventoryType === "nueva compra" && (
                            <div className="grid grid-cols-2 gap-2 border-t pt-2">
                              <label className="min-w-0 text-xs text-muted-foreground">
                                {t("inventario_register_price_paid_header")}
                                <Input type="number" step="0.01" value={ingredient.price || ""} onChange={e => handlePriceFieldChange(ingredient.id, Number.parseFloat(e.target.value) || 0)} inputMode="decimal" className="h-11 mt-1 text-base" />
                              </label>
                              <label className="min-w-0 text-xs text-muted-foreground">
                                {t("purchase_tax_header")}
                                <Input type="number" step="0.01" min={0} max={100} value={ingredient.taxPercent || ""} onChange={e => handleTaxFieldChange(ingredient.id, Number.parseFloat(e.target.value) || 0)} inputMode="decimal" className="h-11 mt-1 text-base" />
                              </label>
                              {!!ingredient.taxPercent && ingredient.price > 0 && <span className="col-span-2 text-xs text-muted-foreground">{t("purchase_tax_costs").replace("{amount}", formatCurrency(purchaseCostOf(ingredient)))}</span>}
                            </div>
                          )}
                        </div>
                      )
                    })}
                    {filteredIngredients.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">{searchTerm || pendingOnly ? t("inventario_register_empty_search") : t("inventario_register_empty_no_data")}</p>}
                  </div>
                ) : (
                <div
                  className="overflow-y-auto scrollbar-thin scrollbar-thumb-rounded scrollbar-thumb-gray-300"
                  style={{ height: `${tableMaxHeight}px` }}
                >
                  {filteredIngredients.length > 0 ? (
                    <div className="overflow-x-auto max-w-full" style={{ WebkitOverflowScrolling: "touch" }}>
                      {/* Modificar el Step 2 (tabla de ingredientes) para adaptar la visualización según el modo seleccionado
 Buscar la sección de TableHeader en el Step 2 (alrededor de la línea 300) y reemplazar: */}
                      <Table className="min-w-[500px]">
                        <TableHeader>
                          <TableRow>
                            <TableHead className="whitespace-nowrap w-[45%] sticky top-0 bg-background z-10 border-b text-center">
                              {t("inventario_table_name")}
                            </TableHead>
                            <TableHead className="whitespace-nowrap w-[35%] sticky top-0 bg-background z-10 border-b text-center">
                              {t("inventario_table_category")}
                            </TableHead>
                            <TableHead className="whitespace-nowrap w-[10%] sticky top-0 bg-background z-10 border-b text-center">
                              {inventoryMode === "presentation"
                                ? t("inventario_table_presentation")
                                : t("inventario_table_unit")}
                            </TableHead>
                            <TableHead className="whitespace-nowrap w-[10%] sticky top-0 bg-background z-10 border-b text-center">
                              {inventoryMode === "presentation"
                                ? t("inventario_table_quantity")
                                : t("inventario_table_stock")}
                            </TableHead>
                            {inventoryType === "nueva compra" && (
                              <TableHead className="whitespace-nowrap w-[15%] sticky top-0 bg-background z-10 border-b text-center">
                                {t("inventario_register_price_paid_header")}
                              </TableHead>
                            )}
                            {inventoryType === "nueva compra" && (
                              <TableHead className="whitespace-nowrap sticky top-0 bg-background z-10 border-b text-center">
                                <span className="inline-flex items-center gap-1">
                                  {t("purchase_tax_header")}
                                  <InfoHint about={t("purchase_tax_header")}>{t("purchase_tax_help")}</InfoHint>
                                </span>
                              </TableHead>
                            )}
                          </TableRow>
                        </TableHeader>
                        {/* Modificar el TableBody para mostrar la presentación y manejar el cálculo automático
 Buscar la sección de TableBody en el Step 2 (alrededor de la línea 320) y reemplazar: */}
                        <TableBody>
                          {listPage.items.map((ingredient) => {
                            // Verificar si el ingrediente tiene presentación y contenido neto
                            const hasPresentation = !!ingredient.presentation
                            const netContent = getPackageContent(ingredient)

                            // Envases con decimales (docs/136): "2.3" = 2 enteras + 3 décimos de la
                            // abierta. Antes Math.round descartaba la fracción.
                            const presentationCount =
                              netContent > 0 ? Math.round(((ingredient.quantity || 0) / netContent) * 100) / 100 : 0
                            const canWeigh = isBeverageCategory(ingredient.category) && netContent > 0

                            return (
                              <TableRow key={ingredient.id} className={ingredient.counted ? "bg-primary/5" : ""}>
                                <TableCell className="max-w-[150px] truncate py-2 text-center">
                                  {ingredient.name}
                                </TableCell>
                                <TableCell className="max-w-[120px] truncate py-2 text-center">
                                  {getCategoryLabel(ingredient.category, language)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap py-2 text-center">
                                  {inventoryMode === "presentation" ? (
                                    hasPresentation ? (
                                      // Mostrar la presentación con el contenido neto correctamente formateado desde la base de datos
                                      <span className="text-sm font-medium">
                                        {/* Contenido redondeado y en kg o L si pasa de 1000 (docs/421). */}
                                        {getPresentationLabel(ingredient.presentation || "", language)} ({packageContentLabel({ content: netContent, unit: ingredient.unit })})
                                      </span>
                                    ) : (
                                      // Solo mostrar el selector de presentación si NO tiene una presentación existente
                                      <Select
                                        value=""
                                        onValueChange={(value) => handlePresentationChange(ingredient.id, value)}
                                      >
                                        <SelectTrigger className="w-full h-8 text-xs">
                                          <SelectValue placeholder={t("inventario_select_placeholder")} />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {availablePresentations.map((p) => (
                                            <SelectItem key={p} value={p}>
                                              {getPresentationLabel(p, language)}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    )
                                  ) : (
                                    // En modo métrico, simplemente mostrar la unidad
                                    <span className="text-center">{getUnitLabel(ingredient.unit, language)}</span>
                                  )}
                                </TableCell>
                                <TableCell className="py-2 text-center">
                                  {inventoryMode === "presentation" && hasPresentation && netContent > 0 ? (
                                    <div className="flex items-center justify-center space-x-2">
                                      <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={presentationDrafts[ingredient.id] ?? (ingredient.counted ? String(presentationCount) : "")}
                                        onChange={(e) => handleCountInput(ingredient.id, e.target.value)}
                                        onBlur={() => finishCountInput(ingredient.id)}
                                        title={t("inventario_presentation_decimal_hint")}
                                        className="w-16 h-8 text-center"
                                        placeholder="—"
                                        aria-label={t("inventario_count_field_label").replace("{name}", ingredient.name)}
                                      />
                                      <span className="text-xs text-muted-foreground tabular-nums">
                                        {ingredient.counted
                                          ? `= ${Math.round((ingredient.calculatedQuantity || 0) * 100) / 100} ${getUnitLabel(ingredient.unit, language)}`
                                          : t("inventario_count_not_counted")}
                                      </span>
                                      {canWeigh && (
                                        <WeighCountPopover
                                          ingredient={ingredient}
                                          packageContent={netContent}
                                          onApply={(packages, weights) => applyWeighCount(ingredient.id, packages, netContent, weights)}
                                        />
                                      )}
                                    </div>
                                  ) : (
                                    <div className="flex flex-col items-center gap-0.5">
                                      <div className="flex items-center gap-1">
                                        <Input
                                          type="number"
                                          inputMode="decimal"
                                          value={ingredient.counted ? ingredient.quantity : ""}
                                          onChange={(e) => {
                                            const raw = e.target.value
                                            if (raw === "") clearQuantity(ingredient.id)
                                            else if (Number.isFinite(Number(raw)) && Number(raw) >= 0) handleQuantityChange(ingredient.id, Number(raw))
                                          }}
                                          min={0}
                                          className="w-16 h-8 text-center"
                                          placeholder="—"
                                          aria-label={t("inventario_count_field_label").replace("{name}", ingredient.name)}
                                        />
                                        {canWeigh && (
                                          <WeighCountPopover
                                            ingredient={ingredient}
                                            packageContent={netContent}
                                            onApply={(packages, weights) => applyWeighCount(ingredient.id, packages, netContent, weights)}
                                          />
                                        )}
                                      </div>
                                      {hasPresentation && netContent > 0 && ingredient.counted && (ingredient.quantity || 0) > 0 && (
                                        <span className="text-xs text-muted-foreground tabular-nums">
                                          {t("inventario_packages_approx")
                                            .replace("{count}", String(Math.round(((ingredient.quantity || 0) / netContent) * 100) / 100))
                                            .replace("{presentation}", getPresentationLabel(ingredient.presentation || "", language))}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </TableCell>
                                {inventoryType === "nueva compra" && (
                                  <TableCell className="py-2 text-center">
                                    <div className="flex flex-col items-center gap-0.5">
                                      <Input
                                        type="number"
                                        step="0.01"
                                        value={ingredient.price || ""}
                                        onChange={(e) =>
                                          handlePriceFieldChange(ingredient.id, Number.parseFloat(e.target.value) || 0)
                                        }
                                        className="w-20 h-8 text-center"
                                        placeholder="0.00"
                                      />
                                      {ingredient.pricing?.purchasePrice > 0 &&
                                        ingredient.price > 0 &&
                                        ingredient.price !== ingredient.pricing.purchasePrice && (
                                          <span className="text-xs text-muted-foreground whitespace-nowrap">
                                            {t("inventario_register_previous_price").replace(
                                              "{price}",
                                              ingredient.pricing.purchasePrice.toFixed(2),
                                            )}
                                          </span>
                                        )}
                                    </div>
                                  </TableCell>
                                )}
                                {inventoryType === "nueva compra" && (
                                  <TableCell className="py-2 text-center">
                                    <div className="flex flex-col items-center gap-0.5">
                                      <Input
                                        type="number"
                                        step="0.01"
                                        min={0}
                                        max={100}
                                        aria-label={`${t("purchase_tax_header")}: ${ingredient.name}`}
                                        value={ingredient.taxPercent || ""}
                                        onChange={(e) => handleTaxFieldChange(ingredient.id, Number.parseFloat(e.target.value) || 0)}
                                        className="w-16 h-8 text-center"
                                        placeholder="0"
                                      />
                                      {!!ingredient.taxPercent && ingredient.price > 0 && (
                                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                                          {t("purchase_tax_costs").replace("{amount}", formatCurrency(purchaseCostOf(ingredient)))}
                                        </span>
                                      )}
                                    </div>
                                  </TableCell>
                                )}
                              </TableRow>
                            )
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <div className="text-center py-8">
                      <p className="text-muted-foreground">
                        {searchTerm ? t("inventario_register_empty_search") : t("inventario_register_empty_no_data")}
                      </p>
                    </div>
                  )}
                </div>
                )}
                {pagination(listPage, setCountPageNumber)}
              </CardContent>
            </Card>
          )}

          {step === 3 && (
            <div
              className="py-2 overflow-y-auto px-1 scrollbar-thin scrollbar-thumb-rounded scrollbar-thumb-gray-300"
              style={{ maxHeight: `${maxContentHeight}px` }}
            >
              <Card className="border-none shadow-none">
                <CardContent className="p-0 sm:p-3">
                  <h3 className="text-base font-semibold mb-3">{t("inventario_register_summary_title")}</h3>
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div className="p-2 bg-muted rounded-md">
                        <p className="text-xs font-medium text-muted-foreground">
                          {t("inventario_register_type_label")}
                        </p>
                        <p className="font-medium text-sm capitalize text-foreground">
                          {inventoryType === "inicial"
                            ? t("inventario_register_type_initial")
                            : inventoryType === "final"
                              ? t("inventario_register_type_final")
                              : t("inventario_type_new_purchase")}
                        </p>
                      </div>
                      <div className="p-2 bg-muted rounded-md">
                        <p className="text-xs font-medium text-muted-foreground">{t("inventario_period_label")}</p>
                        <p className="font-medium text-sm capitalize text-foreground">
                          {period === "diario"
                            ? t("inventario_period_daily")
                            : period === "semanal"
                              ? t("inventario_period_weekly")
                              : t("inventario_period_monthly")}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div className="p-2 bg-muted rounded-md">
                        <p className="text-xs font-medium text-muted-foreground">{t("inventario_date_label")}</p>
                        <p className="font-medium text-sm text-foreground">
                          {date ? formatDate(date) : t("inventario_register_no_date_selected")}
                        </p>
                      </div>
                      <div className="p-2 bg-muted rounded-md">
                        <p className="text-xs font-medium text-muted-foreground">
                          {t("inventario_register_division_label")}
                        </p>
                        <p className="font-medium text-sm text-foreground">
                          {divisionLabel(division)}
                        </p>
                      </div>
                    </div>
                    {/* Modificar la sección de confirmación (Step 3) para mostrar información sobre el modo de inventario
 Buscar la sección donde se muestra el resumen del inventario en el Step 3 y agregar después de la división de inventario: */}
                    <div className="p-2 bg-muted rounded-md">
                      <p className="text-xs font-medium text-muted-foreground">{t("inventario_mode_label")}</p>
                      <p className="font-medium text-sm text-foreground">
                        {inventoryMode === "presentation"
                          ? t("inventario_mode_by_presentation")
                          : t("inventario_mode_metric_imperial")}
                      </p>
                    </div>

                    {notes && (
                      <div className="p-2 bg-muted rounded-md">
                        <p className="text-xs font-medium text-muted-foreground">
                          {t("inventario_register_notes_label")}
                        </p>
                        <p className="font-medium text-sm text-foreground">{notes}</p>
                      </div>
                    )}
                  </div>

                  <h4 className="text-sm font-semibold mt-4 mb-2">
                    {t("inventario_register_registered_ingredients_label")}
                  </h4>
                  {ingredientsWithValues.length > 0 ? (
                    <div className="border rounded-md overflow-hidden">
                      {/* Modificar la tabla de ingredientes en el Step 3 para mostrar información sobre presentaciones
 Buscar la sección de la tabla en el Step 3 y reemplazar: */}
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="py-1.5">{t("inventario_table_name")}</TableHead>
                            <TableHead className="py-1.5">{t("inventario_table_category")}</TableHead>
                            <TableHead className="py-1.5 text-right">{t("inventario_table_quantity")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {summaryPage.items.map((ingredient) => (
                            <TableRow key={ingredient.id}>
                              <TableCell className="max-w-[200px] truncate py-1.5">{ingredient.name}</TableCell>
                              <TableCell className="max-w-[120px] truncate py-1.5">
                                {getCategoryLabel(ingredient.category, language)}
                              </TableCell>
                              <TableCell className="py-1.5 text-right">
                                <span className="font-medium">{ingredient.quantity}</span> {getUnitLabelFor(ingredient.unit, language, Number(ingredient.quantity))}
                                {inventoryMode === "presentation" &&
                                  ingredient.presentation &&
                                  getPackageContent(ingredient) > 0 && (
                                    <span className="text-xs text-muted-foreground ml-1">
                                      ({Math.round((ingredient.quantity / getPackageContent(ingredient)) * 100) / 100}{" "}
                                      {getPresentationLabel(ingredient.presentation, language)})
                                    </span>
                                  )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      {pagination(summaryPage, setSummaryPageNumber)}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center p-6 border rounded-md bg-warning-soft">
                      <AlertCircle className="h-8 w-8 text-warning mb-2" />
                      <p className="text-warning font-medium">{t("inventario_register_no_values_title")}</p>
                      <p className="text-muted-foreground text-sm text-center mt-1">
                        {t("inventario_register_no_values_desc")}
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => setStep(2)}
                        className="mt-4 border-warning text-warning hover:bg-warning/20"
                      >
                        <ChevronLeft className="h-4 w-4 mr-1" />
                        {t("inventario_register_back_to_ingredients_button")}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>

        {countSaveUncertain && <p role="alert" className="text-sm text-destructive px-3">{t("inventario_count_save_uncertain")}</p>}
        {step !== 2 && (
          <DialogFooter className="border-t pt-3 mt-2 px-2 sm:px-4 pb-2 flex-shrink-0">
            <div className="flex w-full justify-between">
              <div>
                {step > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handlePrevious}
                    className="gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    {t("inventario_previous_button")}
                  </Button>
                )}
              </div>
              <div>
                {step < 3 ? (
                  <Button type="button" onClick={handleNext} className="gap-1">
                    {t("tour_next")}
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="button" onClick={handleSave} disabled={ingredientsWithValues.length === 0 || isSavingCount || countSaveUncertain}>
                    {isSavingCount && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{t("common_save")}
                  </Button>
                )}
              </div>
            </div>
          </DialogFooter>
        )}
        {step === 2 && isMobile && (
          <div className="flex-shrink-0 border-t pt-2 space-y-2">
            <p className="text-xs text-muted-foreground">{t("inventario_count_blank_zero")}</p>
            <Button type="button" onClick={handleNext} disabled={!canReview || !ingredientsWithValues.length} className="w-full min-h-11">{t("inventario_count_review_action")}</Button>
            <div className="flex justify-between gap-1">
              <Button type="button" variant="ghost" onClick={handlePrevious} className="min-h-11 px-2 gap-1"><ChevronLeft className="h-4 w-4" />{t("inventario_previous_button")}</Button>
              <Button type="button" variant="ghost" onClick={saveDraftAndClose} disabled={!canReview} className="min-h-11 px-2">{t("inventario_count_save_draft")}</Button>
            </div>
          </div>
        )}
        {step === 2 && !isMobile && (
          <div className="flex-shrink-0 border-t pt-3 mt-2 px-2 sm:px-4 pb-2">
            <div className="flex w-full justify-between">
              <Button
                type="button"
                variant="outline"
                onClick={handlePrevious}
                size="sm"
                className="gap-1"
              >
                <ChevronLeft className="h-4 w-4" />
                {t("inventario_previous_button")}
              </Button>
              <Button onClick={handleNext} disabled={countProgress !== null || (!!countResult && !countApplied && !!countReview?.matched.length)} size="sm" className="gap-1">
                {t("inventario_continue_button")}
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

interface FormFieldProps {
  id: string
  label: string
  tooltip?: string
  children: React.ReactNode
}

function FormField({ id, label, tooltip, children }: FormFieldProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1">
        <Label htmlFor={id} className="text-xs font-medium">
          {label}
        </Label>
        {tooltip && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <CircleHelp className="h-3 w-3 text-muted-foreground cursor-help" />
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-xs text-xs">
                <p>{tooltip}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
      {children}
    </div>
  )
}

export interface StepIndicatorProps {
  active: boolean
  completed: boolean
  label: string
}

function StepIndicator({ active, completed, label }: StepIndicatorProps) {
  return (
    <div className="flex flex-col items-center">
      <div
        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-colors duration-300 ${
          completed
            ? "bg-primary text-primary-foreground"
            : active
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground border border-border"
        }`}
      >
        {completed ? "✓" : active ? "•" : ""}
      </div>
      <p className={`text-xs mt-1 font-medium ${active ? "text-primary" : "text-muted-foreground"}`}>{label}</p>
    </div>
  )
}

interface StepConnectorProps {
  active: boolean
}

function StepConnector({ active }: StepConnectorProps) {
  return (
    <div
      className={`h-1 w-6 sm:w-8 rounded-full transition-colors duration-300 ${active ? "bg-primary" : "bg-muted"}`}
    ></div>
  )
}
