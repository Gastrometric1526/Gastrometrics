"use client"
import {markGuidanceFact} from "@/lib/contextual-guidance/client"

import type React from "react"
import { fallbackYield } from "@/lib/yield-weight"

import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { InfoHint } from "@/components/info-hint"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Check, ChevronDown, ChevronsUpDown, Settings, RotateCcw, Calculator, CircleHelp, Info, AlertTriangle, Eraser, History, X } from "lucide-react"
import { CalculationInfoDialog } from "./calculation-info-dialog"
import { PriceTaxSection } from "./price-tax-section"
import { customerPaysFor, priceTaxPercent, taxPercentInPrice } from "@/lib/recipe-tax"
import { useTaxProfile } from "@/lib/storage/tax-profile"
import { percentAt, taxCategoryOf } from "@/lib/tax"
import { toIsoDate } from "@/lib/date-format"
import type { RecipeTaxMode } from "@/types/recipe"
import { PercentageSettingsDialog } from "./percentage-settings-dialog"
import {
  DEFAULT_PRICING_PERCENTAGES,
  getDefaultPricingPercentages,
  samePricingPercentages,
  saveDefaultPricingPercentages,
  type PricingPercentageKey,
  type PricingPercentages,
} from "@/lib/pricing-percentages"
import { cn } from "@/lib/utils"
import { getRecipeById, getRecipes, saveRecipe, ensureRecipesLoaded } from "@/lib/storage/recipes"
import { DishLabelsSection } from "@/components/technical-sheet/dish-labels-section"
import { ActivityTracker } from "@/lib/activity-tracker"
import { trackEvent } from "@/lib/analytics/track-event"
import { getIngredients, ensureIngredientsLoaded } from "@/lib/storage/ingredients"
import { takePendingImport, buildImportedRows } from "@/lib/recipe-import/pending-import"
import { finishOnboardingFromRecipe, readOnboardingActive, matchesWelcomeScope } from "@/lib/onboarding"
import { highlightMissingField } from "@/lib/field-highlight"
import { stopSyncingCopy, syncMigratedCopies } from "@/lib/subrecipe/migration"
import { hasActiveMembership } from "@/lib/plan-access"
import { getBusinessById, getEffectivePricingDefaults, setEffectivePricingDefaults } from "@/lib/storage/businesses"
import {
  calculateTotalMonthlyExpenses, fixedCostPerPlateOf,
  DEFAULT_PRICING_METHOD,
  LEGACY_PRICING_METHOD,
  DEFAULT_TARGET_FOOD_COST_PERCENT,
  type PricingMethod,
} from "@/types/business"
import { syncSubRecipeToIngredient } from "@/lib/subrecipe/core"
import { recalculateDependentsOfSubRecipe, requestSubRecipePricePrompt, subRecipePriceModeOf, type SubRecipePriceMode } from "@/lib/recalculate"
import { linesToShow } from "@/lib/recipe-lines"
import { logPriceRuleChanges } from "@/lib/services/activity-log"
import type { BeverageMode, Recipe, RecipeBeverage, RecipeIngredient } from "@/types/recipe"
import { classifications, recipeSteps, SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import { SubrecipeTip } from "@/components/subrecipe-tip"
import type { Ingredient } from "@/types/ingredient"
import { unitAbbreviations } from "@/types/ingredient"
import { NumericInput } from "@/components/ui/numeric-input"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog"
import { formatCurrency, formatUnitPrice, getCurrentCurrencyCode } from "@/lib/currency"
import { useCanSeeCosts } from "@/components/cost-gate"
import { roundSalePrice, roundUpToStep } from "@/lib/price-rounding"
import { coverCommission, foodCostBasePrice, taxIncludedIn } from "@/lib/food-cost-pricing"
import { normalizeUploadedPhoto } from "@/lib/pdf/pdf-image"
import { RecipePhoto } from "./recipe-photo"
import {
  BAR_CLASSIFICATIONS,
  BAR_KIND_MENU_STEP,
  BEVERAGE_COST_TARGET_RANGE,
  DEFAULT_BEVERAGE_COST_TARGET,
  beverageModeOf,
  getBarKind,
  getBarKindForIngredientCategory,
  isBarClassification,
  isBeverageRecipe,
  formatServingAmount,
  servingUnitFor,
  preparedVolume,
} from "@/lib/beverage"
import { BeverageServiceCard, BeverageSourceCard, RecipeKindPicker, type RecipeKind } from "./beverage-sections"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { logActivity } from "@/lib/services/activity-log"
import { useLanguage } from "@/contexts/language-context"
import { getClassificationLabel } from "@/lib/classification-labels"
import { getRecipeStepLabel } from "@/lib/recipe-step-labels"
import { getYieldUnitLabel, getCategoryLabel } from "@/lib/ingredient-labels"
import {
  loadRecipeDraft,
  saveRecipeDraftLocal,
  saveRecipeDraftRemote,
  clearRecipeDraft,
  isRecipeDraftMeaningful,
  type RecipeDraft,
} from "@/lib/storage/recipe-draft"
import { ActionHint } from "@/components/action-hint"
import { journeyControlsTours, readJourney, signalJourney } from "@/lib/journey"
import { formatDateTime } from "@/lib/date-format"
import { refreshSnapshotLines, scaleLineQuantity, scaleRecipeLine } from "@/lib/pax-scaling"
import { safeScaleMultiplier, recipeMeasuredYield, isDiscreteYield, scaleTargetDecimals, scaleTargetError } from "@/lib/yield-units"
import { compactRecipeQuantity } from "@/lib/recipe-quantity"
import { independentScaledRecipe, scaledRecipeCopyName } from "@/lib/recipe-scale-copy"
import { distinguishLabel, repeatedNames } from "@/lib/ingredient-match"

interface TechnicalSheetProps {
  mode: "new" | "view" | "edit"
  recipeId?: string
  businessId?: string
  // Pedido explícito: exportar el PDF de cocina escalado al PAX sin tener que
  // guardar primero (guardar ahora sobrescribe el rendimiento base de forma
  // permanente, con confirmación — ver handleSaveRecipe/commitSaveRecipe más abajo).
  // El botón "Exportar PDF" vive en la página contenedora
  // (app/ficha-tecnica/[id]/page.tsx), que no tiene acceso al estado interno de PAX
  // de este componente — este callback le avisa cuál es la versión escalada vigente
  // (o null si el PAX no está activo, para que use la receta guardada tal cual).
  onScaledPreviewChange?: (scaledRecipe: Recipe | null, baseYield?: number) => void
}

// Exportada (antes privada del componente) para poder cubrirla con una prueba
// unitaria directa. Regla original "un solo redondeo, en precio de venta unitario,
// hacia el 5 más alto" (ver CLAUDE.md, docs/04) — hoy es el caso HNL de
// lib/price-rounding.ts, que elige el escalón según la moneda (docs/136).
export function roundToNearestFive(value: number): number {
  return roundUpToStep(value, 5)
}

// BUG CORREGIDO: el blur de precio/ganancia personalizados solo limpiaba el campo si
// quedaba vacío o no era un número — nunca si era negativo — y de todas formas no era
// el único camino: el guardado real (más abajo) parsea el input directo, sin pasar por
// el blur, así que escribir "-50" y hacer clic en Guardar sin que el campo perdiera
// foco lo guardaba igual. Este helper es el único punto real donde se decide el valor
// que se guarda en la receta.
function parsePositiveOrUndefined(input: string): number | undefined {
  if (input === "") return undefined
  const parsed = Number.parseFloat(input)
  if (isNaN(parsed) || parsed < 0) return undefined
  return parsed
}

// Receta en blanco — estado inicial del formulario, y también a lo que vuelve el botón
// "Limpiar ficha" (docs/131).
function createEmptyRecipe(recipeId: string | undefined, businessId: string): Recipe {
  const now = Date.now()
  return {
    id: recipeId || `recipe-${now}`,
    name: "",
    classification: "",
    plate: "",
    servings: 1,
    yieldAmount: 0,
    // Por defecto la receta rinde en unidades (pedido del dueño, docs/320). Antes era «g».
    yieldUnit: "un",
    ingredients: [
      {
        id: `ing-${now}`,
        ingredientId: null,
        name: "",
        category: "",
        quantity: 0,
        unit: "",
        measure: "",
        cost: 0,
        unitCost: 0,
        costPerMeasure: 0,
        extension: 0,
      },
    ],
    procedure: [""],
    totalCost: 0,
    costPerServing: 0,
    businessId,
    metadata: {
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      version: 1,
    },
  }
}

/** Si la persona dejó plegado el cálculo del precio de venta (docs/360). Sin guardar: abierto. */
export const PRICING_OPEN_KEY = "gm_ficha_pricing_open"

export function TechnicalSheet({ mode, recipeId, businessId = "main", onScaledPreviewChange }: TechnicalSheetProps) {
  const router = useRouter()
  const { toast } = useToast()
  const { language, t } = useLanguage()
  const { user } = useAuth()
  const [isEditMode, setIsEditMode] = useState(mode === "new" || mode === "edit")

  // El botón "Editar" en la página de ver receta navega a la misma ruta con
  // ?mode=edit — no remonta este componente, así que isEditMode debe re-derivarse
  // del prop `mode` cada vez que cambia, o el formulario se queda en modo lectura
  // aunque la URL ya diga "edit" (bug reportado: "el botón editar no hace nada").
  useEffect(() => {
    setIsEditMode(mode === "new" || mode === "edit")
  }, [mode])
  const [availableIngredients, setAvailableIngredients] = useState<Ingredient[]>([])
  const repeatedIngredientNames = useMemo(() => repeatedNames(availableIngredients), [availableIngredients])
  const [openPopovers, setOpenPopovers] = useState<Record<number, boolean>>({})
  const [showPriceSettings, setShowPriceSettings] = useState(false)
  const [showCalculationInfo, setShowCalculationInfo] = useState(false)
  // «Cálculo del precio de venta», plegable (pedido del dueño, docs/360): empieza abierta (es lo
  // principal de la Ficha y el tutorial guiado señala controles de adentro), recuerda si la
  // persona la pliega y se abre sola mientras el recorrido guiado está activo.
  const [pricingOpen, setPricingOpen] = useState(true)
  useEffect(() => {
    try {
      const journey = readJourney()
      const journeyActive = journey !== null && journeyControlsTours(journey)
      setPricingOpen(journeyActive || localStorage.getItem(PRICING_OPEN_KEY) !== "0")
    } catch {
      /* sin almacenamiento: abierta */
    }
  }, [])
  const togglePricing = () => {
    const next = !pricingOpen
    setPricingOpen(next)
    try {
      localStorage.setItem(PRICING_OPEN_KEY, next ? "1" : "0")
    } catch {
      /* sin almacenamiento: solo por esta vez */
    }
  }
  const quantityInputRefs = useRef<Record<number, HTMLInputElement | null>>({})

  const [recipe, setRecipe] = useState<Recipe>(() => createEmptyRecipe(recipeId, businessId))
  // Costos, márgenes y precios de compra solo para quien puede verlos (docs/304).
  const seeCosts = useCanSeeCosts()
  // Sin «Ver costos» (docs/381): ingredientes, cantidades y rendimiento son de solo lectura (cambian el costo,
  // que esta persona no recibe); el servidor los conserva aunque llegaran cambiados.
  const linesEditable = isEditMode && seeCosts

  const [paxModifier, setPaxModifier] = useState<number>(0)
  // Confirmación explícita al guardar con el modificador de PAX activo — antes,
  // guardar en ese estado sobrescribía el rendimiento base de la receta en
  // silencio, sin que el usuario supiera que dejó de ser el tamaño "real" del
  // plato hasta que notara el botón "Restaurar receta original". Ahora el guardado
  // solo procede tras confirmar este diálogo; cancelar no guarda nada.
  const [showPaxSaveConfirm, setShowPaxSaveConfirm] = useState(false)
  const [scaledCopyName, setScaledCopyName] = useState("")
  const copyIdRef = useRef<string | null>(null)
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const [contributionMargin, setContributionMargin] = useState<number>(DEFAULT_PRICING_PERCENTAGES.contributionMargin)
  const [publicServices, setPublicServices] = useState<number>(DEFAULT_PRICING_PERCENTAGES.publicServices)
  const [marketing, setMarketing] = useState<number>(DEFAULT_PRICING_PERCENTAGES.marketing)
  const [operationalCosts, setOperationalCosts] = useState<number>(DEFAULT_PRICING_PERCENTAGES.operationalCosts)
  const [laborCosts, setLaborCosts] = useState<number>(DEFAULT_PRICING_PERCENTAGES.laborCosts)
  const [isvInput, setIsv] = useState<number>(DEFAULT_PRICING_PERCENTAGES.isv)
  // Impuesto sobre el precio (docs/437, lib/recipe-tax.ts): una receta nueva de un negocio que cobra
  // impuesto lo lleva sobre el precio; una guardada conserva su regla hasta que la persona acepte.
  const taxProfile = useTaxProfile(businessId)
  const [savedTaxMode, setSavedTaxMode] = useState<RecipeTaxMode | undefined>(undefined)
  const [taxCategoryId, setTaxCategoryId] = useState<string | undefined>(undefined)
  const chargesTax = !!taxProfile?.chargesTax
  const isSubRecipeSheet = recipe.classification === SUBRECIPE_CLASSIFICATION
  const profileTaxMode: RecipeTaxMode | undefined = savedTaxMode ?? (mode === "new" && chargesTax ? (taxProfile?.pricesIncludeTax ? "included" : "added") : undefined)
  // Una subreceta no se vende sola: sin impuesto de venta.
  const taxMode = isSubRecipeSheet ? undefined : profileTaxMode
  const taxCategory = taxProfile ? taxCategoryOf(taxProfile, { classification: recipe.classification, taxCategoryId }) : undefined
  const isv = !profileTaxMode
    ? isvInput
    : isSubRecipeSheet || (taxProfile && !chargesTax)
      ? 0
      : taxCategory
        ? percentAt(taxCategory, toIsoDate(new Date()))
        : isvInput
  // Los seis rubros juntos, para la pantalla de porcentajes (docs/226).
  const percentages: PricingPercentages = useMemo(
    () => ({ publicServices, marketing, operationalCosts, laborCosts, isv: taxMode ? 0 : isv, contributionMargin }),
    [publicServices, marketing, operationalCosts, laborCosts, isv, taxMode, contributionMargin],
  )
  const applyPercentages = useCallback((p: PricingPercentages) => {
    setPublicServices(p.publicServices)
    setMarketing(p.marketing)
    setOperationalCosts(p.operationalCosts)
    setLaborCosts(p.laborCosts)
    setIsv(p.isv)
    setContributionMargin(p.contributionMargin)
  }, [])
  const setPercentage = useCallback((key: PricingPercentageKey, value: number) => {
    const setters: Record<PricingPercentageKey, (v: number) => void> = {
      publicServices: setPublicServices,
      marketing: setMarketing,
      operationalCosts: setOperationalCosts,
      laborCosts: setLaborCosts,
      isv: setIsv,
      contributionMargin: setContributionMargin,
    }
    setters[key](value)
  }, [])
  // Se vuelve a leer al abrir la pantalla (otro miembro pudo cambiar los predeterminados).
  const [defaultPercentages, setDefaultPercentages] = useState<PricingPercentages>(DEFAULT_PRICING_PERCENTAGES)
  const [customUnitProfitInput, setCustomUnitProfitInput] = useState<string>("")
  const [customPriceInput, setCustomPriceInput] = useState<string>("")
  const [pricingMethod, setPricingMethod] = useState<PricingMethod>(DEFAULT_PRICING_METHOD)
  const [targetFoodCostPercent, setTargetFoodCostPercent] = useState<number>(DEFAULT_TARGET_FOOD_COST_PERCENT)
  // Comisión de delivery/tarjeta en % del precio de venta (docs/137). 0 = sin comisión.
  const [salesCommissionPercent, setSalesCommissionPercent] = useState<number>(0)
  // Solo subrecetas (docs/164): qué hacer con su precio de venta escrito a mano cuando la
  // cascada de costos lo deja corto. Aquí se cambia o se desmarca «Recordar mi elección».
  const [subRecipePriceUpdate, setSubRecipePriceUpdate] = useState<SubRecipePriceMode>("ask")
  // Moneda vigente: define el escalón de redondeo del precio sugerido (lib/price-rounding.ts).
  // Se escucha el evento de Configuración para que el precio se re-redondee al cambiar de moneda.
  const [currencyCode, setCurrencyCode] = useState<string>("HNL")
  useEffect(() => {
    setCurrencyCode(getCurrentCurrencyCode())
    const onCurrencyChange = () => setCurrencyCode(getCurrentCurrencyCode())
    window.addEventListener("currencyChanged", onCurrencyChange)
    return () => window.removeEventListener("currencyChanged", onCurrencyChange)
  }, [])

  // ─── Borrador automático de receta nueva (docs/131, lib/storage/recipe-draft.ts) ───
  // Solo en mode "new". draftReadyRef evita que el autoguardado pise el borrador con
  // el formulario en blanco antes de haber intentado restaurarlo; draftDisabledRef lo
  // apaga justo después de guardar la receta de verdad (para no re-crear el borrador
  // que se acaba de borrar mientras se navega a /mis-recetas).
  const isNewRecipe = mode === "new"
  // Llegó desde la bienvenida (paso 2): junto a «Guardar receta» se recuerda guardar para seguir (docs/413).
  const [fromWelcome, setFromWelcome] = useState(false)
  useEffect(() => setFromWelcome(readOnboardingActive() === 2), [])
  const userId = user?.id
  const draftReadyRef = useRef(false)
  const draftDisabledRef = useRef(false)
  const draftBusinessRef = useRef<string | null>(null)
  // Negocio en el que se aplicó una receta importada: si el efecto vuelve a correr
  // (p. ej. llega userId), el borrador viejo no debe pisar la importación.
  const importAppliedForRef = useRef<string | null>(null)
  const [restoredDraftAt, setRestoredDraftAt] = useState<string | null>(null)
  const [showClearConfirm, setShowClearConfirm] = useState(false)

  const applyDraft = useCallback(
    (draft: RecipeDraft) => {
      const p = draft.pricing
      setRecipe({ ...draft.recipe, businessId })
      setContributionMargin(p.contributionMargin)
      setPublicServices(p.publicServices)
      setMarketing(p.marketing)
      setOperationalCosts(p.operationalCosts)
      setLaborCosts(p.laborCosts)
      setIsv(p.isv)
      setSavedTaxMode(p.taxMode)
      setTaxCategoryId(p.taxCategoryId)
      setCustomUnitProfitInput(p.customUnitProfitInput || "")
      setCustomPriceInput(p.customPriceInput || "")
      setPaxModifier(p.paxModifier || 0)
      if (p.pricingMethod) setPricingMethod(p.pricingMethod)
      if (p.targetFoodCostPercent) setTargetFoodCostPercent(p.targetFoodCostPercent)
      setSalesCommissionPercent(p.salesCommissionPercent || 0)
      setRestoredDraftAt(draft.savedAt)
    },
    [businessId],
  )

  useEffect(() => {
    let cancelled = false
    draftReadyRef.current = false
    setPaxModifier(0)
    ;(async () => {
      await Promise.all([ensureIngredientsLoaded(businessId), ensureRecipesLoaded(businessId)])
      if (cancelled) return
      loadTechnicalSheetData()
      // Receta importada desde texto/archivo/foto (docs/145, components/recipe-import-dialog.tsx):
      // gana sobre el borrador porque la persona acaba de pedirla.
      if (!isNewRecipe) importAppliedForRef.current = null
      const pendingImport = isNewRecipe ? takePendingImport(businessId) : null
      if (pendingImport) {
        importAppliedForRef.current = businessId
        draftBusinessRef.current = businessId
        const empty = createEmptyRecipe(undefined, businessId)
        const rows = buildImportedRows(pendingImport.ingredients, getIngredients(businessId))
        setRecipe({
          ...empty,
          name: pendingImport.name,
          servings: pendingImport.servings || 1,
          yieldAmount: pendingImport.yieldAmount || 0,
          yieldUnit: pendingImport.yieldUnit || empty.yieldUnit,
          procedure: pendingImport.procedure.length ? pendingImport.procedure : [""],
          observations: pendingImport.observations,
          ingredients: [...rows, ...empty.ingredients],
          metadata: pendingImport.origin ? { ...empty.metadata, importedFrom: pendingImport.origin } : empty.metadata,
        })
        toast({ title: t("recipe_import_applied_title"), description: t("recipe_import_applied_desc") })
      } else if (isNewRecipe && userId && importAppliedForRef.current !== businessId) {
        const draft = await loadRecipeDraft(userId, businessId)
        if (cancelled) return
        if (draft && isRecipeDraftMeaningful(draft.recipe)) {
          applyDraft(draft)
        } else if (draftBusinessRef.current !== null && draftBusinessRef.current !== businessId) {
          // Cambió de negocio sin salir de la página: no arrastrar la receta del otro
          // negocio (terminaría guardada como borrador de este).
          setRecipe(createEmptyRecipe(undefined, businessId))
          setRestoredDraftAt(null)
        }
        draftBusinessRef.current = businessId
      }
      draftReadyRef.current = true
    })()
    return () => {
      cancelled = true
    }
  }, [recipeId, mode, businessId, userId])

  const buildDraft = useCallback(
    (): RecipeDraft => ({
      recipe,
      pricing: {
        contributionMargin,
        publicServices,
        marketing,
        operationalCosts,
        laborCosts,
        isv,
        taxMode: savedTaxMode,
        taxCategoryId,
        customUnitProfitInput,
        customPriceInput,
        paxModifier,
        pricingMethod,
        targetFoodCostPercent,
        salesCommissionPercent,
      },
      savedAt: new Date().toISOString(),
    }),
    [
      recipe,
      contributionMargin,
      publicServices,
      marketing,
      operationalCosts,
      laborCosts,
      isv,
      savedTaxMode,
      taxCategoryId,
      customUnitProfitInput,
      customPriceInput,
      paxModifier,
      pricingMethod,
      targetFoodCostPercent,
      salesCommissionPercent,
    ],
  )

  // Siempre apunta al borrador vigente — lo usan el guardado al salir de la página y
  // al desmontar, que no pueden depender de un closure viejo.
  const latestDraftRef = useRef<() => RecipeDraft>(buildDraft)
  latestDraftRef.current = buildDraft

  // Autoguardado: copia local casi inmediata (0.8 s) y copia del servidor espaciada (4 s)
  // para no mandar un upsert por cada tecla.
  useEffect(() => {
    if (!isNewRecipe || !userId || !draftReadyRef.current || draftDisabledRef.current) return
    if (!isRecipeDraftMeaningful(recipe)) return
    const localTimer = setTimeout(() => saveRecipeDraftLocal(userId, businessId, buildDraft()), 800)
    const remoteTimer = setTimeout(() => saveRecipeDraftRemote(userId, businessId, buildDraft()), 4000)
    return () => {
      clearTimeout(localTimer)
      clearTimeout(remoteTimer)
    }
  }, [isNewRecipe, userId, businessId, recipe, buildDraft])

  // Salida "brusca" (cerrar pestaña, recargar, cambiar de app en el celular) o
  // navegar a otro módulo: se guarda lo último al instante, sin esperar el debounce.
  useEffect(() => {
    if (!isNewRecipe || !userId) return
    const flush = () => {
      if (!draftReadyRef.current || draftDisabledRef.current) return
      const draft = latestDraftRef.current()
      if (!isRecipeDraftMeaningful(draft.recipe)) return
      saveRecipeDraftLocal(userId, businessId, draft)
      void saveRecipeDraftRemote(userId, businessId, draft)
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush()
    }
    window.addEventListener("pagehide", flush)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("pagehide", flush)
      document.removeEventListener("visibilitychange", onVisibility)
      flush()
    }
  }, [isNewRecipe, userId, businessId])

  const handleClearSheet = useCallback(async () => {
    setShowClearConfirm(false)
    const pricingDefaults = getEffectivePricingDefaults(businessId)
    setRecipe(createEmptyRecipe(undefined, businessId))
    applyPercentages(getDefaultPricingPercentages(businessId))
    setCustomUnitProfitInput("")
    setCustomPriceInput("")
    setPaxModifier(0)
    setPricingMethod(pricingDefaults.pricingMethod || DEFAULT_PRICING_METHOD)
    setTargetFoodCostPercent(pricingDefaults.targetFoodCostPercent || DEFAULT_TARGET_FOOD_COST_PERCENT)
    setSalesCommissionPercent(0)
    setSavedTaxMode(undefined)
    setTaxCategoryId(undefined)
    setSubRecipePriceUpdate("ask")
    setOpenPopovers({})
    setRestoredDraftAt(null)
    if (userId) await clearRecipeDraft(userId, businessId)
    toast({ title: t("ficha_tecnica_toast_cleared_title"), description: t("ficha_tecnica_toast_cleared_desc") })
  }, [businessId, userId, toast, t])

  function loadTechnicalSheetData() {
    const ingredients = getIngredients(businessId)
    setAvailableIngredients(ingredients)

    // Método de costeo: el que ya tenga guardado ESTA receta manda; si es una receta
    // nueva, se parte del método por defecto configurado en el negocio (con fallback
    // a DEFAULT_PRICING_METHOD si el negocio tampoco lo definió — ver types/business.ts).
    // getEffectivePricingDefaults funciona igual para "main" (el workspace por defecto,
    // que nunca tiene una fila real en getAllBusinesses()) y para negocios reales — ver
    // lib/storage/businesses.ts.
    const pricingDefaults = getEffectivePricingDefaults(businessId)

    if (recipeId && (mode === "view" || mode === "edit")) {
      const existingRecipe = getRecipeById(recipeId, businessId)
      if (existingRecipe) {
        // "Procedimiento y Observaciones" es un solo campo (recipe.procedure) — antes eran
        // dos arreglos separados; para no perder texto ya guardado en recetas de esa etapa
        // anterior, se agrega lo que hubiera en "observations" al final del procedimiento la
        // primera vez que se abre esa receta. Si la receta no tiene ninguna línea todavía,
        // se deja una vacía para que el editor siempre tenga dónde escribir.
        const mergedProcedure = [
          ...(existingRecipe.procedure || []),
          ...(existingRecipe.observations || []),
        ].filter((line) => line.trim() !== "")
        setRecipe({
          ...existingRecipe,
          // Cada línea al precio actual de su insumo (docs/384): las recetas que la cascada
          // recalculó antes de esa corrección guardaron el total nuevo con líneas viejas.
          ingredients: linesToShow(existingRecipe, new Map(ingredients.map((i) => [i.id, i]))),
          // docs/352 (el dueño volvió a «Subreceta» como clasificación): una receta marcada como
          // subreceta con la casilla de docs/350 se muestra con la clasificación «Subreceta».
          ...(existingRecipe.isSubRecipe && existingRecipe.classification !== SUBRECIPE_CLASSIFICATION ? { classification: SUBRECIPE_CLASSIFICATION } : {}),
          procedure: mergedProcedure.length > 0 ? mergedProcedure : [""],
          observations: undefined,
        })
        // BUG CORREGIDO (docs/187): con `||` un rubro guardado en 0 % volvía al valor por
        // defecto al reabrir la receta (y cambiaba el precio). `??` solo usa el defecto
        // cuando el rubro no existe (recetas viejas).
        setContributionMargin(existingRecipe.contributionMargin ?? DEFAULT_PRICING_PERCENTAGES.contributionMargin)
        setPublicServices(existingRecipe.publicServices ?? DEFAULT_PRICING_PERCENTAGES.publicServices)
        setMarketing(existingRecipe.marketing ?? DEFAULT_PRICING_PERCENTAGES.marketing)
        setOperationalCosts(existingRecipe.operationalCosts ?? DEFAULT_PRICING_PERCENTAGES.operationalCosts)
        setLaborCosts(existingRecipe.laborCosts ?? DEFAULT_PRICING_PERCENTAGES.laborCosts)
        setIsv(existingRecipe.isv || 0)
        setSavedTaxMode(existingRecipe.taxMode)
        setTaxCategoryId(existingRecipe.taxCategoryId)
        setPricingMethod(existingRecipe.pricingMethod || LEGACY_PRICING_METHOD)
        setTargetFoodCostPercent(
          existingRecipe.targetFoodCostPercent ||
            pricingDefaults.targetFoodCostPercent ||
            DEFAULT_TARGET_FOOD_COST_PERCENT,
        )
        setSalesCommissionPercent(existingRecipe.salesCommissionPercent || 0)
        setSubRecipePriceUpdate(subRecipePriceModeOf(existingRecipe))
        if (existingRecipe.customUnitProfit !== undefined && existingRecipe.customUnitProfit !== null) {
          setCustomUnitProfitInput(existingRecipe.customUnitProfit.toString())
        }
        if (existingRecipe.customUnitPrice !== undefined && existingRecipe.customUnitPrice !== null) {
          setCustomPriceInput(existingRecipe.customUnitPrice.toString())
        }
      }
    } else {
      setPricingMethod(pricingDefaults.pricingMethod || DEFAULT_PRICING_METHOD)
      setTargetFoodCostPercent(pricingDefaults.targetFoodCostPercent || DEFAULT_TARGET_FOOD_COST_PERCENT)
      // Receta nueva: empieza con los porcentajes predeterminados del negocio (docs/226).
      applyPercentages(getDefaultPricingPercentages(businessId))
    }
  }

  // Elegir un método de costeo aquí lo vuelve el default del negocio de inmediato (no
  // solo al guardar esta receta) — pedido explícito: "al seleccionar un metodo ese se
  // vuelva el default para todas las recetas". Las recetas que ya tengan su propio
  // pricingMethod guardado explícitamente no se tocan (ver el fallback en el useEffect
  // de arriba: receta propia -> default del negocio -> default global); esto solo
  // cambia qué default heredan las recetas que nunca lo sobreescribieron.
  // Receta de barra (clasificación "Barra - …", docs/136): su método y su pour cost
  // objetivo son de ESTA receta — nunca se vuelven el default del negocio, que es el de
  // los platos (un 20 % de un trago no debe convertirse en el food cost de la cocina).
  const barKind = getBarKind(recipe.classification)
  const isBarRecipe = barKind !== null
  // Ficha Técnica de Bebidas (docs/272): mismo motor, otro formulario. «Por medida» y «Por
  // envase» arman una sola línea desde un ingrediente (BeverageSourceCard) en lugar de la
  // tabla de ingredientes; «Preparada» usa la tabla de siempre más los datos de servicio.
  const recipeKind: RecipeKind = isBeverageRecipe(recipe) ? "drink" : "food"
  const bevMode = beverageModeOf(recipe)
  const isServedDrink = bevMode === "measure" || bevMode === "package"
  // Líneas de la bebida preparada, guardadas al pasar a «por medida/envase» y devueltas al volver.
  const preparedLinesRef = useRef<RecipeIngredient[] | null>(null)
  const preparedYieldRef = useRef<Pick<Recipe, "yieldAmount" | "yieldUnit" | "servings"> | null>(null)

  const handlePricingMethodChange = useCallback(
    (value: PricingMethod) => {
      setPricingMethod(value)
      if (isBarRecipe) return
      setEffectivePricingDefaults(businessId, { pricingMethod: value })
      toast({
        title: t("ficha_tecnica_toast_pricing_method_updated_title"),
        description: t("ficha_tecnica_toast_pricing_method_updated_desc"),
      })
    },
    [businessId, toast, t, isBarRecipe],
  )

  const handleTargetFoodCostPercentChange = useCallback(
    (value: number) => {
      setTargetFoodCostPercent(value)
      if (isBarRecipe) return
      setEffectivePricingDefaults(businessId, { targetFoodCostPercent: value })
    },
    [businessId, isBarRecipe],
  )

  // Al elegir una clasificación de barra, el precio pasa a calcularse con pour cost
  // (costo ÷ % objetivo típico de ese tipo de bebida): el método de seis rubros suma
  // mano de obra y operación como en un plato y deja el trago con ~50 % de costo. Al
  // volver a una clasificación de cocina, se recuperan los defaults del negocio. Solo
  // corre cuando el usuario cambia la clasificación, nunca al abrir una receta guardada.
  const handleClassificationChange = useCallback(
    (value: string) => {
      const previousKind = getBarKind(recipe.classification)
      const nextKind = getBarKind(value)
      setPaxModifier(0)
      setRecipe((prev) => {
        if (value === SUBRECIPE_CLASSIFICATION && prev.classification !== value && isDiscreteYield(prev.yieldUnit))
          return { ...prev, classification: value, yieldUnit: "g", yieldAmount: 0 }
        if (prev.classification === SUBRECIPE_CLASSIFICATION && value !== prev.classification && !isDiscreteYield(prev.yieldUnit))
          return { ...prev, classification: value, yieldUnit: "un", yieldAmount: 0 }
        return { ...prev, classification: value }
      })
      if (nextKind && nextKind !== previousKind) {
        // Un trago se rinde en porciones: si la ficha sigue con la unidad por defecto («un», docs/320)
        // o con «g» (fichas de antes), pasa a porciones.
        setRecipe((prev) => isDiscreteYield(prev.yieldUnit) ? { ...prev, yieldUnit: "un" } : prev)
        const target = DEFAULT_BEVERAGE_COST_TARGET[nextKind]
        setPricingMethod("food_cost")
        setTargetFoodCostPercent(target)
        toast({
          title: t("ficha_tecnica_toast_bar_pricing_title"),
          description: t("ficha_tecnica_toast_bar_pricing_desc").replace("{percent}", String(target)),
        })
      } else if (!nextKind && previousKind) {
        const pricingDefaults = getEffectivePricingDefaults(businessId)
        setPricingMethod(pricingDefaults.pricingMethod || DEFAULT_PRICING_METHOD)
        setTargetFoodCostPercent(pricingDefaults.targetFoodCostPercent || DEFAULT_TARGET_FOOD_COST_PERCENT)
      }
    },
    [recipe.classification, businessId, toast, t],
  )

  const emptyLine = (): RecipeIngredient => ({
    id: `ing-${Date.now()}`,
    ingredientId: null,
    name: "",
    category: "",
    quantity: 0,
    unit: "",
    measure: "",
    cost: 0,
    unitCost: 0,
    costPerMeasure: 0,
    extension: 0,
  })

  const handleKindChange = useCallback(
    (next: RecipeKind) => {
      if (next === recipeKind) return
      setPaxModifier(0)
      if (next === "drink") {
        setRecipe((prev) => ({ ...prev, beverage: { ...(prev.beverage ?? {}), mode: prev.beverage?.mode ?? "prepared" } }))
        if (!isBarClassification(recipe.classification) && recipe.classification !== SUBRECIPE_CLASSIFICATION) {
          handleClassificationChange(BAR_CLASSIFICATIONS.cocktails)
        }
        return
      }
      setRecipe((prev) => {
        const { beverage: _drop, ...rest } = prev
        const restoreLines = prev.beverage && prev.beverage.mode !== "prepared" ? preparedLinesRef.current ?? [emptyLine()] : prev.ingredients
        return { ...(rest as Recipe), ingredients: restoreLines, ...(prev.beverage && prev.beverage.mode !== "prepared" ? preparedYieldRef.current ?? { yieldAmount: 0, yieldUnit: "un", servings: 1 } : {}) }
      })
      if (isBarClassification(recipe.classification)) handleClassificationChange("")
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recipeKind, recipe.classification, handleClassificationChange],
  )

  const handleBeverageModeChange = useCallback(
    (next: BeverageMode) => {
      setPaxModifier(0)
      setRecipe((prev) => {
        const wasServed = prev.beverage?.mode === "measure" || prev.beverage?.mode === "package"
        const served = next !== "prepared"
        let ingredients = prev.ingredients
        if (served && !wasServed) {
          preparedLinesRef.current = prev.ingredients
          preparedYieldRef.current = { yieldAmount: prev.yieldAmount, yieldUnit: prev.yieldUnit, servings: prev.servings }
          ingredients = []
        } else if (!served && wasServed) {
          ingredients = preparedLinesRef.current ?? [emptyLine()]
        } else if (served && wasServed) {
          ingredients = [] // otra modalidad: se vuelve a elegir el producto
        }
        const beverage: RecipeBeverage = served
          ? { ...(prev.beverage ?? {}), mode: next, sourceIngredientId: wasServed ? prev.beverage?.sourceIngredientId ?? null : null, servingMl: null }
          : { ...(prev.beverage ?? {}), mode: next, sourceIngredientId: null, servingMl: null }
        return { ...prev, beverage, ingredients, ...(served ? { yieldAmount: 1, yieldUnit: "porciones", servings: 1 } : wasServed ? preparedYieldRef.current ?? { yieldAmount: 0, yieldUnit: "un", servings: 1 } : {}) }
      })
      if (next !== "prepared" && recipe.classification === SUBRECIPE_CLASSIFICATION) handleClassificationChange(BAR_CLASSIFICATIONS.cocktails)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recipe.classification, handleClassificationChange],
  )

  // Por medida / por envase: la única línea sale del ingrediente y la medida elegidos.
  const handleBeverageSource = useCallback(
    (result: { line: RecipeIngredient; beverage: RecipeBeverage; ingredient: Ingredient } | null) => {
      if (!result) return
      setPaxModifier(0)
      const kind = getBarKindForIngredientCategory(result.ingredient.category)
      const servingLabel = result.beverage.servingMl
        ? formatServingAmount(result.beverage.servingMl, servingUnitFor(result.ingredient.unit))
        : t("bebidas_serving_package")
      setRecipe((prev) => ({
        ...prev,
        ingredients: [result.line],
        beverage: result.beverage,
        yieldAmount: 1,
        yieldUnit: "porciones",
        servings: 1,
        name: prev.name.trim() ? prev.name : `${result.ingredient.name} · ${servingLabel}`,
        plate: prev.plate || BAR_KIND_MENU_STEP[kind],
      }))
      if (!isBarClassification(recipe.classification)) handleClassificationChange(BAR_CLASSIFICATIONS[kind])
    },
    [recipe.classification, handleClassificationChange, t],
  )

  const calculations = useMemo(() => {
    // El modificador de PAX escala relativo al rendimiento actual de la receta
    // (campo "Rendimiento" = recipe.yieldAmount), no a recipe.servings — ese campo
    // no tiene ningún input en este formulario y se queda fijo en 1 (su default),
    // lo que hacía que el multiplicador siempre partiera de una base de 1 persona
    // en vez del rendimiento real ya declarado. Ver hallazgo: "modificador de PAX
    // no funciona" — daba números ~10x más altos de lo esperado.
    // docs/313: con el Rendimiento vacío, la base es el rendimiento calculado de los
    // ingredientes (antes `servings`, siempre 1: pedir 10 multiplicaba todo por 10). Un
    // objetivo incoherente (7.5 porciones, 0 o negativo) no escala: se avisa debajo del campo.
    const baseYield = recipeMeasuredYield(recipe)
    const paxMultiplier = safeScaleMultiplier(linesEditable && !isServedDrink ? paxModifier : 0, recipe.yieldUnit, baseYield)
    // Con PAX activo, el costo se calcula con las MISMAS cantidades redondeadas que se
    // guardan y salen en el PDF (lib/pax-scaling.ts, docs/189). Antes la pantalla usaba
    // costo × multiplicador sin redondear y el costo/precio cambiaba un poco al guardar.
    const productionCost = recipe.ingredients.reduce(
      (sum, ing) => sum + ((paxMultiplier !== 1 ? scaleRecipeLine(ing, paxMultiplier).extension : ing.extension) || 0),
      0,
    )

    // Cantidad de cada ingrediente ya escalada al pax objetivo, redondeada hacia arriba
    // (nunca quedarse corto en cocina) con un escalón según la unidad: 0.001 en kg/L/lb/gal,
    // 0.1 en g/ml/oz/unidad (lib/pax-scaling.ts).
    const scaledIngredientQuantities = recipe.ingredients.map((ing) =>
      scaleLineQuantity(ing.quantity, ing.unit, paxMultiplier),
    )

    // Rendimiento si el campo queda vacío (subrecetas): convertido a la unidad de la receta
    // (docs/307). Antes era la suma cruda: 500 g + 1 kg = 501.
    const yieldByWeight = fallbackYield(recipe.ingredients, recipe.yieldUnit)
    const effectiveYield = baseYield * paxMultiplier

    // Aviso de rendimiento absurdo (hallazgo de auditoría externa, ver docs/98, sección
    // 2.6: ej. "rendimiento 1 g con 200 huevos"). Deliberadamente NO se basa en
    // yieldByWeight (arriba) — esa suma mezcla cantidades de unidades distintas sin
    // convertir (gramos, kilogramos, unidades juntos), así que compararla contra el
    // rendimiento declarado daría falsos positivos constantes solo por qué unidad
    // eligió cada quien para cada ingrediente. En cambio, se compara el Rendimiento
    // declarado contra la cantidad de cualquier ingrediente medido en "unidad" (piezas
    // contables: huevos, latas, etc.) — la misma naturaleza de conteo que el ejemplo
    // real de la crítica, sin necesitar conversión de unidades. Es un aviso, nunca
    // bloquea guardar ni exportar.
    const maxUnitIngredientQuantity = recipe.ingredients.reduce(
      (max, ing) => (ing.unit === "unidad" && ing.quantity > max ? ing.quantity : max),
      0,
    )
    const yieldSanityWarning =
      isDiscreteYield(recipe.yieldUnit) && recipe.yieldAmount > 0 && maxUnitIngredientQuantity >= recipe.yieldAmount * 20

    const unitCost = effectiveYield > 0 ? productionCost / effectiveYield : 0

    const publicServicesAmount = productionCost * (publicServices / 100)
    const marketingAmount = productionCost * (marketing / 100)
    const operationalCostsAmount = productionCost * (operationalCosts / 100)
    const laborCostsAmount = productionCost * (laborCosts / 100)
    // Sobre el precio o como rubro del costo (docs/437): nunca las dos.
    const isvAmount = taxMode ? 0 : productionCost * (isv / 100)
    const taxed = { pricingMethod, isv, taxMode }
    const taxInPrice = taxPercentInPrice(taxed)
    const taxOnPrice = priceTaxPercent(taxed)
    const netProfitAmount = productionCost * (contributionMargin / 100)

    // Costo fijo del negocio, prorrateado a esta receta (documento 01, sección de rubros).
    // Se calcula igual que "costPerPlate" en la pantalla de negocio (gastos mensuales totales
    // ÷ platos mensuales estimados) y se inyecta automáticamente como un rubro más, sin que
    // el usuario tenga que escribirlo receta por receta. Si el negocio no tiene gastos
    // configurados, el rubro no aparece (fixedCostPerPlate queda en 0).
    const business = businessId ? getBusinessById(businessId) : null
    const fixedCostPerPlate = fixedCostPerPlateOf(business)
    const fixedCostAmount = fixedCostPerPlate * effectiveYield
    const fixedCostPercentage = productionCost > 0 ? (fixedCostAmount / productionCost) * 100 : 0

    // BUG CORREGIDO (ver 02-hallazgos-codigo-y-excel.md, sección "Resumen de costos"):
    // esta suma incluía "productionCost" además de los 6 rubros, y ese total se dividía
    // entre el rendimiento para obtener la ganancia unitaria. Eso duplicaba el costo
    // unitario dentro de la ganancia unitaria, porque más abajo "recommendedPrice" vuelve
    // a sumar unitCost por separado. El mismo bug existe en el Excel maestro original
    // (celda K26), documentado en el mismo archivo de hallazgos.
    // Además, este paso tenía un redondeo intermedio (roundToNearestFive) que contradice
    // la decisión confirmada: el único redondeo va en el precio de venta unitario, no aquí.
    // "calculatedSalePrice" ahora es solo la suma de los 6 rubros — coincide con el "Total"
    // que se muestra debajo de esa lista en la UI (antes ese Total no coincidía con la suma
    // de las filas que tenía arriba, porque incluía productionCost sin mostrarlo).
    const calculatedSalePrice =
      publicServicesAmount +
      marketingAmount +
      operationalCostsAmount +
      laborCostsAmount +
      isvAmount +
      netProfitAmount +
      fixedCostAmount

    const calculatedUnitProfit = effectiveYield > 0 ? calculatedSalePrice / effectiveYield : 0

    // BUG CORREGIDO: no validaba que la ganancia personalizada fuera >= 0 — un valor
    // negativo se colaba en gastrometricsPrice (más abajo) y de ahí al precio de venta
    // final guardado en la receta.
    const customValue = parsePositiveOrUndefined(customUnitProfitInput)
    const unitProfit = customValue !== undefined ? customValue : calculatedUnitProfit

    // Comisión sobre la venta (docs/137): la app de delivery o la tarjeta se queda un % del
    // PRECIO, así que el precio sube para que, después de pagarla, quede lo mismo que sin
    // comisión. En Food Cost el ISV va dentro del precio y la comisión también se le cobra
    // (docs/235): coverCommission de lib/food-cost-pricing.ts. Se limita a 90 %.
    const commissionFraction = Math.min(Math.max(salesCommissionPercent || 0, 0), 90) / 100

    // Método GastroMetrics (conservador): seis rubros sumados sobre el costo de producción.
    const gastrometricsPrice = roundSalePrice(coverCommission((unitCost + unitProfit) * (1 + taxInPrice / 100), salesCommissionPercent || 0, taxOnPrice), currencyCode)

    // Método Food Cost % (estándar de industria): Precio = Costo unitario / Food Cost % objetivo.
    // Ej. costo unitario L20, food cost objetivo 30% → precio = 20 / 0.30 = L66.67 → redondeado L70.
    // No usa los seis rubros — es un solo número, más simple pero menos granular.
    // Desde docs/156 el ISV también entra en este método, como impuesto SOBRE el precio
    // (costo ÷ % objetivo × (1 + ISV)): el precio sugerido ya lo incluye.
    const foodCostBase = foodCostBasePrice(unitCost, targetFoodCostPercent, taxInPrice)
    const foodCostPrice = foodCostBase > 0 ? roundSalePrice(coverCommission(foodCostBase, salesCommissionPercent || 0, taxOnPrice), currencyCode) : 0

    const recommendedPrice = pricingMethod === "food_cost" ? foodCostPrice : gastrometricsPrice

    // El precio de venta calculado es siempre una sugerencia — si el usuario escribió un
    // precio directamente, ese manda para todo lo que sigue (venta total, márgenes, etc.).
    // Si nunca lo toca, se usa el sugerido tal cual, sin que tenga que hacer nada.
    // BUG CORREGIDO: mismo caso que unitProfit arriba — un precio negativo escrito a
    // mano se colaba directo en totalSales/netProfit/margen de contribución.
    const customPriceValue = parsePositiveOrUndefined(customPriceInput)
    const finalPrice = customPriceValue !== undefined ? customPriceValue : recommendedPrice

    const totalSales = finalPrice * effectiveYield
    const commissionPerUnit = customerPaysFor(taxed, finalPrice) * commissionFraction
    const totalCommission = commissionPerUnit * effectiveYield

    // Food Cost %: el ISV va incluido en el precio y es del Estado, no del negocio — se
    // descuenta de la ganancia, y el margen y el "Costo %" se miden sobre la venta sin
    // impuesto (así el Costo % coincide con el objetivo). En GastroMetrics el ISV ya es
    // uno de los rubros sobre el costo y esto no cambia (decisión del dueño, docs/156).
    const foodCostIsvPerUnit = taxIncludedIn(finalPrice, taxInPrice)
    const totalFoodCostIsv = foodCostIsvPerUnit * effectiveYield
    const netSales = totalSales - totalFoodCostIsv

    // La comisión es un costo variable real: se descuenta de la ganancia y del margen.
    const totalNetProfit = totalSales - productionCost - totalCommission - totalFoodCostIsv

    const calculatedContributionMargin =
      netSales > 0 ? ((netSales - productionCost - totalCommission) / netSales) * 100 : 0

    // "Costo %" (food cost), Excel maestro H11 = H33/H10*100 (documento 01, sección 10).
    // No editable, solo informativo.
    const foodCostPercent = netSales > 0 ? (productionCost / netSales) * 100 : 0

    return {
      productionCost,
      baseYield,
      yieldByWeight,
      yieldAmount: effectiveYield,
      unitCost,
      calculatedUnitProfit,
      unitProfit,
      recommendedPrice,
      finalPrice,
      gastrometricsPrice,
      foodCostPrice,
      totalSales,
      netProfit: totalNetProfit,
      publicServicesAmount,
      marketingAmount,
      operationalCostsAmount,
      laborCostsAmount,
      isvAmount,
      netProfitAmount,
      calculatedContributionMargin,
      calculatedSalePrice, // Agregado para mostrar el total calculado
      fixedCostAmount,
      fixedCostPercentage,
      foodCostPercent,
      commissionPerUnit,
      foodCostIsvPerUnit,
      scaledIngredientQuantities,
      paxMultiplier,
      yieldSanityWarning,
    }
  }, [
    recipe.ingredients,
    recipe.yieldAmount,
    recipe.yieldUnit,
    linesEditable,
    isServedDrink,
    recipe.servings,
    contributionMargin,
    customUnitProfitInput,
    paxModifier,
    publicServices,
    marketing,
    operationalCosts,
    laborCosts,
    isv,
    taxMode,
    businessId,
    pricingMethod,
    targetFoodCostPercent,
    customPriceInput,
    currencyCode,
    salesCommissionPercent,
  ])

  const scaleActive = calculations.paxMultiplier !== 1
  const baseLinesEditable = linesEditable && !scaleActive
  const visibleYieldUnits = recipe.classification === SUBRECIPE_CLASSIFICATION
    ? [...new Set(["g", "ml", recipe.yieldUnit || "g"])]
    : [...new Set([recipe.yieldUnit || "un", "un"])]
  const unlinkedIngredientNames = useMemo(
    () => recipe.ingredients.filter((line) => !line.ingredientId && line.name?.trim()).map((line) => line.name.trim()),
    [recipe.ingredients],
  )

  useEffect(() => {
    setRecipe((prev) => ({
      ...prev,
      totalCost: calculations.productionCost,
      costPerServing: calculations.unitCost,
      unitPrice: calculations.finalPrice,
      totalPrice: calculations.totalSales,
      netProfit: calculations.netProfit,
      customUnitProfit: parsePositiveOrUndefined(customUnitProfitInput),
      customUnitPrice: parsePositiveOrUndefined(customPriceInput),
      contributionMargin,
      publicServices,
      marketing,
      operationalCosts,
      laborCosts,
      isv,
      taxMode,
      taxCategoryId: taxMode ? taxCategoryId : undefined,
    }))
  }, [
    calculations,
    contributionMargin,
    publicServices,
    marketing,
    operationalCosts,
    laborCosts,
    isv,
    taxMode,
    taxCategoryId,
    customUnitProfitInput,
    customPriceInput,
  ])

  // Avisa a la página contenedora cuál es la versión escalada por PAX vigente (o
  // null si el PAX no está activo) — así "Exportar PDF" puede usar las cantidades ya
  // escaladas SIN que el usuario tenga que guardar primero (guardar con PAX activo
  // sobrescribe el rendimiento base de forma permanente, ver commitSaveRecipe). Esta
  // es la vía "temporal, solo para hoy" que pedía el análisis original — la fórmula de
  // escalado es la misma que usa commitSaveRecipe, solo que acá nunca se persiste.
  useEffect(() => {
    if (!onScaledPreviewChange) return
    const paxIsActive = calculations.paxMultiplier !== 1
    if (!paxIsActive) {
      onScaledPreviewChange(null)
      return
    }
    const validIngredients = recipe.ingredients.filter((ing) => ing.ingredientId && ing.quantity > 0)
    const scaledIngredients = validIngredients.map((ing) => scaleRecipeLine(ing, calculations.paxMultiplier))
    // Costo y precio de la MISMA cuenta que muestra la pantalla (docs/237). Antes se mandaban
    // el costo total y el precio guardados sin escalar junto con el rendimiento escalado: el
    // PDF dividía el costo de 4 porciones entre 8 y el Food Cost salía a la mitad (y en 0 en
    // una receta todavía sin guardar).
    const scaledYield = calculations.yieldAmount
    onScaledPreviewChange({
      ...recipe,
      yieldAmount: scaledYield,
      servings: isDiscreteYield(recipe.yieldUnit) ? scaledYield : recipe.servings,
      ingredients: scaledIngredients,
      totalCost: calculations.productionCost,
      costPerServing: calculations.unitCost,
      unitPrice: calculations.finalPrice,
      totalPrice: calculations.finalPrice * scaledYield,
    }, calculations.baseYield)
  }, [
    onScaledPreviewChange,
    paxModifier,
    calculations.paxMultiplier,
    calculations.baseYield,
    calculations.yieldAmount,
    calculations.productionCost,
    calculations.unitCost,
    calculations.finalPrice,
    recipe,
  ])

  const handlePopoverOpenChange = useCallback((index: number, open: boolean) => {
    setOpenPopovers((prev) => ({
      ...prev,
      [index]: open,
    }))
  }, [])

  const handleFieldUpdate = useCallback((field: keyof Recipe, value: any) => {
    if (field === "yieldAmount" || field === "yieldUnit") setPaxModifier(0)
    setRecipe((prev) => ({
      ...prev,
      [field]: value,
      ...(field === "yieldUnit" && value !== prev.yieldUnit ? { yieldAmount: 0 } : {}),
    }))
  }, [])

  // Flujo de avance automático con Enter: Nombre -> Clasificación -> Paso ->
  // Rendimiento -> Modificador de PAX. Pedido explícito: "al hacer enter debe
  // moverse a la siguiente area interactable", excepto en el engranaje de
  // ajustes, la selección de ingredientes, y Procedimiento y Observaciones,
  // donde el usuario debe seguir controlando todo manualmente.
  const nameInputRef = useRef<HTMLInputElement>(null)
  const classificationTriggerRef = useRef<HTMLButtonElement>(null)
  const plateTriggerRef = useRef<HTMLButtonElement>(null)
  const yieldAmountInputRef = useRef<HTMLInputElement>(null)
  const paxModifierInputRef = useRef<HTMLInputElement>(null)
  // docs/313: objetivo de escalado incoherente (7.5 porciones, negativo, receta sin rendimiento).
  const paxTargetError = isServedDrink ? null : scaleTargetError(paxModifier, recipe.yieldUnit, calculations.baseYield)
  const [classificationOpen, setClassificationOpen] = useState(false)
  const [plateOpen, setPlateOpen] = useState(false)

  // Los Select de Radix devuelven el foco a su propio trigger como parte de su
  // animación de cierre (data-state=closed, ~150ms por la transición de shadcn/ui
  // en components/ui/select.tsx) — abrir el siguiente campo antes de que esa
  // animación termine pierde el foco de vuelta al trigger que se acaba de cerrar.
  // 200ms deja tiempo de sobra sin sentirse lento para quien está tipeando.
  const FOCUS_ADVANCE_DELAY_MS = 200

  const focusAndOpenClassification = useCallback(() => {
    setTimeout(() => {
      classificationTriggerRef.current?.focus()
      setClassificationOpen(true)
    }, FOCUS_ADVANCE_DELAY_MS)
  }, [])

  const focusAndOpenPlate = useCallback(() => {
    setTimeout(() => {
      plateTriggerRef.current?.focus()
      setPlateOpen(true)
    }, FOCUS_ADVANCE_DELAY_MS)
  }, [])

  const focusAndSelectYieldAmount = useCallback(() => {
    setTimeout(() => {
      yieldAmountInputRef.current?.focus()
      yieldAmountInputRef.current?.select()
    }, FOCUS_ADVANCE_DELAY_MS)
  }, [])

  const focusAndSelectPaxModifier = useCallback(() => {
    setTimeout(() => {
      paxModifierInputRef.current?.focus()
      paxModifierInputRef.current?.select()
    }, FOCUS_ADVANCE_DELAY_MS)
  }, [])

  const handleEnterAdvance = useCallback((next: () => void) => {
    return (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault()
        next()
      }
    }
  }, [])

  const updateIngredient = useCallback(
    (index: number, field: keyof RecipeIngredient, value: string | number) => {
      const newIngredients = [...recipe.ingredients]

      if (field === "ingredientId") {
        const selectedIngredient = availableIngredients.find((ing) => ing.id === value)
        if (selectedIngredient) {
          const measure = unitAbbreviations[selectedIngredient.unit] || selectedIngredient.unit

          newIngredients[index] = {
            ...newIngredients[index],
            ingredientId: selectedIngredient.id,
            name: selectedIngredient.name,
            category: selectedIngredient.category,
            measure: measure,
            unit: selectedIngredient.unit,
            unitCost: selectedIngredient.pricing.pricePerUnit,
            costPerMeasure: selectedIngredient.pricing.pricePerUnit,
            extension: newIngredients[index].quantity * selectedIngredient.pricing.pricePerUnit,
          }

          setOpenPopovers((prev) => ({ ...prev, [index]: false }))

          setTimeout(() => {
            const quantityInput = quantityInputRefs.current[index]
            if (quantityInput) {
              quantityInput.focus()
              quantityInput.select()
            }
          }, 100)
        }
      } else if (field === "quantity") {
        newIngredients[index] = {
          ...newIngredients[index],
          quantity: Number(value),
          extension: Number(value) * newIngredients[index].unitCost,
        }
      } else {
        newIngredients[index] = { ...newIngredients[index], [field]: value }
      }

      if (
        index === newIngredients.length - 1 &&
        newIngredients[index].ingredientId &&
        newIngredients[index].quantity > 0
      ) {
        newIngredients.push({
          id: `ing-${Date.now()}`,
          ingredientId: null,
          name: "",
          category: "",
          quantity: 0,
          unit: "",
          measure: "",
          cost: 0,
          unitCost: 0,
          costPerMeasure: 0,
          extension: 0,
        })
      }

      setRecipe((prev) => ({ ...prev, ingredients: newIngredients }))
    },
    [recipe.ingredients, availableIngredients],
  )

  const handleQuantityKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
      if (e.key === "Enter") {
        e.preventDefault()
        const newIngredients = [...recipe.ingredients]

        if (
          index === newIngredients.length - 1 &&
          newIngredients[index].ingredientId &&
          newIngredients[index].quantity > 0
        ) {
          newIngredients.push({
            id: `ing-${Date.now()}`,
            ingredientId: null,
            name: "",
            category: "",
            quantity: 0,
            unit: "",
            measure: "",
            cost: 0,
            unitCost: 0,
            costPerMeasure: 0,
            extension: 0,
          })
          setRecipe((prev) => ({ ...prev, ingredients: newIngredients }))
        }

        setTimeout(() => {
          setOpenPopovers((prev) => ({ ...prev, [index + 1]: true }))
        }, 100)
      }
    },
    [recipe.ingredients],
  )

  const addNewIngredient = useCallback(() => {
    setRecipe((prev) => ({
      ...prev,
      ingredients: [
        ...prev.ingredients,
        {
          id: `ing-${Date.now()}`,
          ingredientId: null,
          name: "",
          category: "",
          quantity: 0,
          unit: "",
          measure: "",
          cost: 0,
          unitCost: 0,
          costPerMeasure: 0,
          extension: 0,
        },
      ],
    }))
  }, [])

  const handleProcedureChange = useCallback((index: number, value: string) => {
    setRecipe((prev) => {
      const newProcedures = [...prev.procedure]
      newProcedures[index] = value
      return { ...prev, procedure: newProcedures }
    })
  }, [])

  const procedureInputRefs = useRef<Record<number, HTMLInputElement | null>>({})

  const handleProcedureKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key !== "Enter") return
    e.preventDefault()
    setRecipe((prev) => {
      const isLast = index === prev.procedure.length - 1
      const newProcedures = isLast ? [...prev.procedure, ""] : prev.procedure
      return { ...prev, procedure: newProcedures }
    })
    setTimeout(() => {
      procedureInputRefs.current[index + 1]?.focus()
    }, 0)
  }, [])

  const handleImageUpload = useCallback((file: File) => {
    // Reducida a 1600 px y en JPEG (docs/137): más liviana dentro de la receta y siempre en
    // un formato que los PDF pueden dibujar.
    void normalizeUploadedPhoto(file).then((dataUrl) => {
      if (dataUrl) setRecipe((prev) => ({ ...prev, image: dataUrl }))
    })
  }, [])


  // Contiene el guardado real (construir recipeToSave, persistir, actividad,
  // navegar) — separado de handleSaveRecipe para que el modificador de PAX pueda
  // interceptar el flujo con un diálogo de confirmación (ver más abajo) antes de
  // llegar hasta aquí, sin duplicar la validación de arriba.
  const commitSaveRecipe = useCallback(async () => {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      const validIngredients = recipe.ingredients.filter((ing) => ing.ingredientId && ing.quantity > 0)
      const validProcedures = recipe.procedure.filter((step) => step.trim() !== "")

      const pricingConfig: any = {
        publicServices,
        marketing,
        operationalCosts,
        laborCosts,
        netProfit: contributionMargin,
        isv,
        isDefault: false,
      }

      // Una preparación escalada se guarda con identidad nueva; la fuente queda intacta.
      const paxIsActive = calculations.paxMultiplier !== 1
      const scaledIngredients = paxIsActive
        ? validIngredients.map((ing) => scaleRecipeLine(ing, calculations.paxMultiplier))
        : validIngredients
      const scaledYieldAmount = calculations.yieldAmount

      let recipeToSave: Recipe = {
        ...recipe,
        // docs/352: ser subreceta lo decide la clasificación «Subreceta» (sin casilla aparte).
        isSubRecipe: recipe.classification === SUBRECIPE_CLASSIFICATION,
        yieldAmount: scaledYieldAmount,
        ingredients: scaledIngredients,
        servings: isDiscreteYield(recipe.yieldUnit) ? scaledYieldAmount : recipe.servings,
        totalCost: calculations.productionCost,
        costPerServing: calculations.unitCost,
        unitPrice: calculations.finalPrice,
        totalPrice: calculations.totalSales,
        netProfit: calculations.netProfit,
        procedure: validProcedures,
        observations: undefined,
        pricingConfig,
        customUnitProfit: parsePositiveOrUndefined(customUnitProfitInput),
        customUnitPrice: parsePositiveOrUndefined(customPriceInput),
        contributionMargin,
        publicServices,
        marketing,
        operationalCosts,
        laborCosts,
        isv,
        taxMode,
        taxCategoryId: taxMode ? taxCategoryId : undefined,
        pricingMethod,
        targetFoodCostPercent,
        salesCommissionPercent: salesCommissionPercent > 0 ? salesCommissionPercent : undefined,
        subRecipePriceUpdate:
          recipe.classification === SUBRECIPE_CLASSIFICATION && subRecipePriceUpdate !== "ask" ? subRecipePriceUpdate : undefined,
        metadata: {
          ...recipe.metadata,
          updatedAt: new Date().toISOString(),
          version: (recipe.metadata?.version || 0) + 1,
        },
      }

      if (paxIsActive) {
        const copyId = copyIdRef.current ?? crypto.randomUUID()
        copyIdRef.current = copyId
        recipeToSave = independentScaledRecipe(recipeToSave, recipe, calculations.baseYield, copyId, scaledCopyName.trim(), !isNewRecipe)
      }
      const isUpdate = mode === "edit" && !paxIsActive
      const savedRecipe = await saveRecipe(recipeToSave, businessId)
      // Copias migradas que se mantienen iguales a esta receta (docs/264): se actualizan solas.
      if (isUpdate && !hasActiveMembership()) {
        const synced = await syncMigratedCopies(savedRecipe, businessId)
        if (synced > 0) toast({ title: t("ficha_synced_copies_toast").replace("{count}", String(synced)) })
      }

      ActivityTracker.addActivity(
        (isUpdate ? t("recipe_activity_updated") : t("recipe_activity_created")).replace(
          "{name}",
          savedRecipe.name,
        ),
        "recipe",
        businessId,
        { action: isUpdate ? "update" : "create", recipeId: savedRecipe.id },
      )

      if (!isUpdate) trackEvent("first_recipe_created", businessId)

      if (savedRecipe.classification === SUBRECIPE_CLASSIFICATION) {
        await syncSubRecipeToIngredient(savedRecipe, businessId)
        // Cascada completa (docs/164): los platos y subrecetas que usan esta subreceta
        // se recalculan ya, con la misma regla de precio que al cambiar un ingrediente.
        try {
          const cascade = await recalculateDependentsOfSubRecipe(businessId, savedRecipe.id)
          if (cascade) {
            const counts = logPriceRuleChanges(cascade.priceChanges, user, businessId !== "main" ? businessId : null)
            if (cascade.affectedRecipes.length > 0) {
              toast({
                title: t("ficha_tecnica_subrecipe_cascade_title"),
                description: t("ficha_tecnica_subrecipe_cascade_desc")
                  .replace("{count}", String(cascade.affectedRecipes.length))
                  .replace("{raised}", String(counts.raised)),
              })
            }
            requestSubRecipePricePrompt(businessId, [cascade], savedRecipe.name)
          }
        } catch (error) {
          console.error("[technical-sheet] Cascada de subreceta:", error)
        }
      }

      if (user) {
        logActivity({
          user,
          businessId: businessId !== "main" ? businessId : null,
          module: "recetas",
          action: isUpdate ? "updated" : "created",
          entityLabel: savedRecipe.name,
          // El aviso de /admin dice si es subreceta o no (docs/336).
          metadata: { kind: savedRecipe.classification === SUBRECIPE_CLASSIFICATION || savedRecipe.isSubRecipe ? "subrecipe" : "dish" },
        })
      }

      // La receta ya existe de verdad — el borrador sobra.
      if (isNewRecipe && userId) {
        draftDisabledRef.current = true
        await clearRecipeDraft(userId, businessId)
      }

      // Vuelve a Mis Recetas del mismo negocio (antes siempre al principal). Si la receta
      // vino de una importación, Mis Recetas ofrece importar la siguiente (docs/148).
      const params = new URLSearchParams()
      if (businessId && businessId !== "main") params.set("business", businessId)
      if (isNewRecipe && importAppliedForRef.current === businessId) params.set("imported", "1")
      // Mis Recetas resalta la receta guardada y explica qué se puede hacer con ella (docs/219).
      params.set("saved", savedRecipe.id)
      // El tutorial guiado (docs/221) pasa a Mis Recetas solo con la receta guardada de verdad.
      signalJourney("recipe-saved", { id: savedRecipe.id })
      toast({ title: t("ficha_saved_to_recipes_title").replace("{name}", savedRecipe.name), description: t("ficha_saved_to_recipes_desc") })
      // Guardar una receta desde la bienvenida la termina (pedido del dueño, docs/421): sin la
      // barra «Paso … de 2» ni la vuelta a la bienvenida después de guardar.
      if (isNewRecipe && userId && readOnboardingActive(userId) && matchesWelcomeScope(businessId)) finishOnboardingFromRecipe(userId)
      router.push(params.size ? `/mis-recetas?${params}` : "/mis-recetas")
    } catch (error) {
      console.error("Error al guardar la receta:", error)
      toast({
        title: t("ficha_tecnica_toast_save_error_title"),
        description: error instanceof Error ? error.message : t("ficha_tecnica_toast_save_error_desc"),
        variant: "destructive",
      })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }, [
    recipe,
    businessId,
    router,
    toast,
    t,
    contributionMargin,
    publicServices,
    marketing,
    operationalCosts,
    laborCosts,
    isv,
    taxMode,
    taxCategoryId,
    customUnitProfitInput,
    customPriceInput,
    calculations,
    scaledCopyName,
    pricingMethod,
    targetFoodCostPercent,
    salesCommissionPercent,
    paxModifier,
    isNewRecipe,
    userId,
    user,
    mode,
    subRecipePriceUpdate,
  ])

  // Validar antes de proponer una copia escalada; cancelar nunca guarda.
  const handleSaveRecipe = useCallback(async () => {
    if (!recipe.name || recipe.name.trim() === "") {
      toast({
        title: t("ficha_tecnica_toast_missing_name_title"),
        description: t("ficha_tecnica_toast_missing_name_desc"),
        variant: "destructive",
      })
      // docs/421: la pantalla va al campo que falta y lo marca.
      highlightMissingField("#name")
      return
    }

    if (!recipe.classification) {
      toast({
        title: t("ficha_tecnica_toast_missing_classification_title"),
        description: t("ficha_tecnica_toast_missing_classification_desc"),
        variant: "destructive",
      })
      highlightMissingField("#classification")
      return
    }

    const validIngredients = recipe.ingredients.filter((ing) => ing.ingredientId && ing.quantity > 0)

    if (validIngredients.length === 0) {
      toast({
        title: isServedDrink ? t("bev_toast_pick_product_title") : t("ficha_tecnica_toast_missing_ingredient_title"),
        description: isServedDrink ? t("bev_toast_pick_product_desc") : t("ficha_tecnica_toast_missing_ingredient_desc"),
        variant: "destructive",
      })
      highlightMissingField('[data-tour="ficha-ingredients-table"]')
      return
    }

    if (!(calculations.baseYield > 0)) {
      toast({
        title: t("ficha_tecnica_toast_missing_yield_title"),
        description: t("ficha_tecnica_toast_missing_yield_desc"),
        variant: "destructive",
      })
      highlightMissingField("#yieldAmount")
      return
    }

    if (paxTargetError) {
      highlightMissingField("#paxModifier")
      return
    }
    const paxIsActive = calculations.paxMultiplier !== 1
    if (paxIsActive) {
      setScaledCopyName(scaledRecipeCopyName(recipe, calculations.baseYield, calculations.yieldAmount))
      setShowPaxSaveConfirm(true)
      return
    }

    await commitSaveRecipe()
  }, [
    recipe,
    isServedDrink,
    calculations,
    paxTargetError,
    toast,
    t,
    commitSaveRecipe,
  ])

  const handleConfirmPaxSave = useCallback(async () => {
    if (!scaledCopyName.trim()) return
    setShowPaxSaveConfirm(false)
    await commitSaveRecipe()
  }, [commitSaveRecipe, scaledCopyName])

  // Restaura el rendimiento e ingredientes al tamaño original guardado en
  // originalSnapshot (ver handleSave) y limpia el modificador — el usuario debe
  // seguir presionando "Guardar" para confirmar el cambio, igual que cualquier
  // otra edición de este formulario, nada se guarda solo.
  const handleRestoreOriginalSize = useCallback(() => {
    if (!recipe.originalSnapshot) return
    const { yieldAmount, ingredients, yieldUnit } = recipe.originalSnapshot
    setRecipe((prev) => ({
      ...prev,
      yieldAmount,
      yieldUnit: yieldUnit ?? prev.yieldUnit,
      ...(recipe.originalSnapshot?.sourceName && yieldAmount > 0 && yieldUnit === prev.yieldUnit && prev.name === scaledRecipeCopyName({...prev, name: recipe.originalSnapshot.sourceName, originalSnapshot: undefined}, yieldAmount, prev.yieldAmount) ? {name: recipe.originalSnapshot.sourceName} : {}),
      // Precios de hoy y unidad actual de cada ingrediente (docs/189): la copia original
      // se congeló al escalar y no la toca la cascada de precios.
      ingredients: refreshSnapshotLines(ingredients, availableIngredients),
      originalSnapshot: undefined,
    }))
    setPaxModifier(0)
    toast({
      title: t("ficha_tecnica_toast_recipe_restored_title"),
      description: t("ficha_tecnica_toast_recipe_restored_desc"),
    })
  }, [recipe.originalSnapshot, availableIngredients, toast, t])

  const handleUnitProfitChange = useCallback((value: string) => {
    setCustomUnitProfitInput(value)
  }, [])

  // BUG CORREGIDO: solo se limpiaba el campo si quedaba vacío o no era un número —
  // un negativo escrito a mano (ej. "-50") pasaba de largo y se guardaba en la receta,
  // mostrándose como precio/ganancia negativos en tarjetas, menús y PDFs.
  const handleUnitProfitBlur = useCallback(() => {
    const parsed = Number.parseFloat(customUnitProfitInput)
    if (customUnitProfitInput === "" || isNaN(parsed) || parsed < 0) {
      setCustomUnitProfitInput("")
    }
  }, [customUnitProfitInput])

  const handlePriceChange = useCallback((value: string) => {
    setCustomPriceInput(value)
  }, [])

  const handlePriceBlur = useCallback(() => {
    const parsed = Number.parseFloat(customPriceInput)
    if (customPriceInput === "" || isNaN(parsed) || parsed < 0) {
      setCustomPriceInput("")
    }
  }, [customPriceInput])

  // Pistas por acción en la ficha (docs/219): se muestran al llegar a cada momento, no todas
  // al entrar. Una a la vez (cada pista espera a que se cierre la anterior).
  const costedLines = recipe.ingredients.filter((ing) => ing.ingredientId && (ing.extension || 0) > 0).length
  // Las pistas acompañan a quien está armando una receta NUEVA, a medida que avanza: al
  // abrir una ya hecha todas las condiciones se cumplen de golpe y saldrían tres seguidas.
  const hintPriceReady = mode === "new" && costedLines > 0 && calculations.baseYield > 0

  // Tutorial guiado (docs/221): avanza cuando la primera línea tiene ingrediente y costo.
  const linesWithIngredient = recipe.ingredients.filter((ing) => ing.ingredientId).length
  useEffect(() => {
    signalJourney("ficha", { linesWithIngredient, costedLines, yieldAmount: calculations.baseYield, hasName: !!recipe.name?.trim() })
  }, [linesWithIngredient, costedLines, calculations.baseYield, recipe.name])

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 py-2 sm:space-y-6 sm:py-6">
      <ActionHint
        id="ficha-first-ingredient"
        when={mode === "new" && costedLines > 0}
        selector='[data-tour="ficha-ingredients-table"]'
        title={t("hint_ficha_ingredient_title")}
        description={t("hint_ficha_ingredient_desc")}
        tip={t("hint_ficha_ingredient_tip")}
      />
      <ActionHint
        id="ficha-price"
        when={hintPriceReady}
        selector='[data-tour="ficha-pricing"]'
        title={t("hint_ficha_price_title")}
        description={t("hint_ficha_price_desc")}
        tip={t("hint_ficha_price_tip")}
        delay={1200}
      />
      <ActionHint
        id="ficha-pax"
        when={hintPriceReady && costedLines >= 2}
        selector='[data-tour="ficha-pax"]'
        title={t("hint_ficha_pax_title")}
        description={t("hint_ficha_pax_desc")}
        tip={t("hint_ficha_pax_tip")}
        delay={1800}
      />
      {isNewRecipe && restoredDraftAt && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3"
        >
          <History className="h-5 w-5 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">
              {recipe.name
                ? t("ficha_tecnica_draft_restored_title_named").replace("{name}", recipe.name)
                : t("ficha_tecnica_draft_restored_title")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("ficha_tecnica_draft_restored_desc").replace(
                "{time}",
                formatDateTime(restoredDraftAt),
              )}
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" size="sm" className="gap-2" onClick={() => setShowClearConfirm(true)}>
              <Eraser className="h-4 w-4" />
              {t("ficha_tecnica_clear_button")}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label={t("ficha_tecnica_draft_dismiss")}
              onClick={() => setRestoredDraftAt(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
      <Card className="w-full mx-auto">
        <CardHeader className="px-3 sm:px-6">
          <CardTitle className="text-2xl">{t("nav_ficha_tecnica")}</CardTitle>
        </CardHeader>
        <CardContent className="px-3 sm:px-6">
          {/* La imagen va al lado solo desde lg (docs/208): en tablet el formulario quedaba en
              columnas de ~170 px y el número del Rendimiento no se veía. */}
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="flex-1 min-w-0 space-y-4">
              {recipe.metadata?.syncedFrom && (
                <div className="flex flex-col gap-2 rounded-lg border border-info/30 bg-info-soft p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-info">{t("ficha_synced_copy_notice")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={async () => {
                      const next = await stopSyncingCopy(recipe as Recipe, businessId)
                      setRecipe((prev) => ({ ...prev, metadata: next.metadata }))
                      toast({ title: t("ficha_synced_stopped_toast") })
                    }}
                  >
                    {t("ficha_synced_stop_button")}
                  </Button>
                </div>
              )}
              {(isEditMode || recipeKind === "drink") && (
                <RecipeKindPicker kind={recipeKind} mode={bevMode} disabled={!linesEditable} onKind={handleKindChange} onMode={handleBeverageModeChange} />
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" data-tour="ficha-name-classification">
                <div>
                  <Label htmlFor="name">{t("ficha_tecnica_field_name")}</Label>
                  <Input
                    id="name"
                    ref={nameInputRef}
                    value={recipe.name}
                    onChange={(e) => handleFieldUpdate("name", e.target.value)}
                    onKeyDown={isEditMode ? handleEnterAdvance(focusAndOpenClassification) : undefined}
                    disabled={!isEditMode}
                    placeholder={!isEditMode && !recipe.name ? "" : undefined}
                  />
                </div>
                <div>
                  <Label htmlFor="classification">{t("ficha_tecnica_field_classification")}</Label>
                  <Select
                    value={recipe.classification}
                    onValueChange={(value) => {
                      handleClassificationChange(value)
                      if (isEditMode) focusAndOpenPlate()
                    }}
                    open={classificationOpen}
                    onOpenChange={setClassificationOpen}
                    disabled={!isEditMode}
                  >
                    <SelectTrigger
                      id="classification"
                      ref={classificationTriggerRef}
                      className={!recipe.classification ? "text-muted-foreground" : undefined}
                    >
                      <SelectValue placeholder={t("ficha_tecnica_classification_placeholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {classifications
                        .filter((c) =>
                          c === recipe.classification ||
                          (recipeKind === "drink" ? isBarClassification(c) || c === SUBRECIPE_CLASSIFICATION : !isBarClassification(c)),
                        )
                        .map((classification) => (
                          <SelectItem key={classification} value={classification}>
                            {getClassificationLabel(classification, language)}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* docs/299: mientras no haya ninguna subreceta, explica cómo se crea una. */}
              <SubrecipeTip
                place="ficha"
                show={
                  isEditMode &&
                  recipeKind !== "drink" &&
                  // Con la lista ya cargada, para no mostrarla un instante a quien ya tiene subrecetas.
                  availableIngredients.length > 0 &&
                  recipe.classification !== SUBRECIPE_CLASSIFICATION &&
                  !availableIngredients.some((ing) => ing.category === SUBRECIPE_CLASSIFICATION)
                }
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" data-tour="ficha-paso-rendimiento">
                <div>
                  <Label htmlFor="plate">{t("ficha_tecnica_field_step")}</Label>
                  <Select
                    value={recipe.plate}
                    onValueChange={(value) => {
                      handleFieldUpdate("plate", value)
                      if (isEditMode) focusAndSelectYieldAmount()
                    }}
                    open={plateOpen}
                    onOpenChange={setPlateOpen}
                    disabled={!isEditMode}
                  >
                    <SelectTrigger ref={plateTriggerRef}>
                      <SelectValue placeholder={t("ficha_tecnica_step_placeholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {recipeSteps.map((step) => (
                        <SelectItem key={step} value={step}>
                          {getRecipeStepLabel(step, language)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="yieldAmount">{t("ficha_tecnica_field_yield")}</Label>
                  {linesEditable && !isServedDrink ? (
                    <div className="flex gap-2">
                      <NumericInput
                        id="yieldAmount"
                        ref={yieldAmountInputRef}
                        value={recipe.yieldAmount || ""}
                        onChange={(value) => handleFieldUpdate("yieldAmount", value)}
                        onKeyDown={handleEnterAdvance(focusAndSelectPaxModifier)}
                        placeholder={calculations.yieldByWeight > 0 ? compactRecipeQuantity(calculations.yieldByWeight) : ""}
                        decimalPlaces={3}
                        displayDecimalPlaces={2}
                        min={0}
                        className="flex-1 min-w-[4.5rem]"
                      />
                      {visibleYieldUnits.length > 1 ? <Select
                        value={recipe.yieldUnit || "un"}
                        onValueChange={(value) => handleFieldUpdate("yieldUnit", value)}
                      >
                        <SelectTrigger className="w-[7.5rem] xl:w-[8.5rem] shrink-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {visibleYieldUnits.map((unit) => (
                            <SelectItem key={unit} value={unit}>
                              {getYieldUnitLabel(unit, language)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select> : <span className="self-center text-sm text-muted-foreground">{getYieldUnitLabel(recipe.yieldUnit || "un", language)}</span>}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Input
                        id="yieldAmount"
                        type="text"
                        value={calculations.baseYield > 0 ? compactRecipeQuantity(calculations.baseYield) : ""}
                        disabled
                        placeholder=""
                        className="flex-1 min-w-0"
                      />
                      {calculations.baseYield > 0 && (
                        <span className="text-sm text-muted-foreground whitespace-nowrap">
                          {getYieldUnitLabel(recipe.yieldUnit || "g", language)}
                        </span>
                      )}
                    </div>
                  )}
                  {!recipe.yieldAmount && calculations.yieldByWeight > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">{t("ficha_tecnica_yield_estimate")}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" data-testid="ficha-margin-pax-row">
                {/* El margen es un dato de costo: sin «Ver costos» no se muestra (docs/388). */}
                {seeCosts && (
                <div>
                  <div className="flex items-center min-h-5">
                    <Label htmlFor="contributionMargin">{t("ficha_tecnica_field_contribution_margin")}</Label>
                  </div>
                  <div className="relative">
                    <Input
                      id="contributionMargin"
                      type="text"
                      value={
                        calculations.calculatedContributionMargin > 0
                          ? `${calculations.calculatedContributionMargin.toFixed(2)}`
                          : ""
                      }
                      disabled
                      placeholder=""
                      className="pr-8"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                  </div>
                </div>
                )}
                <div className={cn("min-w-0", isServedDrink && "hidden")} data-tour="ficha-pax">
                <div className="flex items-center gap-1 min-h-5">
                  <Label htmlFor="paxModifier">{t("tour_ficha_pax_title")}</Label>
                  <InfoHint about={t("tour_ficha_pax_title")}>{t("tour_ficha_pax_desc")}</InfoHint>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {linesEditable ? (
                    <NumericInput
                      id="paxModifier"
                      aria-describedby="pax-target-help"
                      ref={paxModifierInputRef}
                      value={paxModifier || ""}
                      onChange={(value) => {if(user?.id&&value>0)markGuidanceFact(user.id,businessId,"recipe-pax-used");setPaxModifier(value)}}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          e.currentTarget.blur()
                        }
                      }}
                      className="flex-1 min-w-[4rem]"
                      placeholder={calculations.baseYield > 0 ? compactRecipeQuantity(calculations.baseYield) : ""}
                      decimalPlaces={scaleTargetDecimals(recipe.yieldUnit)}
                      displayDecimalPlaces={2}
                      min={0}
                    />
                  ) : (
                    <Input
                      id="paxModifier"
                      type="text"
                      value={paxModifier > 0 ? compactRecipeQuantity(paxModifier) : ""}
                      className="flex-1 min-w-[4rem]"
                      disabled
                      placeholder=""
                    />
                  )}
                  <span className="text-sm text-muted-foreground">{getYieldUnitLabel(recipe.yieldUnit, language)}</span>
                  {scaleActive && <span className="text-sm font-medium">×{compactRecipeQuantity(calculations.paxMultiplier)}</span>}
                </div>
                <p id="pax-target-help" className="mt-1 text-xs text-muted-foreground">{t("ficha_tecnica_pax_target_hint")}</p>
                {linesEditable && paxModifier !== 0 && <Button type="button" size="sm" variant="outline" className="mt-2 max-w-full whitespace-normal h-auto py-1.5" onClick={() => setPaxModifier(0)}>
                  <RotateCcw className="h-4 w-4 mr-1 shrink-0" />{t("ficha_tecnica_scale_reset")}
                </Button>}
                {paxTargetError && (
                  <p className="mt-2 text-sm text-destructive" data-testid="pax-target-error">
                    {t(`ficha_tecnica_pax_error_${paxTargetError}`)}
                  </p>
                )}
                {scaleActive && <p className="mt-2 text-sm text-muted-foreground">{t("ficha_tecnica_scale_preview_edit")}</p>}
                {recipe.originalSnapshot && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRestoreOriginalSize}
                    disabled={!linesEditable}
                    className="mt-2 gap-2 max-w-full whitespace-normal h-auto py-1.5"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {t("ficha_tecnica_restore_original_button")}
                  </Button>
                )}
                </div>
              </div>

              {calculations.yieldSanityWarning && (
                <div className="flex items-start gap-2 text-sm bg-warning-soft text-warning border border-warning/40 rounded-lg px-4 py-3">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <p>{t("ficha_tecnica_yield_sanity_warning")}</p>
                </div>
              )}
            </div>

            <div className="flex items-start">
              <RecipePhoto
                image={recipe.image}
                name={recipe.name}
                editable={isEditMode}
                onUpload={handleImageUpload}
                onRemove={() => setRecipe((prev) => ({ ...prev, image: undefined }))}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {isServedDrink ? (
        <BeverageSourceCard
          mode={bevMode as "measure" | "package"}
          beverage={recipe.beverage ? { ...recipe.beverage, sourceIngredientId: recipe.beverage.sourceIngredientId ?? recipe.ingredients[0]?.ingredientId ?? null } : undefined}
          ingredients={availableIngredients}
          disabled={!linesEditable}
          onApply={handleBeverageSource}
        />
      ) : (
      <Card className="w-full mx-auto" data-tour="ficha-ingredients-table">
        <CardHeader className="px-3 sm:px-6">
          <CardTitle>{t("nav_ingredientes")}</CardTitle>
        </CardHeader>
        <CardContent className="px-3 sm:px-6">
          {isEditMode && !seeCosts && (
            <p className="mb-4 rounded-lg border bg-info-soft px-4 py-3 text-sm text-info" data-testid="ficha-lines-need-costs">
              {t("cost_gate_lines_locked")}
            </p>
          )}
          {/* Líneas con nombre pero sin ingrediente de ESTE negocio — típicamente una receta
              migrada "solo la receta" (docs/137). Se eligen desde la base de este negocio. */}
          {unlinkedIngredientNames.length > 0 && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">{t("ficha_tecnica_unlinked_ingredients_title")}</p>
                <p>{t("ficha_tecnica_unlinked_ingredients_desc").replace("{names}", unlinkedIngredientNames.join(", "))}</p>
              </div>
            </div>
          )}
          {baseLinesEditable && (
            <Button variant="outline" onClick={addNewIngredient} className="mb-4" data-journey="ficha-add-line">
              {t("ficha_tecnica_add_ingredient_button")}
            </Button>
          )}
          <div className="border rounded-md overflow-auto max-h-[400px]">
            <Table>
              <TableHeader className="sticky top-0 bg-background">
                <TableRow>
                  <TableHead className="text-center w-12">#</TableHead>
                  <TableHead className="text-center">{t("ficha_tecnica_col_category")}</TableHead>
                  <TableHead className="text-center">{t("nav_ingredientes")}</TableHead>
                  <TableHead className="text-center">{t("ficha_tecnica_col_quantity")}</TableHead>
                  <TableHead className="text-center">{t("ficha_tecnica_col_measure")}</TableHead>
                  {seeCosts && <TableHead className="text-center">{t("ficha_tecnica_col_cost_per_measure")}</TableHead>}
                  {seeCosts && (
                  <TableHead className="text-center">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex items-center gap-1 cursor-help">
                            {t("ficha_tecnica_col_extension")}
                            <CircleHelp className="h-3.5 w-3.5 text-muted-foreground" />
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>{t("ficha_tecnica_extension_tooltip")}</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {recipe.ingredients.map((ingredient, index) => (
                  <TableRow key={ingredient.id}>
                    <TableCell className="text-center">{index + 1}</TableCell>
                    <TableCell className="text-center">
                      {ingredient.category ? getCategoryLabel(ingredient.category, language) : ""}
                    </TableCell>
                    <TableCell>
                      {baseLinesEditable ? (
                        <Popover
                          open={openPopovers[index]}
                          onOpenChange={(open) => handlePopoverOpenChange(index, open)}
                        >
                          <PopoverTrigger asChild>
                            <Button variant="outline" className="w-full justify-between" data-journey={index === 0 ? "ficha-line-select" : undefined}>
                              <span className="truncate">{ingredient.name || t("ficha_tecnica_select_ingredient_placeholder")}</span>
                              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-[300px] p-0">
                            <Command>
                              <CommandInput
                                placeholder={t("ficha_tecnica_search_ingredient_placeholder")}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault()
                                    const firstItem = document.querySelector("[cmdk-item]") as HTMLElement
                                    firstItem?.click()
                                  }
                                }}
                              />
                              <CommandList className="max-h-[300px]">
                                <CommandEmpty>{t("ficha_tecnica_no_ingredients_found")}</CommandEmpty>
                                <CommandGroup>
                                  {availableIngredients.map((ing) => (
                                    <CommandItem
                                      key={ing.id}
                                      // Con el id: dos «Tomate» de distinto proveedor son opciones distintas (docs/222).
                                      value={`${ing.name} ${ing.supplier ?? ""} ${ing.id}`}
                                      onSelect={() => updateIngredient(index, "ingredientId", ing.id)}
                                    >
                                      <Check
                                        className={cn(
                                          "mr-2 h-4 w-4",
                                          ingredient.ingredientId === ing.id ? "opacity-100" : "opacity-0",
                                        )}
                                      />
                                      <div>
                                        <div className="font-medium">{ing.name}</div>
                                        <div className="text-xs text-muted-foreground">
                                          {[getCategoryLabel(ing.category, language), distinguishLabel(ing, repeatedIngredientNames)].filter(Boolean).join(" · ")}
                                        </div>
                                      </div>
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              </CommandList>
                            </Command>
                          </PopoverContent>
                        </Popover>
                      ) : (
                        <span className="block text-center">{ingredient.name || ""}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      {scaleActive ? (
                        <div className="relative w-24 mx-auto">
                          <Input readOnly value={compactRecipeQuantity(calculations.scaledIngredientQuantities[index])}
                            aria-label={`${ingredient.name}${calculations.scaledIngredientQuantities[index] === ingredient.quantity ? "" : ": " + t(calculations.scaledIngredientQuantities[index] > ingredient.quantity ? "ficha_tecnica_scale_up" : "ficha_tecnica_scale_down")}`}
                            className={cn("font-semibold pr-7", calculations.scaledIngredientQuantities[index] > ingredient.quantity ? "text-green-700 dark:text-green-400" : calculations.scaledIngredientQuantities[index] < ingredient.quantity ? "text-red-700 dark:text-red-400" : "")} />
                          {calculations.scaledIngredientQuantities[index] !== ingredient.quantity && <span aria-hidden="true" className={cn("absolute right-2 top-1/2 -translate-y-1/2", calculations.scaledIngredientQuantities[index] > ingredient.quantity ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400")}>{calculations.scaledIngredientQuantities[index] > ingredient.quantity ? "↑" : "↓"}</span>}
                        </div>
                      ) : baseLinesEditable ? (
                        <span data-journey={index === 0 ? "ficha-line-qty" : undefined}>
                          <NumericInput ref={(el) => { if (el) quantityInputRefs.current[index] = el as HTMLInputElement }}
                            value={ingredient.quantity} onChange={(value) => updateIngredient(index, "quantity", value)}
                            onKeyDown={(e) => handleQuantityKeyDown(e, index)} className="w-20 mx-auto"
                            min={0} allowDecimals decimalPlaces={3} displayDecimalPlaces={2} />
                        </span>
                      ) : (
                        <span>{ingredient.quantity > 0 ? compactRecipeQuantity(ingredient.quantity) : ""}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">{ingredient.measure || ""}</TableCell>
                    {seeCosts && (
                      <TableCell className="text-center font-mono">
                        {ingredient.unitCost > 0 ? formatUnitPrice(ingredient.unitCost) : ""}
                      </TableCell>
                    )}
                    {seeCosts && (
                      <TableCell className="text-center font-mono">
                        {(ingredient.extension ?? 0) > 0 ? formatCurrency(scaleActive ? scaleRecipeLine(ingredient, calculations.paxMultiplier).extension ?? 0 : ingredient.extension ?? 0) : ""}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      )}

      {recipeKind === "drink" && (
        <BeverageServiceCard
          beverage={recipe.beverage ?? { mode: "prepared" }}
          // Volumen por servicio de una bebida preparada (docs/286).
          volume={
            (recipe.beverage?.mode ?? "prepared") === "prepared" && isDiscreteYield(recipe.yieldUnit) && calculations.yieldAmount > 0
              ? preparedVolume(recipe.ingredients.map(line => scaleActive ? scaleRecipeLine(line, calculations.paxMultiplier) : line), new Map(availableIngredients.map((i) => [i.id, i])), calculations.yieldAmount, recipe.beverage?.method)
              : null
          }
          disabled={!isEditMode}
          onChange={(next) => setRecipe((prev) => ({ ...prev, beverage: next }))}
        />
      )}

      {seeCosts && (
      <Card className="w-full mx-auto border-2">
        <CardContent className="px-3 pt-6 sm:px-6">
          <div className="space-y-2">
            <h3 className="text-xl font-bold leading-tight">{t("ficha_tecnica_total_production_cost")}</h3>
            <p className="text-3xl font-bold">
              {calculations.productionCost > 0 ? formatCurrency(calculations.productionCost) : ""}
            </p>
          </div>
        </CardContent>
      </Card>
      )}

      <Card className="w-full mx-auto">
        <CardHeader className="px-3 sm:px-6">
          <CardTitle>{t("ficha_tecnica_procedure_title")}</CardTitle>
        </CardHeader>
        <CardContent className="px-3 sm:px-6">
          {isEditMode ? (
            <div className="space-y-2">
              {recipe.procedure.map((step, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="w-6 shrink-0 text-sm text-muted-foreground text-right">{index + 1}.</span>
                  <Input
                    ref={(el) => {
                      procedureInputRefs.current[index] = el
                    }}
                    value={step}
                    onChange={(e) => handleProcedureChange(index, e.target.value)}
                    onKeyDown={(e) => handleProcedureKeyDown(e, index)}
                    placeholder={index === 0 ? t("ficha_tecnica_procedure_placeholder") : ""}
                  />
                </div>
              ))}
            </div>
          ) : recipe.procedure.filter((s) => s.trim() !== "").length > 0 ? (
            <ol className="space-y-1.5">
              {recipe.procedure
                .filter((s) => s.trim() !== "")
                .map((step, index) => (
                  <li key={index} className="flex gap-2 text-sm">
                    <span className="text-muted-foreground">{index + 1}.</span>
                    <span>{step}</span>
                  </li>
                ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">{t("ficha_tecnica_no_procedure")}</p>
          )}
        </CardContent>
      </Card>

      {/* Alérgenos y tipo de plato (docs/137, docs/324): heredados de los ingredientes y confirmados aquí.
          Orden pedido por el dueño (docs/351): después del procedimiento y comentarios, antes de la calculadora del precio de venta. */}
      <DishLabelsSection
        recipe={recipe}
        ingredients={availableIngredients}
        recipes={getRecipes(businessId)}
        onChange={(dietClaims) => setRecipe((prev) => ({ ...prev, dietClaims }))}
      />

      {/* Sin permiso de costos (docs/304): ni el costeo ni el resumen; solo el precio de venta. Desde
          docs/381 la base no le manda los costos, así que es el precio GUARDADO (no se puede recalcular). */}
      {!seeCosts && (recipe.customUnitPrice ?? recipe.unitPrice ?? 0) > 0 && (
        <Card className="w-full mx-auto">
          <CardContent className="flex items-center justify-between gap-3 px-3 pt-6 sm:px-6">
            <span className="text-sm text-muted-foreground">{t("cost_gate_sale_price")}</span>
            <span className="text-2xl font-semibold tabular-nums">{formatCurrency(recipe.customUnitPrice ?? recipe.unitPrice ?? 0)}</span>
          </CardContent>
        </Card>
      )}
      {seeCosts && (
      <Card className="w-full mx-auto" data-tour="ficha-pricing">
        <CardHeader className={cn("px-3 sm:px-6", !pricingOpen && "pb-6")}>
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={togglePricing}
              aria-expanded={pricingOpen}
              aria-controls="ficha-pricing-body"
              className="flex min-h-[44px] min-w-0 flex-1 items-start justify-between gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0 space-y-1">
                {/* Mismo estilo que CardTitle, pero <span>: un <div> no va dentro de un botón. */}
                <span className="block text-xl font-bold leading-tight">{t("tour_ficha_pricing_title")}</span>
                {!pricingOpen && (
                  <span className="block text-sm text-muted-foreground">
                    {pricingMethod === "food_cost" ? t("ficha_tecnica_pricing_method_food_cost") : t("ficha_tecnica_pricing_method_gastrometrics")}
                    {calculations.finalPrice > 0 && (
                      <>
                        {" · "}
                        <span className="font-semibold text-foreground tabular-nums">{formatCurrency(calculations.finalPrice)}</span>
                      </>
                    )}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-1 pt-1 text-xs font-medium text-primary">
                {pricingOpen ? t("dish_labels_hide") : t("ficha_pricing_show")}
                <ChevronDown className={cn("h-4 w-4", pricingOpen && "rotate-180")} aria-hidden />
              </span>
            </button>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowCalculationInfo(true)}
                aria-label={t("ficha_tecnica_calc_info_title")}
                title={t("ficha_tecnica_calc_info_title")}
              >
                <Calculator className="h-5 w-5 text-muted-foreground hover:text-foreground transition-colors" />
              </Button>
              <PercentageSettingsDialog
                open={showPriceSettings}
                onOpenChange={(open) => {
                  if (open) setDefaultPercentages(getDefaultPricingPercentages(businessId))
                  setShowPriceSettings(open)
                }}
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    data-journey="ficha-percentages"
                    aria-label={t("ficha_tecnica_percentage_settings_title")}
                    title={t("ficha_tecnica_percentage_settings_title")}
                  >
                    <Settings className="h-5 w-5 text-muted-foreground hover:text-foreground transition-colors" />
                  </Button>
                }
                values={percentages}
                onChange={setPercentage}
                hideTax={!!taxMode}
                editable={isEditMode}
                pricingMethod={pricingMethod}
                unitCost={calculations.unitCost}
                suggestedPrice={calculations.gastrometricsPrice}
                fixedCostPercent={calculations.fixedCostPercentage}
                hasCustomPrice={parsePositiveOrUndefined(customPriceInput) !== undefined}
                isDefault={samePricingPercentages(percentages, taxMode ? { ...defaultPercentages, isv: 0 } : defaultPercentages)}
                onUseDefaults={() => applyPercentages(defaultPercentages)}
                onSaveDefault={async () => {
                  const next = taxMode ? { ...percentages, isv: defaultPercentages.isv } : percentages
                  await saveDefaultPricingPercentages(businessId, next)
                  setDefaultPercentages(next)
                  toast({
                    title: t("ficha_tecnica_pct_saved_toast_title"),
                    description: t("ficha_tecnica_pct_saved_toast_desc"),
                  })
                }}
              />
            </div>
          </div>
        </CardHeader>
        {pricingOpen && (
        <CardContent className="px-3 sm:px-6" id="ficha-pricing-body">
          <div className="mb-5 space-y-3 rounded-lg border bg-muted/30 p-4" data-journey="ficha-pricing-method">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <div className="flex items-center gap-1.5">
                <Label htmlFor="pricingMethod" className="font-semibold">
                  {t("ficha_tecnica_pricing_method_label")}
                </Label>
                <InfoHint about={t("ficha_tecnica_pricing_method_label")}>
                  <p>{t("ficha_tecnica_pricing_method_desc")}</p>
                  {isEditMode && <p>{isBarRecipe ? t("ficha_tecnica_pricing_method_bar_hint") : t("ficha_tecnica_pricing_method_saved_hint")}</p>}
                </InfoHint>
                </div>
              </div>
              {isEditMode ? (
                <Select value={pricingMethod} onValueChange={handlePricingMethodChange}>
                  <SelectTrigger id="pricingMethod" className="w-full sm:w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gastrometrics">{t("ficha_tecnica_pricing_method_gastrometrics")}</SelectItem>
                    <SelectItem value="food_cost">{t("ficha_tecnica_pricing_method_food_cost")}</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-sm font-medium">
                  {pricingMethod === "food_cost" ? t("ficha_tecnica_pricing_method_food_cost") : t("ficha_tecnica_pricing_method_gastrometrics")}
                </span>
              )}
            </div>
          </div>

          {/* Comisión sobre la venta (docs/137) — vale para los dos métodos. */}
          <div className="space-y-2 border-b pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="salesCommissionPercent" className="text-sm whitespace-nowrap">
                {t("ficha_tecnica_field_sales_commission")}
              </Label>
              <InfoHint about={t("ficha_tecnica_field_sales_commission")}>{t("ficha_tecnica_sales_commission_hint")}</InfoHint>
              {isEditMode ? (
                <NumericInput
                  id="salesCommissionPercent"
                  value={salesCommissionPercent}
                  onChange={(value) => setSalesCommissionPercent(Math.min(Math.max(value || 0, 0), 90))}
                  className="w-24"
                  placeholder="0"
                  decimalPlaces={1}
                  min={0}
                  max={90}
                />
              ) : (
                <span className="text-sm font-medium">{salesCommissionPercent}%</span>
              )}
            </div>
            {salesCommissionPercent > 0 && calculations.finalPrice > 0 && (
              <div className="grid gap-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {t("ficha_tecnica_sales_commission_amount").replace("{percent}", String(salesCommissionPercent))}
                  </span>
                  <span className="font-mono">{formatCurrency(calculations.commissionPerUnit)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("ficha_tecnica_net_after_commission")}</span>
                  <span className="font-mono">{formatCurrency(calculations.finalPrice - calculations.commissionPerUnit)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Subrecetas (docs/164): qué pasa con su precio de venta escrito a mano cuando
              sube su costo. Es también donde se desmarca «Recordar mi elección». */}
          {recipe.classification === SUBRECIPE_CLASSIFICATION && (
            <div className="space-y-1 border-b py-3" data-tour="ficha-subrecipe-price-mode">
              <div className="flex flex-wrap items-center gap-2">
                <Label htmlFor="subRecipePriceUpdate" className="text-sm whitespace-nowrap">
                  {t("ficha_tecnica_subrecipe_price_mode_label")}
                </Label>
                <InfoHint about={t("ficha_tecnica_subrecipe_price_mode_label")}>{t("ficha_tecnica_subrecipe_price_mode_desc")}</InfoHint>
                {isEditMode ? (
                  <Select value={subRecipePriceUpdate} onValueChange={(v) => setSubRecipePriceUpdate(v as SubRecipePriceMode)}>
                    <SelectTrigger id="subRecipePriceUpdate" className="w-full sm:w-80">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ask">{t("ficha_tecnica_subrecipe_price_mode_ask")}</SelectItem>
                      <SelectItem value="always">{t("ficha_tecnica_subrecipe_price_mode_always")}</SelectItem>
                      <SelectItem value="never">{t("ficha_tecnica_subrecipe_price_mode_never")}</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="text-sm font-medium">{t(
                      subRecipePriceUpdate === "always"
                        ? "ficha_tecnica_subrecipe_price_mode_always"
                        : subRecipePriceUpdate === "never"
                          ? "ficha_tecnica_subrecipe_price_mode_never"
                          : "ficha_tecnica_subrecipe_price_mode_ask",
                    )}</span>
                )}
              </div>
            </div>
          )}

          {pricingMethod === "food_cost" ? (
            // Food Cost %: el precio sale directo del costo unitario y el % objetivo — no
            // hay rubros que sumar, así que se reemplaza por completo el desglose de
            // GastroMetrics. Pedido explícito: mostrar solo uno de los dos sistemas a la vez.
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Label htmlFor="targetFoodCostPercent" className="text-sm whitespace-nowrap">
                  {isBarRecipe ? t("ficha_tecnica_field_target_beverage_cost") : t("ficha_tecnica_field_target_food_cost")}
                </Label>
                <InfoHint about={isBarRecipe ? t("ficha_tecnica_field_target_beverage_cost") : t("ficha_tecnica_field_target_food_cost")}>
                  {barKind
                    ? t("ficha_tecnica_target_beverage_cost_hint").replace("{range}", BEVERAGE_COST_TARGET_RANGE[barKind])
                    : t("ficha_tecnica_target_food_cost_hint")}
                </InfoHint>
                {isEditMode ? (
                  <NumericInput
                    id="targetFoodCostPercent"
                    value={targetFoodCostPercent}
                    onChange={handleTargetFoodCostPercentChange}
                    className="w-24"
                    placeholder="30"
                    decimalPlaces={1}
                    min={1}
                    max={99}
                  />
                ) : (
                  <span className="text-sm font-medium">{targetFoodCostPercent}%</span>
                )}
              </div>

              <div className="flex justify-between items-center border-b pb-2">
                <span>{t("ficha_tecnica_unit_production_cost_label")}</span>
                <span className="font-mono">
                  {calculations.unitCost > 0 ? formatCurrency(calculations.unitCost) : ""}
                </span>
              </div>
              <div className="flex justify-between items-center border-b pb-2">
                <span>{isBarRecipe ? t("ficha_tecnica_field_target_beverage_cost") : t("ficha_tecnica_field_target_food_cost")}</span>
                <span className="font-mono">{targetFoodCostPercent.toFixed(2)}%</span>
              </div>
              {!taxMode && (
              <div className="flex flex-wrap items-center gap-2 border-b pb-2">
                <Label htmlFor="isv-food-cost" className="text-sm whitespace-nowrap">
                  {t("ficha_tecnica_field_isv")}
                </Label>
                <InfoHint about={t("ficha_tecnica_field_isv")}>{t("ficha_tecnica_isv_food_cost_hint")}</InfoHint>
                {isEditMode ? (
                  <NumericInput
                    id="isv-food-cost"
                    value={isv}
                    onChange={(value) => setIsv(Math.min(Math.max(value || 0, 0), 100))}
                    className="w-24"
                    placeholder="0"
                    decimalPlaces={2}
                    min={0}
                    max={100}
                  />
                ) : (
                  <span className="text-sm font-medium">{isv}%</span>
                )}
              </div>
              )}
              {isv > 0 && taxMode !== "added" && (
                <div className="flex justify-between items-center border-b pb-2 text-sm text-muted-foreground">
                  <span>{t("ficha_tecnica_isv_food_cost_step").replace("{percent}", String(isv))}</span>
                  <span className="font-mono">× (1 + {isv}%)</span>
                </div>
              )}
              {salesCommissionPercent > 0 && (
                <div className="flex justify-between items-center border-b pb-2 text-sm text-muted-foreground">
                  <span>{t("ficha_tecnica_calc_info_commission_title")}</span>
                  <span className="font-mono">
                    {pricingMethod === "food_cost" && isv > 0
                      ? `÷ (1 − ${salesCommissionPercent}% × (1 + ${isv}%))`
                      : `÷ (1 − ${salesCommissionPercent}%)`}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center pt-2 font-bold">
                <span>{isBarRecipe ? t("ficha_tecnica_sale_price_formula_bar_label") : t("ficha_tecnica_sale_price_formula_label")}</span>
                <span className="font-mono">
                  {calculations.foodCostPrice > 0 ? formatCurrency(calculations.foodCostPrice) : ""}
                </span>
              </div>
              {isv > 0 && calculations.foodCostIsvPerUnit > 0 && (
                <div className="flex justify-between items-center text-sm text-muted-foreground">
                  <span>{t("ficha_tecnica_isv_included_label").replace("{percent}", String(isv))}</span>
                  <span className="font-mono">{formatCurrency(calculations.foodCostIsvPerUnit)}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {[
                {
                  label: t("ficha_tecnica_item_public_services"),
                  value: calculations.publicServicesAmount,
                  percentage: publicServices,
                },
                { label: t("ficha_tecnica_item_marketing"), value: calculations.marketingAmount, percentage: marketing },
                {
                  label: t("ficha_tecnica_item_operational_costs"),
                  value: calculations.operationalCostsAmount,
                  percentage: operationalCosts,
                },
                {
                  label: t("ficha_tecnica_item_labor_costs"),
                  value: calculations.laborCostsAmount,
                  percentage: laborCosts,
                },
                ...(taxMode ? [] : [{ label: t("ficha_tecnica_item_isv"), value: calculations.isvAmount, percentage: isv }]),
                {
                  label: t("ficha_tecnica_item_net_profit"),
                  value: calculations.netProfitAmount,
                  percentage: contributionMargin,
                  // «Ganancia sobre costo» no es margen sobre la venta (docs/305): 30 % del
                  // costo es menos del 30 % del precio. Se muestra cuánto es del precio.
                  note:
                    calculations.finalPrice > 0 && calculations.yieldAmount > 0 && calculations.netProfitAmount > 0
                      ? t("ficha_tecnica_profit_of_price").replace(
                          "{percent}",
                          ((calculations.netProfitAmount / calculations.yieldAmount / calculations.finalPrice) * 100).toFixed(1),
                        )
                      : undefined,
                },
                ...(calculations.fixedCostAmount > 0
                  ? [
                      {
                        label: t("ficha_tecnica_item_fixed_cost"),
                        value: calculations.fixedCostAmount,
                        percentage: calculations.fixedCostPercentage,
                        note: undefined as string | undefined,
                      },
                    ]
                  : []),
              ].map((item: { label: string; value: number; percentage: number; note?: string }, index) => (
                <div key={index} className="flex justify-between items-center border-b pb-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span>{item.label}</span>
                    <span className="text-xs text-muted-foreground">({item.percentage.toFixed(2)}%)</span>
                    {item.note && <span className="text-xs text-muted-foreground">· {item.note}</span>}
                  </div>
                  <span className="font-mono">{item.value > 0 ? formatCurrency(item.value) : ""}</span>
                </div>
              ))}
              {taxMode && isv > 0 && <p className="text-sm text-muted-foreground">{t("ficha_tax_row")} ({isv} %)</p>}
              <div className="flex justify-between items-center pt-2 font-bold">
                <span>{t("ficha_tecnica_total_label")}</span>
                <span className="font-mono">
                  {calculations.calculatedSalePrice > 0 ? formatCurrency(calculations.calculatedSalePrice) : ""}
                </span>
              </div>
              {/* Gastos contados dos veces (docs/305): con los gastos reales del negocio ya
                  repartidos por plato, los rubros de servicios, marketing, operación y personal
                  pueden estar cobrando lo mismo otra vez. Se avisa y se ofrece dejarlos en 0. */}
              {/* Gastos reales del negocio (docs/341): explica por qué los rubros de gasto están en 0. */}
              {calculations.fixedCostAmount > 0 && publicServices + marketing + operationalCosts + laborCosts === 0 && (() => {
                const biz = businessId ? getBusinessById(businessId) : null
                if (!biz?.expenses) return null
                return (
                  <div className="flex items-start gap-2 rounded-md border border-info/40 bg-info-soft p-3 text-sm text-foreground" data-testid="ficha-fixed-cost-info">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                    <p>
                      {t("ficha_tecnica_fixed_cost_info")
                        .replace("{expenses}", formatCurrency(calculateTotalMonthlyExpenses(biz.expenses)))
                        .replace("{plates}", String(biz.estimatedMonthlyPlates ?? 0))
                        .replace("{perPlate}", formatCurrency(fixedCostPerPlateOf(biz)))}
                    </p>
                  </div>
                )
              })()}
              {calculations.fixedCostAmount > 0 && publicServices + marketing + operationalCosts + laborCosts > 0 && (
                <div className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm text-warning" data-testid="ficha-double-expenses">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                    <p>{t("ficha_tecnica_double_expenses_warning")}</p>
                  </div>
                  {isEditMode && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="self-start"
                      onClick={() => {
                        setPublicServices(0)
                        setMarketing(0)
                        setOperationalCosts(0)
                        setLaborCosts(0)
                      }}
                    >
                      {t("ficha_tecnica_double_expenses_fix")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>
        )}
      </Card>
      )}

      {seeCosts && chargesTax && taxProfile && !isSubRecipeSheet && (
        <PriceTaxSection
          profile={taxProfile}
          recipe={{ ...recipe, pricingMethod, isv, taxMode, taxCategoryId, salesCommissionPercent, customUnitPrice: parsePositiveOrUndefined(customPriceInput) }}
          price={calculations.finalPrice}
          suggestedPrice={calculations.recommendedPrice}
          unitCost={calculations.unitCost}
          editable={isEditMode}
          onPrice={handlePriceChange}
          onCategory={setTaxCategoryId}
          onAdopt={() => {
            // El precio de hoy se queda como está: lo que cambia es cuánto de él es impuesto.
            handlePriceChange(String(calculations.finalPrice))
            setSavedTaxMode("included")
          }}
        />
      )}

      {seeCosts && (
      <Card className="w-full mx-auto" data-tour="ficha-summary">
        <CardHeader className="px-3 sm:px-6">
          <CardTitle>{t("tour_ficha_summary_title")}</CardTitle>
        </CardHeader>
        <CardContent className="px-3 sm:px-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("ficha_tecnica_col_production_cost")}</TableHead>
                <TableHead>{t("ficha_tecnica_field_yield")}</TableHead>
                <TableHead>{t("ficha_tecnica_col_unit_cost")}</TableHead>
                <TableHead>{t("ficha_tecnica_col_unit_profit")}</TableHead>
                <TableHead>{t("ficha_tecnica_col_unit_sale_price")}</TableHead>
                <TableHead>{t("ficha_tecnica_col_total_sale_price")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-mono">
                  {calculations.productionCost > 0 ? formatCurrency(calculations.productionCost) : ""}
                </TableCell>
                <TableCell className="font-mono">
                  {calculations.yieldAmount > 0 ? compactRecipeQuantity(calculations.yieldAmount) : ""}
                </TableCell>
                <TableCell className="font-mono">
                  {calculations.unitCost > 0 ? formatCurrency(calculations.unitCost) : ""}
                </TableCell>
                <TableCell>
                  {pricingMethod === "food_cost" ? (
                    // Con Food Cost % el precio sale de costo ÷ % objetivo: la ganancia unitaria
                    // es un resultado (precio − costo − comisión), no un dato editable. Antes se
                    // mostraba la ganancia de los 6 rubros, que este método no usa (docs/137).
                    calculations.finalPrice > 0 ? (
                      <span className="font-mono">
                        {formatCurrency(
                          calculations.finalPrice -
                            calculations.unitCost -
                            calculations.commissionPerUnit -
                            calculations.foodCostIsvPerUnit,
                        )}
                      </span>
                    ) : (
                      ""
                    )
                  ) : isEditMode && calculations.yieldAmount > 0 ? (
                    <Input
                      type="number"
                      value={customUnitProfitInput}
                      onChange={(e) => handleUnitProfitChange(e.target.value)}
                      onBlur={handleUnitProfitBlur}
                      placeholder={calculations.calculatedUnitProfit.toFixed(2)}
                      className="w-24 font-mono"
                      step="0.01"
                      min="0"
                    />
                  ) : calculations.unitProfit > 0 ? (
                    <span className="font-mono">{formatCurrency(calculations.unitProfit)}</span>
                  ) : (
                    ""
                  )}
                </TableCell>
                <TableCell>
                  {isEditMode ? (
                    <div className="space-y-1">
                      <Input
                        type="number"
                        value={customPriceInput}
                        onChange={(e) => handlePriceChange(e.target.value)}
                        onBlur={handlePriceBlur}
                        placeholder={calculations.recommendedPrice.toFixed(2)}
                        className="w-24 font-mono"
                        step="0.01"
                        min="0"
                      />
                      {customPriceInput !== "" && (
                        <p className="text-xs text-muted-foreground whitespace-nowrap">
                          {t("ficha_tecnica_suggested_label")}: {formatCurrency(calculations.recommendedPrice)}
                        </p>
                      )}
                    </div>
                  ) : calculations.finalPrice > 0 ? (
                    <span className="font-mono">{formatCurrency(calculations.finalPrice)}</span>
                  ) : (
                    ""
                  )}
                </TableCell>
                <TableCell className="font-mono">
                  {calculations.totalSales > 0 ? formatCurrency(calculations.totalSales) : ""}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <div className="mt-4 flex flex-col sm:flex-row justify-between gap-4">
            <div className="w-full sm:w-1/2">
              <Table>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-bold">{t("ficha_tecnica_field_contribution_margin")}</TableCell>
                    <TableCell className="font-mono text-primary font-semibold">
                      {calculations.calculatedContributionMargin > 0
                        ? `${calculations.calculatedContributionMargin.toFixed(2)}%`
                        : ""}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
            <div className="w-full sm:w-1/2">
              <Table>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-bold">{t("ficha_tecnica_net_profit_total_sales_label")}</TableCell>
                    <TableCell className="font-mono">
                      {calculations.netProfit > 0 ? formatCurrency(calculations.netProfit) : ""}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="mt-4 w-full sm:w-1/2">
            <Table>
              <TableBody>
                <TableRow>
                  <TableCell className="font-bold">{isBarRecipe ? t("ficha_tecnica_beverage_cost_percent_label") : t("ficha_tecnica_food_cost_percent_label")}</TableCell>
                  <TableCell className="font-mono text-muted-foreground">
                    {calculations.foodCostPercent > 0 ? `${calculations.foodCostPercent.toFixed(2)}%` : ""}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      )}

      {isEditMode && (
        <div
          className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3 w-full mx-auto"
          data-tour="ficha-save"
        >
          {isNewRecipe && (
            <>
              {fromWelcome ? (
                // Desde la bienvenida (docs/413): la receta importada solo queda al guardarla.
                <p role="note" className="text-sm font-medium text-primary sm:mr-auto" data-testid="ficha-welcome-save-hint">
                  {t("ficha_welcome_save_hint")}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground sm:mr-auto">{t("ficha_tecnica_draft_autosave_hint")}</p>
              )}
              <Button variant="outline" onClick={() => setShowClearConfirm(true)} className="gap-2">
                <Eraser className="h-4 w-4" />
                {t("ficha_tecnica_clear_button")}
              </Button>
            </>
          )}
          <Button disabled={saving} onClick={handleSaveRecipe} className="px-8" data-journey="ficha-save-btn">
            {t("ficha_tecnica_save_recipe_button")}
          </Button>
        </div>
      )}

      <AlertDialog open={showClearConfirm} onOpenChange={setShowClearConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("ficha_tecnica_clear_confirm_title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("ficha_tecnica_clear_confirm_desc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common_cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleClearSheet}>{t("ficha_tecnica_clear_confirm_button")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showPaxSaveConfirm} onOpenChange={setShowPaxSaveConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("ficha_tecnica_pax_save_confirm_title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("ficha_tecnica_pax_save_confirm_desc")
                .replace("{oldYield}", compactRecipeQuantity(calculations.baseYield))
                .replace("{newYield}", compactRecipeQuantity(calculations.yieldAmount))}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1">
            <Label htmlFor="scaledCopyName">{t("ficha_tecnica_scale_copy_name")}</Label>
            <Input id="scaledCopyName" value={scaledCopyName} onChange={event => setScaledCopyName(event.target.value)} />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common_cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={!scaledCopyName.trim() || saving} onClick={handleConfirmPaxSave}>
              {t("ficha_tecnica_pax_save_confirm_button")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CalculationInfoDialog
        open={showCalculationInfo}
        onOpenChange={setShowCalculationInfo}
        productionCost={calculations.productionCost}
        yieldAmount={calculations.yieldAmount}
        unitCost={calculations.unitCost}
        paxModifier={paxModifier}
        paxMultiplier={calculations.paxMultiplier}
        pricingMethod={pricingMethod}
        taxMode={taxMode}
        targetFoodCostPercent={targetFoodCostPercent}
        percentages={{ publicServices, marketing, operationalCosts, laborCosts, isv, contributionMargin }}
        amounts={{
          publicServicesAmount: calculations.publicServicesAmount,
          marketingAmount: calculations.marketingAmount,
          operationalCostsAmount: calculations.operationalCostsAmount,
          laborCostsAmount: calculations.laborCostsAmount,
          isvAmount: calculations.isvAmount,
          netProfitAmount: calculations.netProfitAmount,
        }}
        unitProfit={calculations.unitProfit}
        gastrometricsPrice={calculations.gastrometricsPrice}
        foodCostPrice={calculations.foodCostPrice}
        finalPrice={calculations.finalPrice}
        salesCommissionPercent={salesCommissionPercent}
        totalSales={calculations.totalSales}
        netProfit={calculations.netProfit}
        calculatedContributionMargin={calculations.calculatedContributionMargin}
        foodCostPercent={calculations.foodCostPercent}
      />
    </div>
  )
}
