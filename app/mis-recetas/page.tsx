"use client"

import { compactRecipeQuantity } from "@/lib/recipe-quantity"
import { recipeMeasuredYield, scaleBaseYield } from "@/lib/yield-units"
import { getYieldUnitLabelFor } from "@/lib/ingredient-labels"
import { NextStepCard } from "@/components/next-step-card"
import { MIGRATION_PRICE_EVENT } from "@/lib/migration-price"
import { AuthGuard } from "@/components/auth-guard"
import { useState, useEffect, useMemo } from "react"
import dynamic from "next/dynamic"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { InfoHint } from "@/components/info-hint"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { StatAmount, STAT_AMOUNT_BOX } from "@/components/stat-amount"
import { StatStrip, StatStripItem } from "@/components/stat-strip"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { DetailPanel } from "@/components/detail-panel"
import { ActionHint } from "@/components/action-hint"
import { AdviceSignal,hasGuidanceFact,markGuidanceFact } from "@/lib/contextual-guidance/client"
import { isExampleRecipeName, isExampleIngredientName } from "@/lib/example-seed"
import { ChannelPricesDialog } from "@/components/channel-prices-dialog"

import {
  ArrowLeft,
  Search,
  Plus,
  Filter,
  Grid3X3,
  List,
  ChefHat,
  Trash2,
  ListChecks,
  Check,
  ChevronDown,
  ChevronUp,
  ArrowRightLeft,
  Store,
  CheckCircle,
  AlertTriangle,
  Eye,
  Edit,
  Copy,
  Upload,
  X,
  FileDown,
} from "lucide-react"

import { usePageFileDrop } from "@/components/global-file-drop"
import { takePendingFile } from "@/lib/pending-file"
import { Sidebar } from "@/components/sidebar"
import { MisRecetasTour } from "@/components/page-tours"
import { RecipeCard } from "@/components/recipe-card"
import { isBeverageCategory,isBeverageRecipe } from "@/lib/beverage"
import { createDishLabelResolver, type DishLabels } from "@/lib/diet"
import { dishTags as buildDishTags, proteinLabelKey } from "@/lib/dish-tags"
import { DIET_FILTERS, matchesDietFilter, type DietFilter } from "@/lib/diet-filter"
import { allergenLabelKey } from "@/lib/allergens"
import { DietIcon } from "@/components/icons/diet-icon"
import { useAuth } from "@/contexts/auth-context"
import { useFeatureAccess, useActiveMembership } from "@/lib/plan-access"
import { logActivity } from "@/lib/services/activity-log"
import { savedRecipeCreation, recipeFormat } from "@/lib/recipe-import/provenance"
import { BulkDeleteDialog, BulkMigrateDialog, BulkSelectBar, useBulkSelection } from "@/components/bulk-actions"
import { runBulkMigration } from "@/lib/subrecipe/bulk-migration"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { useNotification } from "@/hooks/use-notification"
import { formatCurrency } from "@/lib/currency"
import {
  updateRecipe,
  saveRecipeRows,
  deleteRecipe as deleteRecipeFromStorage,
  getTrashedRecipes,
  restoreRecipeFromTrash,
  permanentlyDeleteRecipe,
  getTrashDaysRemaining,
  ensureRecipesLoaded,
  useRecipes,
  useRecipesLoaded,
  ensureTrashLoaded,
  type TrashedRecipe,
} from "@/lib/storage/recipes"
import { SUBRECIPE_CLASSIFICATION, classifications as recipeClassifications } from "@/types/recipe"
import { currentUnitPrice, unitMarginPercent } from "@/lib/recipe-pricing"
import { recipeServingCost } from "@/lib/menu-cost"
import { useCanSeeCosts } from "@/components/cost-gate"
import { getClassificationLabel } from "@/lib/classification-labels"
import { useLanguage } from "@/contexts/language-context"
import { syncSubRecipeToIngredient, deleteSubRecipeIngredient } from "@/lib/subrecipe/core"
import { COPY_INGREDIENT, migrateCompleteRecipe, planIngredientMigration, type MigrationIngredientRow } from "@/lib/subrecipe/migration"
import { ensureIngredientsLoaded, getIngredients, useIngredients,useIngredientsLoaded } from "@/lib/storage/ingredients"
import { distinguishLabel, repeatedNames } from "@/lib/ingredient-match"
import type { Ingredient } from "@/types/ingredient"
import { useAllBusinesses } from "@/lib/storage/businesses"
import type { Recipe } from "@/types/recipe"
import type { Business } from "@/types/business"
import { getRecipeStepLabel } from "@/lib/recipe-step-labels"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Checkbox } from "@/components/ui/checkbox"
import { formatDate } from "@/lib/date-format"
import type { TranslationKey } from "@/lib/i18n/translations"

const RecipePDFExportDialog = dynamic(() => import("@/components/recipe-pdf-export-dialog").then((m) => m.RecipePDFExportDialog), { ssr: false })
const RecipeImportDialog = dynamic(() => import("@/components/recipe-import-dialog").then((m) => m.RecipeImportDialog), { ssr: false })
const RECIPE_PAGE_SIZE = 80

// Clasificaciones disponibles
// BUG CORREGIDO: esta lista era una copia local con valores que no coinciden con ninguna
// clasificación real (Ficha Técnica guarda"Línea caliente (Cuisine chaude)", etc., desde
// types/recipe.ts) — el filtro de clasificación nunca podía encontrar ninguna receta,
// silenciosamente. Ahora usa la misma lista canónica que Ficha Técnica.
const classificationFilterOptions = ["Todas", ...recipeClassifications]

// Opciones de ordenamiento
const sortOptions = [
  { value: "name-asc", labelKey: "ingredientes_sort_name_asc" },
  { value: "name-desc", labelKey: "ingredientes_sort_name_desc" },
  { value: "cost-asc", labelKey: "ingredientes_sort_cost_asc" },
  { value: "cost-desc", labelKey: "ingredientes_sort_cost_desc" },
  { value: "recent", labelKey: "ingredientes_sort_recent" },
  { value: "oldest", labelKey: "misrecetas_sort_oldest" },
  // Margen como en la Ficha (sin ISV y menos comisión, docs/190).
  { value: "margin-desc", labelKey: "misrecetas_sort_margin_desc" },
  { value: "margin-asc", labelKey: "misrecetas_sort_margin_asc" },
] as const

const marginOf = (r: Recipe) => {
  const unitCost = r.costPerServing || (r.totalCost || 0) / scaleBaseYield(r)
  return (r.unitPrice || 0) > 0 ? unitMarginPercent(r, r.unitPrice || 0, unitCost) : -Infinity
}

export default function MisRecetasPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business") || "main"
  const { isLoggedIn, authChecked, user } = useAuth()
  const { t, language } = useLanguage()
  // Costos y márgenes solo para quien puede verlos (docs/304).
  const seeCosts = useCanSeeCosts()
  const { showSuccess, showError, showInfo } = useNotification()
  const canAccessRecipes = useFeatureAccess("recipes")
  const sellsByChannel = useFeatureAccess("manual_sales")
  const [channelRecipe, setChannelRecipe] = useState<Recipe | null>(null)
  // Un invitado de equipo (sesión real, o la "Vista previa" que corre el propio dueño)
  // puede migrar HACIA el negocio/dashboard al que fue invitado, nunca hacia su propia
  // cuenta — "Dashboard Principal" (business_id null) es, por diseño de RLS
  // (0012_fix_owner_write_scope.sql: business_id is null and owner_id = auth.uid()),
  // inalcanzable para el dueño real de todos modos si quien migra no es él: la receta
  // terminaría en el espacio personal de quien migra, no en el del dueño, sin ningún
  // error visible. Se oculta esa opción para cualquier sesión que no sea el dueño real.
  const { active: previewActive, member: previewMember } = useActiveMembership()
  const isTeamPreview = previewActive && !!previewMember

  // Estados principales
  // A single scoped source stays reactive when auth invalidates an in-flight load,
  // when retry succeeds and when the active business changes. Never copy a cold
  // snapshot into local state: it can remain empty after the cache reloads.
  const recipes = useRecipes(businessId)
  const isLoading = !useRecipesLoaded(businessId)
  // Papelera de recetas (ver documento de continuidad) — retención de 30 días
  const [showTrashDialog, setShowTrashDialog] = useState(false)
  const [showRecipeImport, setShowRecipeImport] = useState(false)
  const [recipeImportMounted, setRecipeImportMounted] = useState(false)
  useEffect(() => { if (showRecipeImport) setRecipeImportMounted(true) }, [showRecipeImport])
  // ?imported=1: se acaba de guardar una receta importada → ofrecer la siguiente.
  const [justImported, setJustImported] = useState(false)
  useEffect(() => {
    if (searchParams.get("imported") !== "1") return
    setJustImported(true)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("imported")
    router.replace(params.size ? `/mis-recetas?${params}` : "/mis-recetas")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  useEffect(() => {
    const saved = searchParams.get("saved")
    if (!saved) return
    setSavedRecipeId(saved)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("saved")
    router.replace(params.size ? `/mis-recetas?${params}` : "/mis-recetas")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  // ?import=file: un libro de Excel que llega de Ingredientes → Importar con su receta (docs/394).
  const [recipeImportFile, setRecipeImportFile] = useState<File | null>(null)
  // Soltar un archivo en Mis Recetas abre Importar receta con ese archivo (docs/421).
  usePageFileDrop((file) => {
    setRecipeImportFile(file)
    setShowRecipeImport(true)
  }, !showRecipeImport)
  useEffect(() => {
    if (searchParams.get("import") !== "file") return
    const file = takePendingFile("recipe")
    const params = new URLSearchParams(searchParams.toString())
    params.delete("import")
    router.replace(params.size ? `/mis-recetas?${params}` : "/mis-recetas")
    if (!file) return
    setRecipeImportFile(file)
    setShowRecipeImport(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  // ?import=1 (desde "Tu camino" del Dashboard, docs/148): abre directo la importación.
  useEffect(() => {
    if (searchParams.get("import") !== "1") return
    setShowRecipeImport(true)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("import")
    router.replace(params.size ? `/mis-recetas?${params}` : "/mis-recetas")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  const [trashedRecipes, setTrashedRecipes] = useState<TrashedRecipe[]>([])
  // BUG CORREGIDO (hallazgo de un chequeo exhaustivo de la interfaz): dos clics
  // rapidos en "Restaurar" para la misma receta (el segundo antes de que la lista
  // de la papelera se actualizara) hacian que el segundo intento fallara con "No se
  // pudo restaurar la receta" (ya no estaba en la papelera) — un error real, aunque
  // inofensivo, en la consola. Este set bloquea un segundo clic mientras el primero
  // todavia esta en curso.
  const [restoringRecipeIds, setRestoringRecipeIds] = useState<Set<string>>(new Set())
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedClassification, setSelectedClassification] = useState("Todas")
  // Alérgenos y tipo de plato (docs/324).
  const [dietFilter, setDietFilter] = useState<DietFilter>("all")
  // Comida o bebidas (docs/272): las dos viven en el mismo catálogo.
  const [selectedKind, setSelectedKind] = useState<"all" | "food" | "drink">("all")
  const [sortBy, setSortBy] = useState("recent")
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [showFilters, setShowFilters] = useState(false)

  // Estados de diálogos
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [showMigrationDialog, setShowMigrationDialog] = useState(false)
  const [recipeToDelete, setRecipeToDelete] = useState<Recipe | null>(null)
  const [recipeToMigrate, setRecipeToMigrate] = useState<Recipe | null>(null)
  // BUG CORREGIDO: antes se leía con el getter síncrono getAllBusinesses() una sola vez
  // dentro del efecto de carga de recetas, corriendo en paralelo (no en secuencia) con la
  // carga real de negocios que dispara auth-context — si esa carga no había resuelto
  // todavía, la lista quedaba vacía para siempre en esta página (nunca se reintentaba), y
  // "Migrar" desaparecía del menú de cada receta sin ningún error visible. useAllBusinesses
  // es el hook reactivo (ver lib/storage/businesses.ts) que sí se actualiza solo.
  const allBusinesses = useAllBusinesses()
  const currentBusiness = allBusinesses.find((b) => b.id === businessId)
  const availableBusinesses = useMemo(
    () => allBusinesses.filter((b) => b.id !== businessId),
    [allBusinesses, businessId],
  )
  const [selectedTargetBusiness, setSelectedTargetBusiness] = useState<string>("")
  const [isMigrating, setIsMigrating] = useState(false)
  // docs/137: migrar con ingredientes y subrecetas (true) o solo la receta, eligiendo después
  // los ingredientes desde la base del negocio destino (false).
  const [migrateWithIngredients, setMigrateWithIngredients] = useState(true)
  // Mantener la copia igual a la original (docs/264): al guardar la original, se actualiza sola.
  const [migrateKeepSynced, setMigrateKeepSynced] = useState(false)
  // Ingredientes que el negocio destino no tiene igual (docs/264): para cada uno, copiarlo o
  // unirlo a uno que ya exista ahí. Si hay uno con el mismo nombre, se sugiere ese.
  const [migrationRows, setMigrationRows] = useState<MigrationIngredientRow[]>([])
  const [migrationTargetIngredients, setMigrationTargetIngredients] = useState<Ingredient[]>([])
  const [migrationChoices, setMigrationChoices] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!recipeToMigrate || !selectedTargetBusiness || !migrateWithIngredients) {
      setMigrationRows([])
      return
    }
    let cancelled = false
    Promise.all([ensureIngredientsLoaded(businessId), ensureIngredientsLoaded(selectedTargetBusiness)])
      .then(() => {
        if (cancelled) return
        const target = getIngredients(selectedTargetBusiness) || []
        const rows = planIngredientMigration(recipeToMigrate, getIngredients(businessId) || [], target)
        setMigrationTargetIngredients(target)
        setMigrationRows(rows)
        setMigrationChoices(Object.fromEntries(rows.filter((r) => !r.exactId).map((r) => [r.sourceId, r.sameName[0]?.id ?? COPY_INGREDIENT])))
      })
      .catch(() => null)
    return () => {
      cancelled = true
    }
  }, [recipeToMigrate, selectedTargetBusiness, migrateWithIngredients, businessId])
  const migrationPending = migrationRows.filter((r) => !r.exactId)
  const migrationRepeated = useMemo(() => repeatedNames(migrationTargetIngredients), [migrationTargetIngredients])
  // Hay algún destino válido si hay otros negocios visibles, o si el destino sería
  // "Dashboard Principal" y quien mira es de verdad el dueño (ver nota sobre isTeamPreview).
  const canMigrateAnywhere = availableBusinesses.length > 0 || (businessId !== "main" && !isTeamPreview)
  // Selección múltiple (docs/345): migrar o mandar a la papelera varias recetas de una vez.
  const bulk = useBulkSelection()
  const [showBulkMigrate, setShowBulkMigrate] = useState(false)
  const [showBulkDelete, setShowBulkDelete] = useState(false)
  const migrationTargets = useMemo(
    () => [
      ...(businessId !== "main" && !isTeamPreview ? [{ id: "main", name: t("misrecetas_main_dashboard") }] : []),
      ...availableBusinesses.map((b) => ({ id: b.id, name: b.name })),
    ],
    [businessId, isTeamPreview, availableBusinesses, t],
  )

  // Estado móvil
  const [isMobile, setIsMobile] = useState(false)

  // Panel lateral de opciones — se abre con doble clic en una receta
  const [detailsRecipe, setDetailsRecipe] = useState<Recipe | null>(null)
  // PDF desde el panel (docs/219).
  const [pdfRecipe, setPdfRecipe] = useState<Recipe | null>(null)
  // ?saved=<id>: se acaba de guardar esa receta en la Ficha Técnica (docs/219): se resalta
  // su tarjeta, sale un aviso y, la primera vez, una pista que invita a tocarla.
  const [savedRecipeId, setSavedRecipeId] = useState<string | null>(null)
  // Detectar si es móvil
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768)
    }

    checkMobile()
    window.addEventListener("resize", checkMobile)
    return () => window.removeEventListener("resize", checkMobile)
  }, [])

  // The storage hooks subscribe to write-through updates and auth-generation reloads.
  // Labels use the same live scoped ingredients; no delayed tick or stale diet map.
  const labelIngredients = useIngredients(businessId)
  const guidanceIngredientsReady=useIngredientsLoaded(businessId)
  const resolveLabels = useMemo(() => {
    const resolve = createDishLabelResolver(labelIngredients, recipes)
    const cache = new WeakMap<Recipe, DishLabels>()
    return (recipe: Recipe) => {
      let label = cache.get(recipe)
      if (!label) { label = resolve(recipe); cache.set(recipe, label) }
      return label
    }
  }, [recipes, labelIngredients])

  // Filtrar y ordenar recetas
  const filteredAndSortedRecipes = useMemo(() => {
    let filtered = recipes
    const query = searchQuery.toLowerCase()
    // Aplicar filtro de búsqueda
    if (searchQuery.length >= 2) {
      filtered = filtered.filter(
        (recipe) =>
          recipe.name.toLowerCase().includes(query) ||
          recipe.classification?.toLowerCase().includes(query) ||
          recipe.plate?.toLowerCase().includes(query),
      )
    }

    if (selectedKind !== "all") {
      filtered = filtered.filter((recipe) => (isBeverageRecipe(recipe) ? "drink" : "food") === selectedKind)
    }

    // Aplicar filtro de clasificación
    if (selectedClassification !== "Todas") {
      filtered = filtered.filter((recipe) => recipe.classification === selectedClassification)
    }

    if (dietFilter !== "all") {
      filtered = filtered.filter((recipe) => {
        return matchesDietFilter(resolveLabels(recipe), dietFilter)
      })
    }

    // Aplicar ordenamiento
    // Sorting the source state/cache in place invalidates memoized indices and alters
    // subsequent stable sort ties. Always sort a copy.
    const margins = /margin/.test(sortBy) ? new Map(filtered.map((r) => [r, marginOf(r)])) : undefined
    const dates = sortBy === "recent" || sortBy === "oldest" ? new Map(filtered.map((r) => [r, new Date(r.metadata?.updatedAt || 0).getTime()])) : undefined
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name-asc":
          return a.name.localeCompare(b.name)
        case "name-desc":
          return b.name.localeCompare(a.name)
        case "cost-asc":
          return (a.totalCost || 0) - (b.totalCost || 0)
        case "cost-desc":
          return (b.totalCost || 0) - (a.totalCost || 0)
        // BUG CORREGIDO: comparaba a.createdAt contra b.updatedAt (campos distintos entre
        // los dos lados), lo que no es un orden válido — el resultado era inestable en
        // cuanto una receta editada tenía updatedAt distinto de createdAt.
        case "recent":
          return dates!.get(b)! - dates!.get(a)!
        case "oldest":
          return dates!.get(a)! - dates!.get(b)!
        // Las recetas sin precio van siempre al final.
        case "margin-desc":
          return margins!.get(b)! - margins!.get(a)! || 0
        case "margin-asc": {
          const ma = margins!.get(a)!, mb = margins!.get(b)!
          if (ma === -Infinity || mb === -Infinity) return ma === mb ? 0 : ma === -Infinity ? 1 : -1
          return ma - mb
        }
        default:
          return 0
      }
    })

  }, [recipes, searchQuery, selectedClassification, selectedKind, sortBy, dietFilter, resolveLabels])
  const [visibleLimit, setVisibleLimit] = useState(RECIPE_PAGE_SIZE)
  useEffect(() => { setVisibleLimit(RECIPE_PAGE_SIZE) }, [businessId, searchQuery, selectedClassification, selectedKind, dietFilter, sortBy])
  const savedIndex = savedRecipeId ? filteredAndSortedRecipes.findIndex((r) => r.id === savedRecipeId) : -1
  const shownRecipes = useMemo(() => {
    const visible = filteredAndSortedRecipes.slice(0, visibleLimit)
    // Keep the freshly saved card reachable even if a different sort puts it
    // far down the list, without mounting thousands of intervening cards.
    if (savedIndex >= visibleLimit) visible.push(filteredAndSortedRecipes[savedIndex])
    return visible
  }, [filteredAndSortedRecipes, visibleLimit, savedIndex])
  const dishTagsById = useMemo(() => new Map(shownRecipes.map((r) => [r.id, buildDishTags(resolveLabels(r), t)])), [shownRecipes, resolveLabels, t])
  // Resalta y centra la tarjeta de la receta recién guardada unos segundos (docs/219).
  useEffect(() => {
    if (!savedRecipeId || isLoading) return
    const el = document.querySelector(`[data-recipe-card="${savedRecipeId}"]`)
    if (!el) return
    el.scrollIntoView({ block: "center", behavior: "smooth" })
    el.classList.add("ring-2", "ring-primary", "ring-offset-2")
    const timer = setTimeout(() => el.classList.remove("ring-2", "ring-primary", "ring-offset-2"), 5000)
    return () => clearTimeout(timer)
  }, [savedRecipeId, isLoading, savedIndex])

  const keepSelected = bulk.keepOnly
  useEffect(() => keepSelected(filteredAndSortedRecipes.map((r) => r.id)), [filteredAndSortedRecipes, keepSelected])

  // Calcular estadísticas
  const stats = useMemo(() => {
    const totalRecipes = recipes.length
    const subRecipes = recipes.filter((r) => r.classification === SUBRECIPE_CLASSIFICATION).length
    const avgCost = recipes.length > 0 ? recipes.reduce((sum, r) => sum + (r.totalCost || 0), 0) / recipes.length : 0
    const totalValue = recipes.reduce((sum, r) => sum + (r.totalCost || 0), 0)

    return { totalRecipes, subRecipes, avgCost, totalValue }
  }, [recipes])

  // Function to check if ingredient exists in target database
  // Manejar migración
  const handleMigration = async () => {
    if (!selectedTargetBusiness || !recipeToMigrate) {
      showError(t("misrecetas_toast_select_target_title"), t("misrecetas_toast_select_target_desc"))
      return
    }

    try {
      setIsMigrating(true)
      console.log("🚀 Iniciando migración de receta:", recipeToMigrate.name)

      // Usar la función mejorada de migración completa
      const migrationResult = await migrateCompleteRecipe(recipeToMigrate, businessId, selectedTargetBusiness, undefined, {
        includeIngredients: migrateWithIngredients,
        ingredientChoices: migrateWithIngredients ? migrationChoices : undefined,
        keepSynced: migrateKeepSynced,
      })

      if (!migrationResult.success || !migrationResult.migratedRecipe) {
        throw new Error(migrationResult.error || t("misrecetas_toast_migration_error_fallback"))
      }

      const { migratedRecipe, migratedIngredients, migratedSubRecipes, skippedIngredients } = migrationResult

      if (recipeToMigrate.classification === SUBRECIPE_CLASSIFICATION || recipeToMigrate.isSubRecipe) {
        await syncSubRecipeToIngredient(migratedRecipe, selectedTargetBusiness)
        console.log("✅ Subreceta sincronizada en destino")
      }

      window.dispatchEvent(
        new CustomEvent("recipesUpdated", {
          detail: {
            businessId: selectedTargetBusiness,
            action: "migrated",
          },
        }),
      )

      const targetBusinessForSheet = selectedTargetBusiness
      setShowMigrationDialog(false)
      setRecipeToMigrate(null)
      setSelectedTargetBusiness("")

      if (!migrateWithIngredients) {
        // Solo la receta: se abre su Ficha Técnica en el negocio destino para elegir los
        // ingredientes desde la base de ese negocio.
        if (user) {
          logActivity({
            user,
            businessId: targetBusinessForSheet !== "main" ? targetBusinessForSheet : null,
            module: "recetas",
            action: "migrated",
            entityLabel: `"${recipeToMigrate.name}"`,
            metadata: { kind: recipeToMigrate.classification === SUBRECIPE_CLASSIFICATION || recipeToMigrate.isSubRecipe ? "subrecipe" : "dish" },
          })
        }
        showSuccess(
          t("misrecetas_toast_migration_success_title"),
          t("misrecetas_toast_migration_recipe_only_desc").replace("{name}", recipeToMigrate.name),
        )
        setMigrateWithIngredients(true)
        router.push(`/ficha-tecnica/${migratedRecipe.id}?business=${encodeURIComponent(targetBusinessForSheet)}&mode=edit`)
        return
      }

      let message = t("misrecetas_toast_migration_success_desc").replace("{name}", recipeToMigrate.name)
      if (migratedSubRecipes.length > 0) {
        const subrecipesLine =
          migratedSubRecipes.length === 1
            ? t("misrecetas_toast_migration_subrecipes_one")
            : t("misrecetas_toast_migration_subrecipes_other").replace("{count}", String(migratedSubRecipes.length))
        message += `\n• ${subrecipesLine}`
      }
      if (migratedIngredients.length > 0) {
        message += `\n• ${t("misrecetas_toast_migration_ingredients_line").replace("{count}", String(migratedIngredients.length))}`
      }
      if (skippedIngredients.length > 0) {
        message += `\n• ${t("misrecetas_toast_migration_skipped_line").replace("{count}", String(skippedIngredients.length))}`
      }
      if (recipeToMigrate.classification === SUBRECIPE_CLASSIFICATION || recipeToMigrate.isSubRecipe) {
        message += `\n• ${t("misrecetas_toast_migration_subrecipe_ingredient_line")}`
      }

      if (user) {
        const targetLabel =
          selectedTargetBusiness === "main"
            ? t("misrecetas_main_dashboard")
            : availableBusinesses.find((b) => b.id === selectedTargetBusiness)?.name || selectedTargetBusiness
        logActivity({
          user,
          businessId: selectedTargetBusiness !== "main" ? selectedTargetBusiness : null,
          module: "recetas",
          action: "migrated",
          entityLabel: `"${recipeToMigrate.name}" → ${targetLabel}`,
          metadata: { kind: recipeToMigrate.classification === SUBRECIPE_CLASSIFICATION || recipeToMigrate.isSubRecipe ? "subrecipe" : "dish" },
        })
      }

      showSuccess(t("misrecetas_toast_migration_success_title"), message)
      // Precio en el negocio de destino (docs/341): si cambia, se pregunta cuál usar.
      if (migratedRecipe && selectedTargetBusiness !== "main") {
        window.dispatchEvent(new CustomEvent(MIGRATION_PRICE_EVENT, { detail: { businessId: selectedTargetBusiness, recipeIds: [migratedRecipe.id] } }))
      }
      console.log("✅ Migración completada exitosamente")
    } catch (error) {
      console.error("❌ Error migrating recipe:", error)
      showError(t("misrecetas_toast_migration_error_title"), error instanceof Error ? error.message : t("misrecetas_toast_migration_error_fallback"))
    } finally {
      setIsMigrating(false)
    }
  }

  // Manejar eliminación
  const handleDelete = (recipe: Recipe) => {
    setRecipeToDelete(recipe)
    setShowDeleteDialog(true)
  }

  const confirmDelete = async () => {
    if (!recipeToDelete) return

    try {
      const success = await deleteRecipeFromStorage(recipeToDelete.id, businessId)

      if (!success) {
        throw new Error("No se pudo eliminar la receta")
      }

      if (recipeToDelete.classification === SUBRECIPE_CLASSIFICATION || recipeToDelete.isSubRecipe) {
        await deleteSubRecipeIngredient(recipeToDelete.id, businessId)
      }


      window.dispatchEvent(
        new CustomEvent("recipesUpdated", {
          detail: {
            businessId,
            action: "delete",
            recipeId: recipeToDelete.id,
          },
        }),
      )

      showSuccess(t("misrecetas_toast_delete_success_title"), t("misrecetas_toast_delete_success_desc"))
      setShowDeleteDialog(false)
      setRecipeToDelete(null)
    } catch (error) {
      console.error("Error deleting recipe:", error)
      showError(t("ingredientes_toast_delete_error_title"), t("misrecetas_toast_delete_error_desc"))
    }
  }

  // Papelera de recetas (ver documento de continuidad)
  const openTrash = async () => {
    await ensureTrashLoaded(businessId)
    setTrashedRecipes(getTrashedRecipes(businessId))
    setShowTrashDialog(true)
  }

  const handleRestore = async (recipeId: string) => {
    if (restoringRecipeIds.has(recipeId)) return
    setRestoringRecipeIds((prev) => new Set(prev).add(recipeId))
    try {
      const success = await restoreRecipeFromTrash(recipeId, businessId)
      if (!success) throw new Error("No se pudo restaurar la receta")

      setTrashedRecipes(getTrashedRecipes(businessId))
      showSuccess(t("misrecetas_toast_restore_success_title"), t("misrecetas_toast_restore_success_desc"))
    } catch (error) {
      console.error("Error restoring recipe:", error)
      showError(t("misrecetas_toast_restore_error_title"), t("misrecetas_toast_restore_error_desc"))
    } finally {
      setRestoringRecipeIds((prev) => {
        const next = new Set(prev)
        next.delete(recipeId)
        return next
      })
    }
  }

  const handlePermanentDelete = async (recipeId: string) => {
    try {
      const success = await permanentlyDeleteRecipe(recipeId, businessId)
      if (!success) throw new Error("No se pudo eliminar la receta")

      setTrashedRecipes(getTrashedRecipes(businessId))
      showSuccess(t("misrecetas_toast_permanent_delete_success_title"), t("negocios_delete_confirm_irreversible"))
    } catch (error) {
      console.error("Error permanently deleting recipe:", error)
      showError(t("ingredientes_toast_delete_error_title"), t("misrecetas_toast_permanent_delete_error_desc"))
    }
  }

  // Manejar duplicación
  const handleDuplicate = async (recipe: Recipe) => {
    try {
      const duplicatedRecipe: Recipe = {
        ...recipe,
        id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: `${recipe.name} ${t("misrecetas_duplicate_suffix")}`,
        businessId,
        metadata: {
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          version: 1,
          copiedFrom: recipe.id,
        },
      }

      await saveRecipeRows([duplicatedRecipe], businessId, user?.id)
      if (user) logActivity({ user, businessId: businessId !== "main" ? businessId : null, module: "recetas", entityLabel: duplicatedRecipe.name, ...savedRecipeCreation(duplicatedRecipe, false, "copia") })

      window.dispatchEvent(
        new CustomEvent("recipesUpdated", {
          detail: {
            businessId,
            action: "duplicate",
            recipeId: duplicatedRecipe.id,
          },
        }),
      )

      showSuccess(t("misrecetas_toast_duplicate_success_title"), t("misrecetas_toast_duplicate_success_desc"))
    } catch (error) {
      console.error("Error duplicating recipe:", error)
      showError(t("misrecetas_toast_duplicate_error_title"), t("misrecetas_toast_duplicate_error_desc"))
    }
  }

  // Manejar migración desde card
  const handleMigrateFromCard = (recipe: Recipe) => {
    setRecipeToMigrate(recipe)
    setShowMigrationDialog(true)
  }

  const handleEdit = (recipe: Recipe) => {
    router.push(`/ficha-tecnica/${recipe.id}?business=${businessId}&mode=edit`)
  }

  const handleView = (recipe: Recipe) => {
    router.push(`/ficha-tecnica/${recipe.id}?business=${businessId}&mode=view`)
  }

  if (!authChecked) {
    return null
  }

  // Sin sesión: AuthGuard espera a saber si la hay y, si no, manda a /login (antes: un texto
  // sin botón, que además se veía un instante con la sesión abierta mientras cargaba).
  if (!isLoggedIn) return <AuthGuard>{null}</AuthGuard>

  if (canAccessRecipes === null) {
    return null
  }

  if (!canAccessRecipes) {
    return <AdminRestrictedPage sectionName={t("nav_mis_recetas")} />
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex-1 min-w-0 p-2 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto">
          <MisRecetasTour onOpenImport={() => setShowRecipeImport(true)} hasRecipes={!isLoading && recipes.length > 0} />
          {(showRecipeImport || recipeImportMounted) && <RecipeImportDialog
            open={showRecipeImport}
            onOpenChange={(o) => {
              setShowRecipeImport(o)
              if (!o) setRecipeImportFile(null)
            }}
            businessId={businessId}
            initialFile={recipeImportFile}
          />}
          {justImported && (
            <div className="mb-4 rounded-lg border border-primary/40 bg-primary-soft/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-foreground">{t("misrecetas_imported_title")}</p>
                <p className="text-xs text-text-3">{t("misrecetas_imported_desc")}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  onClick={() => {
                    setJustImported(false)
                    setShowRecipeImport(true)
                  }}
                >
                  <Upload className="h-4 w-4 mr-1.5" />
                  {t("misrecetas_imported_cta")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setJustImported(false)} aria-label={t("common_close")}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
          {/* Header Section - Responsivo */}
          <div className="flex flex-col gap-4 md:gap-6 mb-6 md:mb-8">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 md:gap-4">
              <div className="flex items-center gap-2 md:gap-4 w-full lg:w-auto">
                <Link href={businessId !== "main" ? `/business/${businessId}` : "/dashboard"}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 md:gap-2 hover:bg-accent hover:text-accent-foreground transition-all duration-200 p-2 md:p-3"
                  >
                    <ArrowLeft className="h-3 w-3 md:h-4 md:w-4" />
                    <span className="hidden sm:inline">{t("common_back")}</span>
                  </Button>
                </Link>
                <div className="flex-1 lg:flex-none" data-tour="recetas-header">
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl md:text-2xl lg:text-3xl font-bold text-foreground tracking-tight">
                      {t("nav_mis_recetas")}
                    </h1>
                    <InfoHint about={t("nav_mis_recetas")}>{t("misrecetas_subtitle")}</InfoHint>
                  </div>
                </div>
              </div>

              {/* En el teléfono, rejilla de 2 columnas con «Nueva receta» a todo el ancho (docs/371). */}
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center lg:w-auto lg:justify-end">
                <Link href={`/ficha-tecnica${businessId ? `?business=${businessId}` : ""}`} className="col-span-2 sm:col-span-1">
                  <Button data-tour="recetas-new" className="h-auto min-h-11 w-full gap-2 whitespace-normal py-2 [overflow-wrap:anywhere]">
                    <Plus className="h-4 w-4" />
                    {t("dashboard_new_recipe")}
                  </Button>
                </Link>

                {/* Importar una receta escrita (docs/145): texto pegado o archivo. Crear a
                    mano sigue siendo el botón principal de al lado. */}
                {/* Crear, importar, duplicar, migrar y borrar recetas piden «Ver costos» (docs/381). */}
                {seeCosts && (
                <Button
                  data-tour="recetas-import"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowRecipeImport(true)}
                  className="h-auto min-h-11 min-w-0 gap-1.5 whitespace-normal px-2 py-2 [overflow-wrap:anywhere] sm:px-3"
                >
                  <Upload className="h-4 w-4" />
                  <span className="min-w-0">{t("recipe_import_button")}</span>
                </Button>
                )}

                {/* BUG CORREGIDO: openTrash() antes solo estaba conectado a un botón dentro
 del estado vacío"0 resultados"— cualquier negocio con recetas visibles
 no tenía forma de llegar a la Papelera. Ahora es un botón permanente aquí. */}
                <Button
                  data-tour="recetas-trash"
                  variant="outline"
                  size="sm"
                  onClick={openTrash}
                  className="h-auto min-h-11 min-w-0 gap-1.5 whitespace-normal px-2 py-2 [overflow-wrap:anywhere] sm:px-3"
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="min-w-0">{t("misrecetas_trash")}</span>
                </Button>

                {recipes.length > 0 && (
                  <Button
                    data-tour="recetas-select"
                    variant={bulk.active ? "selected" : "outline"}
                    size="sm"
                    onClick={bulk.active ? bulk.stop : bulk.start}
                    aria-pressed={bulk.active}
                    className="h-auto min-h-11 min-w-0 gap-1.5 whitespace-normal px-2 py-2 [overflow-wrap:anywhere] sm:px-3"
                  >
                    <ListChecks className="h-4 w-4" />
                    <span className="min-w-0">{t("bulk_select")}</span>
                  </Button>
                )}

                {/* Botón de filtros móvil */}
                {isMobile && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowFilters(!showFilters)}
                    aria-expanded={showFilters}
                    className="h-auto min-h-11 min-w-0 gap-1.5 whitespace-normal px-2 py-2 [overflow-wrap:anywhere] sm:px-3"
                  >
                    <Filter className="h-4 w-4" />
                    <span className="min-w-0">{t("misrecetas_filters_button")}</span>
                    {showFilters ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </Button>
                )}
              </div>
            </div>

            {/* Cifras en una franja (identidad «Oficio de cocina», docs/371). */}
            <div data-tour="recetas-stats">
              <StatStrip>
                <StatStripItem value={stats.totalRecipes} label={t("ingredientes_stat_total")} />
                <StatStripItem value={stats.subRecipes} label={t("ingredientes_stat_subrecipes")} />
                {seeCosts && <StatStripItem value={<StatAmount value={formatCurrency(stats.avgCost)} />} label={t("ingredientes_stat_avg_cost")} />}
                {seeCosts && <StatStripItem value={<StatAmount value={formatCurrency(stats.totalValue)} />} label={t("ingredientes_stat_total_value")} />}
              </StatStrip>
            </div>

            <NextStepCard place="recipes" businessId={businessId} />

            {/* Búsqueda y filtros sin caja (identidad «Oficio de cocina», docs/371). */}
            <div>
              <div>
                {/* Búsqueda siempre visible */}
                <div className="flex flex-col gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                    <Input
                      type="text"
                      placeholder={t("misrecetas_search_placeholder")}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-10"
                    />
                  </div>

                  {/* Filtros - Colapsables en móvil */}
                  <div
                    className={`${isMobile && !showFilters ? "hidden" : "flex"} flex-col md:flex-row gap-2 md:gap-3`}
                  >
                    <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 flex-1">
                      <Select value={selectedKind} onValueChange={(v) => setSelectedKind(v as "all" | "food" | "drink")}>
                        <SelectTrigger className="w-full sm:w-44" aria-label={t("bev_kind_title")} data-tour="recetas-kind-filter">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">{t("recetas_kind_all")}</SelectItem>
                          <SelectItem value="food">{t("bev_kind_food")}</SelectItem>
                          <SelectItem value="drink">{t("bev_kind_drink")}</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={selectedClassification} onValueChange={setSelectedClassification}>
                        <SelectTrigger className="w-full sm:w-48">
                          <Filter className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {classificationFilterOptions.map((classification) => (
                            <SelectItem key={classification} value={classification}>
                              {classification === "Todas"
                                ? t("inventario_filter_all_feminine")
                                : getClassificationLabel(
                                    classification as (typeof recipeClassifications)[number],
                                    language,
                                  )}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select value={dietFilter} onValueChange={(v) => {if(user?.id&&v!=="all")markGuidanceFact(user.id,businessId,"recipe-diet-filter-used");setDietFilter(v as DietFilter)}}>
                        <SelectTrigger className="w-full sm:w-52" aria-label={t("diet_filter_label")} data-tour="recetas-diet-filter">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {DIET_FILTERS.map((f) => (
                            <SelectItem key={f.id} value={f.id}>
                              <span className="flex items-center gap-2">
                                {f.icon && <DietIcon k={f.icon} className="h-4 w-4 text-primary" />}
                                {f.id === "all"
                                  ? t("diet_filter_all")
                                  : f.kind === "without"
                                    ? t("diet_filter_without").replace("{x}", t(allergenLabelKey(f.allergen!)))
                                    : f.kind === "protein"
                                      ? t("diet_filter_with").replace("{x}", t(proteinLabelKey(f.protein!)))
                                      : t(f.label!)}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select value={sortBy} onValueChange={setSortBy}>
                        <SelectTrigger className="w-full sm:w-56">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {sortOptions.filter((o) => seeCosts || !/cost|margin/.test(o.value)).map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {t(option.labelKey)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* View Mode Toggle - Solo en desktop */}
                    <div className="hidden md:flex items-center gap-2">
                      <Button
                        variant={viewMode === "grid" ? "outline" : "ghost"}
                        size="sm"
                        aria-pressed={viewMode === "grid"}
                        onClick={() => setViewMode("grid")}
                        className="gap-2"
                      >
                        <Grid3X3 className="h-4 w-4" />
                        {t("misrecetas_view_grid")}
                      </Button>
                      <Button
                        variant={viewMode === "list" ? "outline" : "ghost"}
                        size="sm"
                        aria-pressed={viewMode === "list"}
                        onClick={() => setViewMode("list")}
                        className="gap-2"
                      >
                        <List className="h-4 w-4" />
                        {t("misrecetas_view_list")}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Conteo y filtros activos: una línea fina, sin caja (docs/371). */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-border pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-foreground">
                  {t("misrecetas_results_count").replace("{count}", String(filteredAndSortedRecipes.length))}
                </span>
                {selectedClassification !== "Todas" && (
                  <Badge
                    variant="outline"
                    className="text-xs"
                  >
                    {getClassificationLabel(selectedClassification as (typeof recipeClassifications)[number], language)}
                  </Badge>
                )}
                {searchQuery && (
                  <Badge
                    variant="outline"
                    className="text-xs"
                  >
                    {t("misrecetas_search_badge").replace(
                      "{query}",
                      searchQuery.length > 20 ? searchQuery.substring(0, 20) + "..." : searchQuery,
                    )}
                  </Badge>
                )}
              </div>
              <div className="text-xs md:text-sm text-muted-foreground">
                {isMobile
                  ? t("misrecetas_mobile_results_count").replace("{count}", String(filteredAndSortedRecipes.length))
                  : t("misrecetas_showing_count")
                      .replace("{shown}", String(shownRecipes.length))
                      .replace("{total}", String(recipes.length))}
              </div>
            </div>
          </div>

          {/* Main Content */}
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16" role="status">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" aria-hidden="true" />
              <p>{t("common_loading")}</p>
              <Button variant="outline" onClick={() => void ensureRecipesLoaded(businessId)}>{t("admin_ui_retry")}</Button>
            </div>
          ) : filteredAndSortedRecipes.length === 0 ? (
            <Card className="border-border bg-card">
              <CardContent className="flex flex-col items-center justify-center py-12 md:py-16">
                <ChefHat className="h-12 w-12 md:h-16 md:w-16 text-muted-foreground mb-4 md:mb-6" />
                <h3 className="text-lg md:text-xl font-semibold mb-2 md:mb-3 text-foreground text-center">
                  {recipes.length === 0 ? t("misrecetas_empty_no_recipes_title") : t("misrecetas_empty_not_found_title")}
                </h3>
                <p className="text-muted-foreground text-center mb-6 md:mb-8 text-sm md:text-base px-4">
                  {recipes.length === 0
                    ? t("misrecetas_empty_no_recipes_desc")
                    : t("ingredientes_empty_not_found_desc")}
                </p>
                <div className="flex flex-col sm:flex-row gap-3 md:gap-4">
                  {/* Sin recetas: traer las que ya tiene es lo más rápido (docs/148); crear
                      desde cero queda al lado. */}
                  {recipes.length === 0 && (
                    <Button
                      onClick={() => setShowRecipeImport(true)}
                      className="w-full sm:w-auto"
                    >
                      <Upload className="h-4 w-4 mr-2" />
                      {t("recipe_import_button")}
                    </Button>
                  )}
                  <Link href={`/ficha-tecnica${businessId ? `?business=${businessId}` : ""}`}>
                    <Button
                      variant={recipes.length === 0 ? "outline" : "default"}
                      className="w-full sm:w-auto"
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      {recipes.length === 0 ? t("misrecetas_create_first") : t("dashboard_new_recipe")}
                    </Button>
                  </Link>
                  {recipes.length > 0 && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchQuery("")
                        setSelectedClassification("Todas")
                      }}
                      className="w-full sm:w-auto"
                    >
                      {t("ingredientes_clear_filters_button")}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={openTrash}
                    className="w-full sm:w-auto"
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    {t("misrecetas_trash")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
            {bulk.active && <p className="mb-3 text-sm text-muted-foreground">{t("bulk_hint")}</p>}
            <div
              className={`grid gap-4 md:gap-6 ${
                viewMode === "grid" ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "grid-cols-1"
              } ${bulk.active ? "pb-28" : ""}`}
            >
              {shownRecipes.map((recipe) => (
                <div key={recipe.id} className={`relative min-w-0${bulk.active ? " pl-10" : ""}`}>
                <RecipeCard
                  recipe={recipe}
                  businessId={businessId}
                  viewMode={isMobile ? "list" : viewMode}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onDuplicate={handleDuplicate}
                  onView={handleView}
                  onMigrate={canMigrateAnywhere ? handleMigrateFromCard : undefined}
                  onOpenDetails={setDetailsRecipe}
                  dishTags={dishTagsById.get(recipe.id)}
                />
                {bulk.active && (
                  <button
                    type="button"
                    onClick={() => bulk.toggle(recipe.id)}
                    aria-pressed={bulk.ids.has(recipe.id)}
                    aria-label={t("bulk_select_item").replace("{name}", recipe.name)}
                    className={`absolute inset-0 z-10 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      bulk.ids.has(recipe.id) ? "bg-primary/10 ring-2 ring-primary" : "hover:bg-primary/5"
                    }`}
                  >
                    {/* La casilla va en su propia columna a la izquierda: nunca encima del nombre (docs/390). */}
                    <span
                      data-bulk-check=""
                      className={`absolute left-3 top-3 flex h-6 w-6 items-center justify-center rounded-md border-2 ${
                        bulk.ids.has(recipe.id) ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50 bg-card"
                      }`}
                    >
                      {bulk.ids.has(recipe.id) && <Check className="h-4 w-4" />}
                    </span>
                  </button>
                )}
                </div>
              ))}
            </div>
            {shownRecipes.length < filteredAndSortedRecipes.length && (
              <div className="flex justify-center mt-4">
                <Button variant="outline" className="min-h-11 whitespace-normal" onClick={() => setVisibleLimit((n) => n + RECIPE_PAGE_SIZE)} data-testid="recipes-show-more">
                  {t("catalog_show_more").replace("{shown}", String(shownRecipes.length)).replace("{total}", String(filteredAndSortedRecipes.length))}
                </Button>
              </div>
            )}
            </>
          )}
        </div>
      </div>

      {/* Selección múltiple (docs/345) */}
      {bulk.active && (
        <BulkSelectBar
          count={bulk.ids.size}
          total={filteredAndSortedRecipes.length}
          onSelectAll={() => bulk.setAll(filteredAndSortedRecipes.map((r) => r.id))}
          onClear={bulk.clear}
          onDone={bulk.stop}
          onMigrate={canMigrateAnywhere && seeCosts && migrationTargets.length > 0 ? () => setShowBulkMigrate(true) : undefined}
          onDelete={seeCosts ? () => setShowBulkDelete(true) : undefined}
          deleteLabel={t("bulk_recipes_trash")}
        />
      )}
      <BulkMigrateDialog
        open={showBulkMigrate}
        onOpenChange={setShowBulkMigrate}
        count={bulk.ids.size}
        description={t("bulk_recipes_migrate_desc")}
        targets={migrationTargets}
        run={async (targetId, onProgress) => {
          const res = await runBulkMigration({
            sourceBusinessId: businessId,
            targetBusinessId: targetId,
            recipeIds: [...bulk.ids],
            includeLooseIngredients: false,
            onProgress: (done, total) => onProgress(done, total),
          })
          if (user && res.migrated > 0) {
            logActivity({
              user,
              businessId: targetId !== "main" ? targetId : null,
              module: "recetas",
              action: "migrated",
              entityLabel: `→ ${migrationTargets.find((b) => b.id === targetId)?.name ?? targetId}`,
              metadata: { count: res.migrated, bulk: true },
            })
          }
          if (targetId !== "main" && res.recipeIds.length > 0) {
            window.dispatchEvent(new CustomEvent(MIGRATION_PRICE_EVENT, { detail: { businessId: targetId, recipeIds: res.recipeIds } }))
          }
          bulk.stop()
          return { done: res.migrated, skipped: res.skipped, failed: res.failed }
        }}
      />
      <BulkDeleteDialog
        open={showBulkDelete}
        onOpenChange={setShowBulkDelete}
        title={t("bulk_recipes_delete_title").replace("{count}", String(bulk.ids.size))}
        description={t("bulk_recipes_delete_desc")}
        confirmLabel={t("bulk_recipes_trash")}
        onConfirm={async () => {
          const chosen = recipes.filter((r) => bulk.ids.has(r.id))
          let moved = 0
          for (const recipe of chosen) {
            if (!(await deleteRecipeFromStorage(recipe.id, businessId))) continue
            moved++
            if (recipe.classification === SUBRECIPE_CLASSIFICATION || recipe.isSubRecipe) {
              await deleteSubRecipeIngredient(recipe.id, businessId)
            }
          }
              window.dispatchEvent(new CustomEvent("recipesUpdated", { detail: { businessId, action: "delete" } }))
          if (user && moved > 0) {
            logActivity({
              user,
              businessId: businessId !== "main" ? businessId : null,
              module: "recetas",
              action: "deleted",
              entityLabel: t("bulk_recipes_deleted").replace("{count}", String(moved)),
              metadata: { count: moved, bulk: true },
            })
          }
          showSuccess(t("misrecetas_toast_delete_success_title"), t("bulk_recipes_deleted").replace("{count}", String(moved)))
          setShowBulkDelete(false)
          bulk.stop()
        }}
      >
        {recipes.some((r) => bulk.ids.has(r.id) && (r.classification === SUBRECIPE_CLASSIFICATION || r.isSubRecipe)) && (
          <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">{t("bulk_recipes_delete_subrecipes")}</p>
        )}
      </BulkDeleteDialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="bg-card border-border max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
                            {t("ingredientes_delete_dialog_title")}
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-muted-foreground text-sm md:text-base">
              {t("misrecetas_delete_confirm_prefix")} <strong>"{recipeToDelete?.name}"</strong>
              {t("misrecetas_delete_confirm_suffix")}
            </p>
            {recipeToDelete?.classification === SUBRECIPE_CLASSIFICATION && (
              <Alert className="mt-4 border-warning/30 bg-warning-soft">
                <AlertTriangle className="h-4 w-4 text-warning" />
                <AlertDescription className="text-warning">
                  <strong>{t("misrecetas_delete_subrecipe_note_label")}</strong> {t("misrecetas_delete_subrecipe_note_desc")}
                </AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowDeleteDialog(false)
                setRecipeToDelete(null)
              }}
              className="w-full sm:w-auto"
            >
              {t("common_cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              className="bg-destructive hover:bg-destructive/90 w-full sm:w-auto"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              {t("common_delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Migration Dialog */}
      <Dialog open={showMigrationDialog} onOpenChange={setShowMigrationDialog}>
        <DialogContent className="bg-card border-border max-w-md">
          <DialogHeader>
            <DialogTitle className="text-foreground flex items-center gap-2">
                            {t("misrecetas_migration_dialog_title")}
            </DialogTitle>
            <DialogDescription>
              <p className="text-base text-foreground mt-2">
                {t("misrecetas_migration_dialog_prefix")} <strong>"{recipeToMigrate?.name}"</strong>{" "}
                {t("misrecetas_migration_dialog_suffix")}
              </p>
              {migrateWithIngredients && (
              <Alert className="mt-4 border-info/30 bg-info-soft">
                <CheckCircle className="h-4 w-4 text-info" />
                <AlertDescription className="text-info">
                  <p className="text-sm font-medium mb-1.5">{t("misrecetas_migration_all_together_title")}</p>
                  <ul className="list-disc list-inside space-y-1 text-sm">
                    <li>{t("misrecetas_migration_bullet_copy")}</li>
                    <li>{t("misrecetas_migration_bullet_ingredients")}</li>
                    <li>{t("misrecetas_migration_bullet_subrecipes")}</li>
                    <li>{t("misrecetas_migration_bullet_indicator")}</li>
                    {recipeToMigrate?.classification === SUBRECIPE_CLASSIFICATION && (
                      <li>{t("misrecetas_migration_bullet_subrecipe_ingredient")}</li>
                    )}
                  </ul>
                </AlertDescription>
              </Alert>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium mb-1">{t("misrecetas_migration_ingredients_question")}</legend>
              <RadioGroup
                value={migrateWithIngredients ? "with" : "only"}
                onValueChange={(value) => setMigrateWithIngredients(value === "with")}
                className="space-y-2"
              >
                <label htmlFor="migrate-with" className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer">
                  <RadioGroupItem id="migrate-with" value="with" className="mt-0.5" />
                  <span>
                    <span className="block text-sm font-medium">{t("misrecetas_migration_with_ingredients")}</span>
                    <span className="block text-xs text-muted-foreground">{t("misrecetas_migration_with_ingredients_desc")}</span>
                  </span>
                </label>
                <label htmlFor="migrate-only" className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer">
                  <RadioGroupItem id="migrate-only" value="only" className="mt-0.5" />
                  <span>
                    <span className="block text-sm font-medium">{t("misrecetas_migration_recipe_only")}</span>
                    <span className="block text-xs text-muted-foreground">{t("misrecetas_migration_recipe_only_desc")}</span>
                  </span>
                </label>
              </RadioGroup>
            </fieldset>
            <div className="space-y-2">
              <Label htmlFor="target-business" className="flex items-center gap-2">
                {t("misrecetas_migration_target_label")}
              </Label>
              <Select value={selectedTargetBusiness} onValueChange={setSelectedTargetBusiness}>
                <SelectTrigger id="target-business">
                  <SelectValue placeholder={t("misrecetas_migration_target_placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  {businessId !== "main" && !isTeamPreview && (
                    <SelectItem value="main">{t("misrecetas_main_dashboard")}</SelectItem>
                  )}
                  {availableBusinesses.map((business) => (
                    <SelectItem key={business.id} value={business.id}>
                      {business.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label htmlFor="migrate-sync" className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer">
              <Checkbox id="migrate-sync" checked={migrateKeepSynced} onCheckedChange={(v) => setMigrateKeepSynced(v === true)} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">{t("misrecetas_migration_sync_label")}</span>
                <span className="block text-xs text-muted-foreground">{t("misrecetas_migration_sync_desc")}</span>
              </span>
            </label>
            {migrateWithIngredients && selectedTargetBusiness && migrationRows.length > 0 && (
              <div className="space-y-2 rounded-lg border p-3">
                {migrationPending.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("misrecetas_migration_all_exist")}</p>
                ) : (
                  <>
                    <p className="text-sm font-medium text-foreground">{t("misrecetas_migration_missing_title")}</p>
                    <p className="text-xs text-muted-foreground">{t("misrecetas_migration_missing_desc")}</p>
                    <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                      {migrationPending.map((row) => (
                        <div key={row.sourceId} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                          <span className="min-w-0 truncate text-sm">
                            {row.name}
                            {row.supplier ? <span className="text-muted-foreground"> · {row.supplier}</span> : null}
                          </span>
                          <Select
                            value={migrationChoices[row.sourceId] ?? COPY_INGREDIENT}
                            onValueChange={(v) => setMigrationChoices((prev) => ({ ...prev, [row.sourceId]: v }))}
                          >
                            <SelectTrigger className="h-8 w-full text-xs sm:w-60">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={COPY_INGREDIENT}>{t("misrecetas_migration_copy_option")}</SelectItem>
                              {[...row.sameName, ...migrationTargetIngredients.filter((i) => !row.sameName.some((s) => s.id === i.id))].map((ing) => (
                                <SelectItem key={ing.id} value={ing.id}>
                                  {[
                                    t("misrecetas_migration_use_option").replace("{name}", ing.name),
                                    distinguishLabel(ing, migrationRepeated),
                                    row.sameName.some((s) => s.id === ing.id) ? t("misrecetas_migration_same_name") : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowMigrationDialog(false)
                setRecipeToMigrate(null)
                setSelectedTargetBusiness("")
                setMigrationChoices({})
              }}
              disabled={isMigrating}
              className="w-full sm:w-auto"
            >
              {t("common_cancel")}
            </Button>
            <Button
              onClick={handleMigration}
              disabled={!selectedTargetBusiness || isMigrating}
              className="w-full sm:w-auto"
            >
              {isMigrating ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
                  {t("misrecetas_migrating")}
                </>
              ) : (
                <>
                  <ArrowRightLeft className="h-4 w-4 mr-2" />
                  {t("misrecetas_migrate_button")}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {channelRecipe && (
        <ChannelPricesDialog
          target={{ name: channelRecipe.name, price: currentUnitPrice(channelRecipe), cost: recipeServingCost(channelRecipe) || null, channelPrices: channelRecipe.channelPrices, recipe: channelRecipe }}
          businessId={businessId}
          recipes={recipes}
          seeCosts={seeCosts}
          onClose={() => setChannelRecipe(null)}
          onSave={async (channelPrices) => {
            await updateRecipe(channelRecipe.id, { channelPrices }, businessId)
          }}
        />
      )}

      {/* Papelera de recetas, ver documento de continuidad. Retención de 30 días. */}
      <Dialog open={showTrashDialog} onOpenChange={setShowTrashDialog}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
                            {t("tour_recetas_trash_title")}
            </DialogTitle>
            <DialogDescription>{t("misrecetas_trash_dialog_desc")}</DialogDescription>
          </DialogHeader>

          {trashedRecipes.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">{t("misrecetas_trash_empty")}</div>
          ) : (
            <div className="space-y-3">
              {trashedRecipes.map(({ recipe, deletedAt }) => {
                const daysRemaining = getTrashDaysRemaining(deletedAt)
                return (
                  <Card key={recipe.id} className="border-border">
                    <CardContent className="p-4 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground truncate">{recipe.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {t("misrecetas_trash_deleted_on_prefix")} {formatDate(deletedAt)} ·{" "}
                          {daysRemaining > 0
                            ? daysRemaining === 1
                              ? t("misrecetas_trash_days_remaining_one")
                              : t("misrecetas_trash_days_remaining_other").replace("{days}", String(daysRemaining))
                            : t("misrecetas_trash_purge_soon")}
                        </p>
                      </div>
                      <div className="flex gap-2 flex-shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRestore(recipe.id)}
                          disabled={restoringRecipeIds.has(recipe.id)}
                        >
                          {t("misrecetas_trash_restore_button")}
                        </Button>
                        <Button size="sm" variant="destructive" onClick={() => handlePermanentDelete(recipe.id)}>
                          {t("misrecetas_trash_delete_now_button")}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Panel de acciones de la receta: se abre con un clic o un toque (docs/219, antes
          doble clic). Mismo diseño en todas las secciones (components/detail-panel.tsx). */}
      <DetailPanel
        open={detailsRecipe !== null}
        onOpenChange={(open) => !open && setDetailsRecipe(null)}
        title={detailsRecipe?.name ?? ""}
        badges={
          detailsRecipe
            ? [
                {
                  label: detailsRecipe.classification
                    ? getClassificationLabel(detailsRecipe.classification as (typeof recipeClassifications)[number], language)
                    : t("misrecetas_detail_unclassified"),
                },
                ...(detailsRecipe.plate ? [{ label: getRecipeStepLabel(detailsRecipe.plate, language), tone: "accent" as const }] : []),
              ]
            : []
        }
        stats={
          detailsRecipe
            ? [
                ...(seeCosts ? [{ label: t("misrecetas_detail_total_cost"), value: formatCurrency(detailsRecipe.totalCost || 0) }] : []),
                { label: t("misrecetas_detail_sale_price"), value: formatCurrency(detailsRecipe.unitPrice || 0) },
                { label: t("ficha_tecnica_field_yield"), value: recipeMeasuredYield(detailsRecipe) > 0 ? `${compactRecipeQuantity(recipeMeasuredYield(detailsRecipe))} ${getYieldUnitLabelFor(detailsRecipe.yieldUnit || "porciones", language, recipeMeasuredYield(detailsRecipe))}` : "" },
                { label: t("stat_ingredients"), value: detailsRecipe.ingredients?.length || 0 },
              ]
            : []
        }
        actions={
          detailsRecipe
            ? [
                { key: "view", label: t("misrecetas_menu_view_full"), icon: Eye, primary: true, onClick: () => handleView(detailsRecipe) },
                { key: "edit", label: t("misrecetas_menu_edit"), icon: Edit, onClick: () => handleEdit(detailsRecipe) },
                { key: "pdf", label: t("panel_export_pdf"), icon: FileDown, onClick: () => setPdfRecipe(detailsRecipe) },
                ...(seeCosts && sellsByChannel && !detailsRecipe.isSubRecipe && detailsRecipe.classification !== SUBRECIPE_CLASSIFICATION
                  ? [{ key: "channels", label: t("chprice_action"), icon: Store, onClick: () => setChannelRecipe(detailsRecipe) }]
                  : []),
                ...(seeCosts ? [{ key: "duplicate", label: t("misrecetas_menu_duplicate"), icon: Copy, onClick: () => handleDuplicate(detailsRecipe) }] : []),
                ...(canMigrateAnywhere && seeCosts
                  ? [{ key: "migrate", label: t("misrecetas_menu_migrate"), icon: ArrowRightLeft, onClick: () => handleMigrateFromCard(detailsRecipe) }]
                  : []),
              ]
            : []
        }
        danger={detailsRecipe && seeCosts ? { key: "delete", label: t("misrecetas_menu_delete"), icon: Trash2, onClick: () => handleDelete(detailsRecipe) } : undefined}
      >
        {/* De dónde vino la receta importada (docs/398): solo aquí, en los detalles. */}
        {detailsRecipe?.metadata?.importedFrom && (
          <div className="rounded-md border border-border p-3 text-xs text-muted-foreground" data-testid="recipe-import-origin">
            <p className="text-foreground">
              {t("misrecetas_detail_imported")
                .replace("{method}", recipeFormat(detailsRecipe.metadata.importedFrom.method) ? t(`import_method_${detailsRecipe.metadata.importedFrom.method}` as TranslationKey) : detailsRecipe.metadata.importedFrom.method)
                .replace("{date}", formatDate(detailsRecipe.metadata.importedFrom.importedAt))}
            </p>
            {detailsRecipe.metadata.importedFrom.author && (
              <p>{t("misrecetas_detail_imported_author").replace("{author}", detailsRecipe.metadata.importedFrom.author)}</p>
            )}
            {detailsRecipe.metadata.importedFrom.url && (
              <a href={detailsRecipe.metadata.importedFrom.url} target="_blank" rel="noopener noreferrer nofollow" className="block break-all text-primary hover:underline">
                {detailsRecipe.metadata.importedFrom.url}
              </a>
            )}
            {detailsRecipe.metadata.importedFrom.file && <p className="break-all">{detailsRecipe.metadata.importedFrom.file}</p>}
          </div>
        )}
      </DetailPanel>

      {pdfRecipe && (
        <RecipePDFExportDialog
          recipe={pdfRecipe}
          open={!!pdfRecipe}
          onOpenChange={(open) => !open && setPdfRecipe(null)}
          businessName={currentBusiness?.name}
          businessLogo={currentBusiness?.logo}
        />
      )}

      <AdviceSignal id="barra-03" when={guidanceIngredientsReady&&!isLoading&&labelIngredients.some(i=>!i.recipeId&&!isExampleIngredientName(i.name)&&isBeverageCategory(i.category))&&!recipes.some(r=>!isExampleRecipeName(r.name)&&isBeverageRecipe(r))} selector='[data-tour="recetas-new"]'/>
      <AdviceSignal id="ingredientes-12" when={guidanceIngredientsReady&&!isLoading&&recipes.filter(r=>!isExampleRecipeName(r.name)&&!!r.dietClaims&&r.ingredients.length>0&&r.ingredients.every(line=>line.ingredientId&&labelIngredients.some(i=>i.id===line.ingredientId))&&(resolveLabels(r).claims.vegan||resolveLabels(r).claims.vegetarian)).length>=2&&!hasGuidanceFact(user?.id,businessId,"recipe-diet-filter-used")} selector='[data-tour="recetas-diet-filter"]'/>
      <AdviceSignal id="ficha-10" when={!!savedRecipeId&&!isLoading&&recipes.some(r=>r.id===savedRecipeId&&!isExampleRecipeName(r.name)&&r.yieldAmount>0&&r.ingredients.length>0&&!r.originalSnapshot)&&!hasGuidanceFact(user?.id,businessId,"recipe-pax-used")} selector={savedRecipeId?`[data-recipe-card="${savedRecipeId}"]`:null}/>
      <AdviceSignal id="ficha-05" when={!!savedRecipeId&&!isLoading&&seeCosts&&recipes.some(r=>r.id===savedRecipeId&&!isExampleRecipeName(r.name)&&r.totalCost>0&&r.customUnitPrice===undefined&&r.pricingMethod===undefined)} selector={savedRecipeId?`[data-recipe-card="${savedRecipeId}"]`:null}/>
      <AdviceSignal id="subrecetas-05" when={!!savedRecipeId&&!isLoading&&seeCosts&&recipes.some(r=>r.id===savedRecipeId&&!isExampleRecipeName(r.name)&&(r.classification===SUBRECIPE_CLASSIFICATION||r.isSubRecipe)&&r.totalCost>0&&(r.customUnitPrice??0)>0)} selector={savedRecipeId?`[data-recipe-card="${savedRecipeId}"]`:null}/>
      <AdviceSignal id="ficha-04" when={!!savedRecipeId&&!isLoading&&seeCosts&&recipes.some(r=>r.id===savedRecipeId&&!isExampleRecipeName(r.name)&&r.totalCost>0&&r.ingredients.length>0)} selector={savedRecipeId? `[data-recipe-card="${savedRecipeId}"]`:null}/>
      <AdviceSignal id="ficha-09" when={!!savedRecipeId&&!isLoading&&seeCosts&&recipes.some(r=>r.id===savedRecipeId&&!isExampleRecipeName(r.name)&&r.totalCost>0&&Number.isFinite(r.customUnitPrice)&&r.customUnitPrice!>0)} selector={savedRecipeId? `[data-recipe-card="${savedRecipeId}"]`:null}/>
      <AdviceSignal id="subrecetas-03" when={!!savedRecipeId&&!isLoading&&recipes.some(r=>r.id===savedRecipeId&&!isExampleRecipeName(r.name)&&(r.isSubRecipe||r.classification===SUBRECIPE_CLASSIFICATION))&&recipes.filter(r=>!isExampleRecipeName(r.name)&&(r.isSubRecipe||r.classification===SUBRECIPE_CLASSIFICATION)).length===1} selector={savedRecipeId?`[data-recipe-card="${savedRecipeId}"]`:null}/>
      <AdviceSignal id="subrecetas-04" when={!!savedRecipeId&&!isLoading&&seeCosts&&recipes.some(r=>r.id===savedRecipeId&&!isExampleRecipeName(r.name)&&r.ingredients.some(line=>line.ingredientId&&labelIngredients.some(i=>i.id===line.ingredientId&&i.recipeId&&recipes.some(sub=>sub.id===i.recipeId&&!isExampleRecipeName(sub.name)&&sub.totalCost>0))))} selector={savedRecipeId?`[data-recipe-card="${savedRecipeId}"]`:null}/>
      <AdviceSignal id="ficha-11" when={!isLoading&&recipes.every(r=>isExampleRecipeName(r.name))&&labelIngredients.filter(i=>!isExampleIngredientName(i.name)&&!i.recipeId).length>=3} selector='[data-tour="recetas-import"]'/>
      {/* Pistas por acción (docs/219): la receta recién guardada y el primer panel. */}
      <ActionHint
        id="recipes-saved"
        when={!!savedRecipeId && !isLoading && recipes.some((r) => r.id === savedRecipeId && !isExampleRecipeName(r.name))}
        selector={savedRecipeId ? `[data-recipe-card="${savedRecipeId}"]` : null}
        title={t("hint_recipes_saved_title")}
        description={t("hint_recipes_saved_desc")}
        actionLabel={t("hint_recipes_saved_cta")}
        onAction={() => {
          const r = recipes.find((x) => x.id === savedRecipeId)
          if (r) setDetailsRecipe(r)
        }}
      />
      <ActionHint
        id="recipes-panel"
        when={detailsRecipe !== null}
        selector='[data-tour="detail-panel-actions"]'
        title={t("hint_recipes_panel_title")}
        description={t("hint_recipes_panel_desc")}
        delay={900}
      />
    </div>
  )
}
