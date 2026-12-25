"use client"

import { NextStepCard } from "@/components/next-step-card"
import { CostOnly, useCanSeeCosts } from "@/components/cost-gate" // docs/304
import { StatStrip, StatStripItem } from "@/components/stat-strip"
import { StatAmount } from "@/components/stat-amount"
import { AuthGuard } from "@/components/auth-guard"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"

import { useState, useEffect, useMemo } from "react"
import { v4 as uuidv4 } from "uuid"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { PresentationPicker } from "@/components/inventory/presentation-picker"
import { StockList, StockStatusBadge, ColumnsMenu, useInventoryColumns, STATUS_LABEL } from "@/components/inventory/stock-list"
import { StockBreakdown } from "@/components/inventory/stock-breakdown"
import { StationsView } from "@/components/inventory/stations-view"
import { StationEditor, StationsSetupDialog } from "@/components/inventory/station-dialogs"
import { useStations } from "@/lib/storage/stations"
import { removeStation, stationSummary, stationsOfProduct, upsertStation, type Station } from "@/lib/stations"
import { useActiveMembership } from "@/lib/plan-access"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { GmMep, GmSaucepan } from "@/components/icons/gm-icons"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CalcHelp } from "@/components/calc-help"
import { formatStockAmount } from "@/lib/stock-amount"
import { getCategoryLabel } from "@/lib/ingredient-labels"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useToast } from "@/hooks/use-toast"
import { logActivity } from "@/lib/services/activity-log"
import { Sidebar } from "@/components/sidebar"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { InventarioTour } from "@/components/page-tours"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { getUnitLabel, getUnitLabelFor } from "@/lib/ingredient-labels"
import { getDateLocale } from "@/lib/i18n/translations"
import {
  getInventory,
  saveInventory,
  getInventoryHistory,
  ensureInventoryLoaded,
  ensureInventoryHistoryLoaded,
} from "@/lib/storage/inventory"
import { getIngredients, saveIngredients, useIngredients } from "@/lib/storage/ingredients"
import { Badge } from "@/components/ui/badge"
import { InventoryForm } from "@/components/inventory/inventory-form"
import { formatDate } from "@/lib/constants"
import { InventoryDashboard } from "@/app/inventario/dashboard"
import { HistoryView } from "@/app/inventario/history-view"
import type { InventoryItem, InventorySnapshot } from "@/types/inventory"
import {
  PlusCircle,
  Search,
  Package,
  AlertTriangle,
  ClipboardList,
  BarChart3,
  Calendar,
  ArrowLeft,
  ChevronDown,
  Truck,
  Upload,
  X,
  Carrot,
} from "lucide-react"
import { presentations } from "@/types/ingredient"
import { inventoryMenuOptions } from "@/lib/inventory-menu-scope"
import { CountSheetDialog } from "@/components/inventory/count-sheet-dialog"
import { RegisterInventoryModal } from "@/components/inventory/register-inventory-modal"
import { useContinueParam } from "@/hooks/use-continue-param"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getBusinessById } from "@/lib/storage/businesses"
import { downloadInventorySnapshotPDF, downloadCurrentInventoryPDF } from "@/lib/pdf/inventory-pdf-generator"
import { Download, CircleHelp, Edit, Trash2, History, PackageMinus } from "lucide-react"
import { StockLossDialog } from "@/components/inventory/stock-loss-dialog"
import { StockControlCard } from "@/components/inventory/stock-control-card"
import { recordStockLoss } from "@/lib/storage/inventory"
import { inventoryItemPackageContent } from "@/lib/inventory-value"
import { InventarioInfoDialog } from "@/components/inventory/inventario-info-dialog"
import { useFeatureAccess, hasFeatureAccess } from "@/lib/plan-access"
import { hasPdfAccess, usePdfAccess } from "@/lib/plan-access" // PDF por tipo (docs/303)
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { getAccessBlockReason } from "@/lib/plan-access"
import { formatCurrency } from "@/lib/currency"
import type { Ingredient } from "@/types/ingredient"
import { useRecipes, useRecipesLoaded } from "@/lib/storage/recipes"
import { useSellableRecipes, useProductsLoaded } from "@/lib/storage/products"
import { useMenus, useMenusLoaded } from "@/lib/menus"
import { useInventoryHistory,useInventoryHistoryLoaded,useInventoryLoaded } from "@/lib/storage/inventory"
import { ensureSalesImportsLoaded, getSalesImports } from "@/lib/storage/sales-imports"
import { computeTheoreticalStock } from "@/lib/theoretical-stock"
import type { SalesImport } from "@/types/sales-import"
import { buildPackageContentLookup, inventoryTotalValue } from "@/lib/inventory-value"
import { valueInventory } from "@/lib/inventory-valuation"
import { useValuationMethod } from "@/lib/inventory-valuation-setting"
import { InventoryValuationCard } from "@/components/inventory/inventory-valuation-card"
import { DetailPanel } from "@/components/detail-panel"
import { ActionHint } from "@/components/action-hint"
import { AdviceSignal,hasGuidanceFact,markGuidanceFact } from "@/lib/contextual-guidance/client"
import { isExampleIngredientName } from "@/lib/example-seed"
import { stockStatus, displayStockStatus, needsRestock, estimatedStock, type DisplayStockStatus } from "@/lib/inventory-status"

// Algunos ingredientes guardados antes de que el precio/contenido neto vivieran bajo
// `pricing` pudieron quedar con esos campos"planos"en la fila real — por eso el código
// de abajo revisa ambas formas. Este tipo solo documenta esa forma heredada para el
// type-checker; `Ingredient` (types/ingredient.ts) ya no la declara.
type LegacyIngredient = Ingredient & { purchasePrice?: number; netContent?: number | string }

export default function InventoryPage() {
  const { isLoggedIn, user } = useAuth()
  const canAccessInventory = useFeatureAccess("inventory")
  // El PDF de inventario lleva el valor del stock: nivel «Administrativo» en Equipo (docs/216).
  const canExportInventoryPdf = usePdfAccess("inventory", "admin")
  const canExportCountSheet = usePdfAccess("inventory", "export")
  const { t, language } = useLanguage()
  const seeCosts = useCanSeeCosts() // costos y valor del inventario (docs/304)
  const router = useRouter()
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business")
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isInfoDialogOpen, setIsInfoDialogOpen] = useState(false)
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null)
  const ingredients = useIngredients(businessId)
  // Contenido de envase por producto para valorar el stock (lib/inventory-value.ts, docs/136).
  const packageLookup = useMemo(() => buildPackageContentLookup(ingredients), [ingredients])
  const [valuationMethod] = useValuationMethod(businessId, user?.user_metadata as Record<string, unknown> | undefined)
  const [items, setItems] = useState<InventoryItem[]>([])
  // Presentación elegida desde Inventario (docs/426): ya quedó en el ingrediente y en el inventario.
  const onPresentationSaved = (updated: InventoryItem) => {
    setItems((prev) => prev.map((it) => (it.id === updated.id ? { ...it, presentation: updated.presentation } : it)))
    setDetailItem((cur) => (cur?.id === updated.id ? { ...cur, presentation: updated.presentation } : cur))
  }
  const [searchTerm, setSearchQuery] = useState("")
  const { toast } = useToast()
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false)
  const [countSheetOpen, setCountSheetOpen] = useState<string | false>(false)
  const [inventoryHistory, setInventoryHistory] = useState<InventorySnapshot[]>([])
  const [activeTab, setActiveTab] = useState("inventory")
  // Panel de acciones del producto (docs/219).
  const [detailItem, setDetailItem] = useState<InventoryItem | null>(null)
  // Pérdida que se está registrando (docs/283).
  const [lossItem, setLossItem] = useState<InventoryItem | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isNoIngredientsDialogOpen, setIsNoIngredientsDialogOpen] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState("")
  const [menuFilter, setMenuFilter] = useState("")
  // Filtro por estado (docs/423): uno de los cinco estados o «restock» (reponer + agotado).
  const [statusFilter, setStatusFilter] = useState<"" | DisplayStockStatus | "restock">("")
  const [lossPickerOpen, setLossPickerOpen] = useState(false)
  const [lossSearch, setLossSearch] = useState("")
  const [columns, toggleColumn] = useInventoryColumns(seeCosts)
  // Estaciones de trabajo (docs/424): opcionales; las organiza el dueño y el equipo las ve.
  const { active: isMember } = useActiveMembership()
  const { stations, save: saveStations } = useStations(businessId)
  const hasStations = stations.stations.length > 0
  const [stationFilter, setStationFilter] = useState("")
  const [stationsSetupOpen, setStationsSetupOpen] = useState(false)
  // undefined = cerrado; null = estación nueva
  const [editingStation, setEditingStation] = useState<Station | null | undefined>(undefined)
  const [detailStation, setDetailStation] = useState<Station | null>(null)
  const [countStationId, setCountStationId] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirmDialog()

  const [customMinStocks, setCustomMinStocks] = useState<Record<string, number>>({})

  // Stock teórico (docs/134): último conteo + compras recibidas − consumo de las ventas
  // registradas después, según las recetas. Se calcula al vuelo, sin modificar datos.
  const recipesForStock = useRecipes(businessId)
  // Lo vendido sin receta también gasta inventario (docs/438).
  const sellablesForStock = useSellableRecipes(businessId)
  const menusForStock = useMenus(businessId || "main")
  const menusLoaded = useMenusLoaded(businessId || "main")
  const recipesLoaded = useRecipesLoaded(businessId)
  const productsLoaded = useProductsLoaded(businessId)
  const canMenus = useFeatureAccess("menus")
  const canRecipes = useFeatureAccess("recipes")
  const menuOptions = useMemo(() => canMenus === true && canRecipes === true && menusLoaded && recipesLoaded && productsLoaded
    ? inventoryMenuOptions(menusForStock, ingredients, sellablesForStock) : [], [canMenus, canRecipes, menusLoaded, recipesLoaded, productsLoaded, menusForStock, ingredients, sellablesForStock])
  const menuScope = menuOptions.find(m => m.id === menuFilter)
  useEffect(() => { setMenuFilter("") }, [businessId, user?.id])
  const historyForStock = useInventoryHistory(businessId)
  const guidanceStockLoaded=useInventoryLoaded(businessId)
  const guidanceHistoryLoaded=useInventoryHistoryLoaded(businessId)
  const ownCounted=items.some(i=>i.currentStock!==null&&!isExampleIngredientName(i.name))
  const ownIngredientsForCount=ingredients.some(i=>!isExampleIngredientName(i.name)&&!i.recipeId)
  const [salesForStock, setSalesForStock] = useState<SalesImport[]>([])
  useEffect(() => {
    let cancelled = false
    ensureSalesImportsLoaded(businessId).then(() => {
      if (!cancelled) setSalesForStock(getSalesImports(businessId))
    })
    return () => {
      cancelled = true
    }
  }, [businessId])
  const theoreticalStock = useMemo(
    () =>
      computeTheoreticalStock({
        items,
        snapshots: historyForStock,
        salesImports: salesForStock,
        recipes: sellablesForStock,
        ingredients,
        menus: menusForStock,
      }),
    [items, historyForStock, salesForStock, sellablesForStock, ingredients, menusForStock],
  )

  const syncInventoryWithDatabase = (
    inventoryItems: InventoryItem[],
    ingredientsList: any[],
    updatePricesFromDB = false,
  ) => {
    return inventoryItems.map((item): InventoryItem => {
      // Por id primero (el producto usa el id de su ingrediente, docs/190) y por nombre si no:
      // antes solo por nombre, y al renombrar un ingrediente su precio dejaba de actualizarse aquí.
      const matchingIngredient = ingredientsList.find((ing) => ing.id === item.id) || ingredientsList.find((ing) => ing.name === item.name)
      const minStock = customMinStocks[item.id] !== undefined ? customMinStocks[item.id] : item.minStock
      // Semáforo: la regla única de lib/inventory-status.ts (docs/190), en vez de una copia aquí.
      const status = stockStatus(item.currentStock, minStock)

      if (matchingIngredient) {
        let updatedPrice = item.price

        if (updatePricesFromDB) {
          if (typeof matchingIngredient.purchasePrice === "number") {
            updatedPrice = matchingIngredient.purchasePrice
          } else if (matchingIngredient.pricing && typeof matchingIngredient.pricing.purchasePrice === "number") {
            updatedPrice = matchingIngredient.pricing.purchasePrice
          }
        }

        return {
          ...item,
          presentation: item.presentation || matchingIngredient.presentation,
          unit: item.unit || matchingIngredient.unit,
          price: updatedPrice,
          minStock,
          currentStock: item.currentStock,
          status,
        }
      }

      return { ...item, minStock, currentStock: item.currentStock, status }
    })
  }

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)

    // BUG CORREGIDO: antes se disparaba la carga real (Supabase) sin esperarla, y un
    // setTimeout(800ms) hacía de reloj de arena para "ya debió cargar" — en una
    // conexión lenta o un arranque en frío, los 800ms se cumplían ANTES de que
    // ensureInventoryLoaded resolviera de verdad. getInventory(businessId) devolvía
    // [] (caché todavía fría), el código lo interpretaba como "este negocio nunca
    // tuvo inventario", y creaba un inventario nuevo con currentStock: null para
    // cada ingrediente — pisando en Supabase el stock real ya guardado. Ahora se
    // espera la carga real antes de leer la caché síncrona, sin adivinar tiempos.
    const load = async () => {
      await Promise.all([ensureInventoryLoaded(businessId), ensureInventoryHistoryLoaded(businessId)])
      if (cancelled) return

      const allIngredients = getIngredients(businessId)

      if (ingredients.length > 0) {
        const storedInventory = getInventory(businessId)

        if (storedInventory && storedInventory.length > 0) {
          const currentItems = [...items]
          const syncedInventory = syncInventoryWithDatabase(storedInventory, allIngredients, true)

          // BUG CORREGIDO: este efecto se dispara cada vez que se abre/cierra
          // RegisterInventoryModal (isRegisterModalOpen en las dependencias). Al cerrar el
          // modal después de guardar una compra, sobreescribía el currentStock recién
          // guardado en storedInventory con el currentStock de"items"(el estado de esta
          // misma página, todavía desactualizado porque el guardado ocurrió dentro del
          // modal) — el resultado era que el stock actualizado se revertía a null/viejo
          // segundos después de registrar cualquier compra. storedInventory ya es la fuente
          // más reciente para currentStock; solo se preservan del estado local los campos
          // cosméticos que el usuario pudo haber editado sin persistir aún.
          const preservedInventory = syncedInventory.map((item) => {
            const existingItem = currentItems.find((current) => current.id === item.id)
            if (existingItem) {
              return {
                ...item,
                presentation: existingItem.presentation || item.presentation,
                supplier: existingItem.supplier || item.supplier,
                location: existingItem.location || item.location,
              }
            }
            return item
          })

          setItems(preservedInventory)
          // Solo se guarda si la sincronización cambió algo (precio, unidad, presentación,
          // mínimo o estado, docs/204). Antes se reescribía todo el inventario cada vez que se
          // abría la página, aunque nada hubiera cambiado: escrituras de más y riesgo de pisar
          // lo que otro miembro del equipo acababa de guardar.
          const keyOf = (i: InventoryItem) => JSON.stringify([i.id, i.price, i.unit, i.presentation, i.minStock, i.status, i.supplier, i.location])
          const before = new Map(storedInventory.map((i) => [i.id, keyOf(i)]))
          if (preservedInventory.some((i) => before.get(i.id) !== keyOf(i))) saveInventory(preservedInventory, businessId)
        } else {
          const newInventoryItems = ingredients.map((ingredient): InventoryItem => {
            const ing = ingredient as LegacyIngredient
            const matchingIngredient = allIngredients.find((dbIng: any) => dbIng.name === ing.name) as
              LegacyIngredient | undefined

            let purchasePrice = 0

            if (ing.pricing && typeof ing.pricing.purchasePrice === "number") {
              purchasePrice = ing.pricing.purchasePrice
            } else if (typeof ing.purchasePrice === "number") {
              purchasePrice = ing.purchasePrice
            } else if (matchingIngredient) {
              if (typeof matchingIngredient.purchasePrice === "number") {
                purchasePrice = matchingIngredient.purchasePrice
              } else if (matchingIngredient.pricing && typeof matchingIngredient.pricing.purchasePrice === "number") {
                purchasePrice = matchingIngredient.pricing.purchasePrice
              }
            }

            const hasCustomMinStock = customMinStocks[ing.id] !== undefined
            const minStockValue = hasCustomMinStock
              ? customMinStocks[ing.id]
              : ing.netContent
                ? Number.parseFloat(String(ing.netContent))
                : 5

            return {
              id: ing.id,
              name: ing.name,
              category: ing.category,
              currentStock: null,
              minStock: minStockValue,
              unit: matchingIngredient?.unit || ing.unit,
              price: purchasePrice,
              // Sin ubicación física (docs/423): la app se organiza por cocina, no por bodega.
              supplier: ing.supplier || t("ingredientes_default_supplier"),
              lastUpdated: new Date().toISOString(),
              status: "normal",
              presentation: matchingIngredient?.presentation || undefined,
            }
          })
          setItems(newInventoryItems)
          saveInventory(newInventoryItems, businessId)
        }
      } else {
        setItems([])
      }

      const history = getInventoryHistory(businessId)
      setInventoryHistory(history || [])

      setIsLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [ingredients, isRegisterModalOpen])

  const handleCreate = () => {
    setSelectedItem(null)
    setIsDialogOpen(true)
  }

  const handleEdit = (item: InventoryItem) => {
    setSelectedItem(item)
    setIsDialogOpen(true)
  }

  const handleDelete = (id: string) => {
    const updatedItems = items.filter((item) => item.id !== id)
    setItems(updatedItems)
    saveInventory(updatedItems, businessId)
    const deletedItem = items.find((item) => item.id === id)
    if (user) {
      logActivity({
        user,
        businessId: businessId && businessId !== "main" ? businessId : null,
        module: "inventario",
        action: "deleted",
        entityLabel: deletedItem?.name,
      })
    }
    toast({
      title: t("inventario_toast_success_title"),
      description: t("inventario_toast_item_deleted_desc"),
    })
  }

  const handleSubmit = (data: any) => {
    const existingItem = items.find((item) => item.id === selectedItem?.id)

    const allIngredients = getIngredients(businessId)
    const matchingIngredient = allIngredients.find((ing: any) => ing.name === data.name)

    // BUG CORREGIDO: price/unit se tomaban del ingrediente coincidente en Ingredientes
    // (o del item existente) ANTES que de data.price/data.unit — los campos que el
    // usuario acababa de escribir en este mismo formulario. Si el nombre coincidía con
    // un ingrediente real (el caso más común, ya que Inventario está pensado para
    // reflejar el mismo catálogo), cualquier precio o unidad que el usuario corrigiera
    // acá se descartaba en silencio y se guardaba el valor viejo. netContent tenía el
    // mismo problema pero peor: nunca se guardaba en absoluto (ni siquiera existía en
    // InventoryItem), así que ese campo requerido del formulario no servía para nada.
    // El sync automático con el catálogo de Ingredientes ya existe aparte
    // (syncInventoryWithDatabase, más abajo) — este formulario es donde el usuario
    // edita el ítem a mano, sus valores deben ganar.
    const newItem: InventoryItem = {
      // Un producto nuevo con el nombre de un ingrediente usa el id de ese ingrediente
      // (docs/190): con un id al azar no se restaba en las órdenes de compra ni entraba
      // en el stock teórico (los dos buscan por id de ingrediente).
      id:
        selectedItem?.id ||
        (matchingIngredient && !items.some((item) => item.id === matchingIngredient.id) ? matchingIngredient.id : uuidv4()),
      name: data.name,
      category: data.category,
      currentStock: data.currentStock,
      minStock: data.minStock,
      unit: data.unit || matchingIngredient?.unit || existingItem?.unit,
      price: data.price ?? existingItem?.price ?? matchingIngredient?.pricing?.purchasePrice ?? 0,
      netContent: data.netContent,
      // La ubicación ya no se pide (docs/423); se conserva la que hubiera.
      location: existingItem?.location,
      supplier: data.supplier,
      lastUpdated: new Date().toISOString(),
      // Editar el stock a mano cuenta como conteo real para el stock teórico (docs/134);
      // si el stock no cambió, se conserva el punto de partida anterior.
      ...(existingItem && existingItem.currentStock === data.currentStock
        ? { stockCountedAt: existingItem.stockCountedAt, stockReceipts: existingItem.stockReceipts, stockLosses: existingItem.stockLosses }
        : { stockCountedAt: new Date().toISOString(), stockReceipts: [], stockLosses: [] }),
      // BUG CORREGIDO: comparaba data.currentStock (que InventoryForm puede dejar en
      // null si no se ingresa nada) directo contra minStock — `null <= minStock`
      // coerce null a 0, así que un ítem recién creado sin stock ingresado quedaba
      // marcado"crítico"en vez de"sin contar todavía".
      status: stockStatus(data.currentStock, data.minStock),
      presentation: matchingIngredient?.presentation || existingItem?.presentation || undefined,
    }

    let updatedItems
    if (selectedItem) {
      updatedItems = items.map((item) => (item.id === selectedItem.id ? newItem : item))
    } else {
      updatedItems = [...items, newItem]
    }

    setItems(updatedItems)
    saveInventory(updatedItems, businessId)
    setIsDialogOpen(false)
    setSelectedItem(null)
    if (user) {
      logActivity({
        user,
        businessId: businessId && businessId !== "main" ? businessId : null,
        module: "inventario",
        action: selectedItem ? "updated" : "created",
        entityLabel: newItem.name,
      })
    }
    toast({
      title: t("inventario_toast_success_title"),
      description: selectedItem ? t("inventario_toast_item_updated_desc") : t("inventario_toast_item_added_desc"),
    })
  }

  const handleCancel = () => {
    setIsDialogOpen(false)
    setSelectedItem(null)
  }

  // BUG CORREGIDO: esta funcion solo mostraba un toast simulando una exportacion,
  // nunca generaba ni descargaba ningun archivo real (ver docs/32). Ahora genera un
  // PDF real a partir del snapshot historico via lib/pdf/inventory-pdf-generator.ts.
  const exportInventory = (inventory: InventorySnapshot) => {
    if (!hasPdfAccess("inventory", "admin")) {
      toast({ title: t("pdf_not_allowed_title"), description: t("pdf_not_allowed_desc"), variant: "destructive" })
      return
    }
    try {
      const business = getBusinessById(businessId || "main")
      downloadInventorySnapshotPDF(inventory, { businessName: business?.name, businessLogo: business?.logo, businessId: businessId || "main" })
      toast({
        title: t("inventario_toast_exporting_title"),
        description: t("inventario_toast_exporting_desc").replace(
          "{date}",
          formatDate(inventory.date, getDateLocale(language)),
        ),
      })
    } catch (error) {
      console.error("Error exporting inventory PDF:", error)
      toast({
        title: t("inventario_toast_error_title"),
        description: t("inventario_toast_pdf_error_desc"),
        variant: "destructive",
      })
    }
  }

  const handleExportCurrentInventory = () => {
    try {
      const business = getBusinessById(businessId || "main")
      downloadCurrentInventoryPDF(items, { businessName: business?.name, businessLogo: business?.logo, businessId: businessId || "main" })
    } catch (error) {
      console.error("Error exporting current inventory PDF:", error)
      toast({
        title: t("inventario_toast_error_title"),
        description: t("inventario_toast_pdf_error_desc"),
        variant: "destructive",
      })
    }
  }

  // ?continuar=1 («Continúa donde lo dejaste», docs/407): registro nuevo con su borrador.
  useContinueParam(() => setIsRegisterModalOpen(true))

  const handleRegisterInventoryClick = (stationId: string | null = null) => {
    setCountStationId(stationId)
    if (ingredients.length === 0) {
      setIsNoIngredientsDialogOpen(true)
    } else {
      setIsRegisterModalOpen(true)
    }
  }

  const refreshInventoryData = () => {
    const currentItems = [...items]

    const storedInventory = getInventory(businessId)
    if (storedInventory) {
      // Mismo bug que en el useEffect de arriba: esta función la llama directamente
      // RegisterInventoryModal por su prop onOpenChange al cerrar tras guardar, ANTES de
      // que el useEffect debounced llegue a correr — así que era esta la que realmente
      // pisaba el currentStock recién guardado con el de"items"(desactualizado).
      const preservedInventory = storedInventory.map((item) => {
        const existingItem = currentItems.find((current) => current.id === item.id)
        if (existingItem) {
          return {
            ...item,
            presentation: existingItem.presentation || item.presentation,
            supplier: existingItem.supplier || item.supplier,
            location: existingItem.location || item.location,
          }
        }
        return item
      })

      setItems(preservedInventory)
      saveInventory(preservedInventory, businessId)
    }

    const history = getInventoryHistory(businessId)
    if (history) {
      setInventoryHistory(history)
    }

    setIsLoading(true)
    setTimeout(() => {
      setIsLoading(false)
    }, 100)
  }

  const navigateToIngredients = () => {
    router.push("/ingredientes")
  }

  // El semáforo usa el stock teórico cuando lo hay (docs/237): último conteo + recibido − ventas.
  // Estado que se ve (docs/423): Disponible, Stock bajo, Reponer, Agotado o Sin contar, con el
  // stock estimado (teórico) cuando lo hay, igual que el semáforo de antes (docs/237).
  const statusById = useMemo(
    () => new Map(items.map((item) => [item.id, displayStockStatus(item.currentStock, item.minStock, theoreticalStock.get(item.id)?.theoretical)])),
    [items, theoreticalStock],
  )
  const statusOf = (item: InventoryItem): DisplayStockStatus => statusById.get(item.id) ?? "uncounted"
  const counts = useMemo(() => {
    const c = { restock: 0, uncounted: 0, out: 0 }
    for (const st of statusById.values()) {
      if (needsRestock(st)) c.restock++
      if (st === "uncounted") c.uncounted++
      if (st === "out") c.out++
    }
    return c
  }, [statusById])
  const categories = useMemo(() => [...new Set(items.map((i) => i.category).filter(Boolean))].sort(), [items])
  const filteredItems = items.filter((item) => {
    const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesCategory = categoryFilter === "" || item.category === categoryFilter
    const st = statusOf(item)
    const matchesStatus = statusFilter === "" || (statusFilter === "restock" ? needsRestock(st) : st === statusFilter)
    const matchesStation =
      !hasStations ||
      stationFilter === "" ||
      (stationFilter === "none"
        ? stationsOfProduct(stations, item.id).length === 0
        : !!stations.stations.find((x) => x.id === stationFilter)?.productIds.includes(item.id))
    return matchesSearch && matchesCategory && matchesStatus && matchesStation && (!menuFilter || !!menuScope?.ids.has(item.id))
  })
  // Valor por producto en el método del negocio (docs/313), solo para quien ve costos.
  const valuation = useMemo(() => valueInventory(items, ingredients, packageLookup), [items, ingredients, packageLookup])
  const valueById = useMemo(() => new Map(valuation.lines.map((l) => [l.id, l.value[valuationMethod]])), [valuation, valuationMethod])
  const showStatus = (next: "" | DisplayStockStatus | "restock") => {
    if(user?.id&&next)markGuidanceFact(user.id,businessId,"inventory-status-used")
    setStatusFilter(next)
    setActiveTab("inventory")
  }
  const hasFilters = menuFilter !== "" || statusFilter !== "" || categoryFilter !== "" || searchTerm !== "" || (hasStations && stationFilter !== "")
  const clearFilters = () => {
    setStatusFilter("")
    setCategoryFilter("")
    setSearchQuery("")
    setStationFilter("")
    setMenuFilter("")
  }
  const stationSummaries = useMemo(
    () => new Map(stations.stations.map((st) => [st.id, stationSummary(st, items, statusOf)])),
    // statusOf depende de statusById
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stations, items, statusById],
  )
  const stationNamesOf = (item: InventoryItem) => stationsOfProduct(stations, item.id).map((x) => x.name)
  const takenSections = (except: string | null) =>
    new Map(stations.stations.filter((x) => x.id !== except).flatMap((x) => x.classifications.map((c) => [c, x.name] as const)))
  const persistStations = async (next: typeof stations) => {
    const ok = await saveStations(next)
    if (!ok) toast({ title: t("stations_save_error"), variant: "destructive" })
    return ok
  }
  const mepHref = (stationId: string) =>
    `/mep?${businessId ? `business=${encodeURIComponent(businessId)}&` : ""}estacion=${encodeURIComponent(stationId)}`
  const businessName = businessId && businessId !== "main" ? getBusinessById(businessId)?.name : null
  const ordersHref = businessId ? `/ordenes-compra?business=${businessId}` : "/ordenes-compra"
  const ingredientsHref = businessId ? `/ingredientes?business=${businessId}` : "/ingredientes"

  // Sin sesión: AuthGuard espera a saber si la hay y, si no, manda a /login (antes: un texto
  // sin botón, que además se veía un instante con la sesión abierta mientras cargaba).
  if (!isLoggedIn) return <AuthGuard>{null}</AuthGuard>

  // canAccessInventory === null mientras el hook todavia no confirma que ya
  // estamos montados en el cliente (ver useFeatureAccess) — no renderizar nada
  // todavia evita el mismatch de hidratacion entre servidor y cliente.
  if (canAccessInventory === null) {
    return null
  }

  if (!canAccessInventory) {
    return getAccessBlockReason("inventory") === "admin" ? (
      <AdminRestrictedPage sectionName={t("nav_inventario")} />
    ) : (
      <FeatureLockedPage
        feature="inventory"
        title={t("inventario_locked_title")}
        description={t("inventario_locked_desc")}
      />
    )
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex flex-col flex-1 overflow-hidden">
        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl space-y-6">
            <InventarioTour />
            {/* Cabecera (docs/423): una acción principal, «Contar existencias», y lo demás en «Acciones». */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-2" data-tour="inv-header">
                <Button asChild variant="ghost" size="icon" className="mt-0.5 h-9 w-9 shrink-0" aria-label={t("common_back")}>
                  <Link href={businessId ? `/business/${businessId}` : "/dashboard"}>
                    <ArrowLeft className="h-4 w-4" />
                  </Link>
                </Button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("inventario_page_title")}</h1>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-foreground"
                      onClick={() => setIsInfoDialogOpen(true)}
                      aria-label={t("inventario_info_title")}
                      title={t("inventario_info_title")}
                    >
                      <CircleHelp className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {businessName ? <span className="font-medium text-foreground">{businessName} · </span> : null}
                    {t("inventario_page_subtitle")}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button data-tour="inv-register" onClick={() => handleRegisterInventoryClick()} className="min-h-[40px] flex-1 sm:flex-none">
                  <ClipboardList className="h-4 w-4" />
                  {t("inventario_count_button")}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="min-h-[40px] gap-1" data-tour="inv-actions" data-testid="inventory-actions">
                      {t("inventario_actions")}
                      <ChevronDown className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuItem onSelect={handleCreate} data-testid="inventory-action-add">
                      <PlusCircle className="h-4 w-4" />
                      {t("inventario_add_product_button")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setLossPickerOpen(true)} data-testid="inventory-action-loss">
                      <PackageMinus className="h-4 w-4" />
                      {t("stock_loss_action")}
                    </DropdownMenuItem>
                    {!isMember && (
                      <DropdownMenuItem
                        onSelect={() => (hasStations ? setEditingStation(null) : setStationsSetupOpen(true))}
                        data-testid="inventory-action-stations"
                      >
                        <GmSaucepan className="h-4 w-4" />
                        {hasStations ? t("stations_new_title") : t("stations_organize")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => router.push(ordersHref)}>
                      <Truck className="h-4 w-4" />
                      {t("inventario_action_receive")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => handleRegisterInventoryClick()}>
                      <Upload className="h-4 w-4" />
                      {t("inventario_action_import_count")}
                    </DropdownMenuItem>
                    {canExportCountSheet === true && (
                      <DropdownMenuItem onSelect={() => setCountSheetOpen(user ? `${user.id}:${businessId || "main"}` : false)} disabled={isLoading || !user || !ingredients.length} data-testid="inventory-action-count-sheet">
                        <ClipboardList className="h-4 w-4" />
                        {t("count_sheet_title")}
                      </DropdownMenuItem>
                    )}
                    {canExportInventoryPdf !== false && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={handleExportCurrentInventory}>
                          <Download className="h-4 w-4" />
                          {t("inventario_export_pdf_button")}
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            <NextStepCard place="inventory" businessId={businessId} />

            {/* Cifras (máx. 4; cada una filtra la lista). En el celular, las dos primeras. */}
            <StatStrip>
              {seeCosts && (
                <StatStripItem
                  value={<span data-tour="inv-value"><StatAmount value={formatCurrency(valuation.totals[valuationMethod])} /></span>}
                  label={t("inventario_stat_estimated_value")}
                  help={
                    <CalcHelp
                      title={t("inventario_stat_estimated_value")}
                      steps={[
                        {
                          label: t("inventario_value_help_label"),
                          formula: `Σ (${t("inventario_value_help_formula")}) = ${formatCurrency(valuation.totals[valuationMethod])}`,
                          note: t("inventario_value_help_note"),
                        },
                      ]}
                    />
                  }
                />
              )}
              <StatStripItem
                onClick={() => showStatus("restock")}
                tone={counts.restock > 0 ? "destructive" : undefined}
                value={counts.restock}
                label={t("inventario_stat_restock")}
              />
              <StatStripItem
                onClick={() => showStatus("uncounted")}
                value={counts.uncounted}
                label={t("inventario_stat_uncounted")}
              />
              <StatStripItem
                onClick={() => showStatus("out")}
                tone={counts.out > 0 ? "destructive" : undefined}
                value={counts.out}
                label={t("inventario_stat_out")}
              />
            </StatStrip>

            <Tabs defaultValue="inventory" value={activeTab} onValueChange={tab=>{if(user?.id&&tab==="control")markGuidanceFact(user.id,businessId,"inventory-loss-review-used");setActiveTab(tab)}} className="w-full">
              <TabsList className="mb-4 flex h-auto w-full max-w-full flex-wrap justify-start gap-x-1 gap-y-0 sm:w-fit [&>[role=tab]]:min-h-11 [&>[role=tab]]:min-w-0 [&>[role=tab]]:max-w-full [&>[role=tab]]:whitespace-normal [&>[role=tab]]:break-words [&>[role=tab]]:px-2 sm:[&>[role=tab]]:px-3">
                <TabsTrigger value="inventory">{t("inventario_tab_stock")}</TabsTrigger>
                {hasStations && (
                  <TabsTrigger value="stations" data-tour="inv-stations-tab">
                    {t("stations_tab")}
                  </TabsTrigger>
                )}
                <TabsTrigger value="dashboard">{t("inventario_tab_summary")}</TabsTrigger>
                {/* Faltantes y pérdidas (docs/283). */}
                <TabsTrigger value="control" data-tour="inv-control-tab">{t("inventario_tab_losses")}</TabsTrigger>
                <TabsTrigger value="history">{t("inventario_tab_history")}</TabsTrigger>
              </TabsList>

              <TabsContent value="inventory" className="space-y-3">
                {/* Buscar y filtrar */}
                <div className="flex flex-col gap-2 md:flex-row md:items-center">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="search"
                      placeholder={t("inventario_search_placeholder")}
                      value={searchTerm}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="min-h-[40px] pl-8"
                      aria-label={t("inventario_search_placeholder")}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 md:flex">
                    <Select value={statusFilter || "all"} onValueChange={(v) => {if(user?.id&&v!=="all")markGuidanceFact(user.id,businessId,"inventory-status-used");setStatusFilter(v === "all" ? "" : (v as typeof statusFilter))}}>
                      <SelectTrigger className="min-h-[40px] w-full md:w-[180px]" aria-label={t("inventario_status_label")} data-testid="inventory-status-filter">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t("inventario_filter_all_states")}</SelectItem>
                        <SelectItem value="restock">{t("inventario_stat_restock")}</SelectItem>
                        {(Object.keys(STATUS_LABEL) as DisplayStockStatus[]).map((k) => (
                          <SelectItem key={k} value={k}>
                            {t(STATUS_LABEL[k])}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {hasStations && (
                      <Select value={stationFilter || "all"} onValueChange={(v) => setStationFilter(v === "all" ? "" : v)}>
                        <SelectTrigger className="min-h-[40px] w-full md:w-[200px]" aria-label={t("stations_column")} data-testid="inventory-station-filter">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">{t("stations_filter_all")}</SelectItem>
                          {stations.stations.map((x) => (
                            <SelectItem key={x.id} value={x.id}>
                              {x.name}
                            </SelectItem>
                          ))}
                          <SelectItem value="none">{t("stations_filter_none")}</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                    <Select value={categoryFilter || "all"} onValueChange={(v) => setCategoryFilter(v === "all" ? "" : v)}>
                      <SelectTrigger className="min-h-[40px] w-full md:w-[200px]" aria-label={t("inventario_table_category")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t("inventario_filter_all_categories")}</SelectItem>
                        {categories.map((c) => (
                          <SelectItem key={c} value={c}>
                            {getCategoryLabel(c, language)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {(menuOptions.length > 0 || menuFilter) && <Select value={menuFilter || "all"} onValueChange={v => setMenuFilter(v === "all" ? "" : v)}>
                    <SelectTrigger className="min-h-[40px] w-full md:w-[200px]" aria-label={t("inventory_menu_filter")} data-testid="inventory-menu-filter"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="all">{t("inventory_menu_all")}</SelectItem>{menuOptions.map(m => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
                  </Select>}
                  <ColumnsMenu columns={columns} onToggle={toggleColumn} seeCosts={seeCosts} />
                </div>
                {menuFilter && !menuScope?.complete && <p role="status" className="text-sm text-warning">{t("inventory_menu_incomplete")}</p>}
                {hasFilters && (
                  <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="inventory-active-filters">
                    <span className="text-muted-foreground">
                      {t("inventario_showing_count").replace("{shown}", String(filteredItems.length)).replace("{total}", String(items.length))}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1"
                      onClick={clearFilters}
                    >
                      <X className="h-3.5 w-3.5" />
                      {t("inventario_clear_filters")}
                    </Button>
                  </div>
                )}

                <Card className="overflow-hidden border border-border bg-card">
                  <CardContent className="p-0">
                    {isLoading ? (
                      <div className="flex items-center justify-center py-12">
                        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary"></div>
                        <span className="ml-3 text-muted-foreground">{t("inventario_loading")}</span>
                      </div>
                    ) : filteredItems.length === 0 ? (
                      <div className="py-12 text-center">
                        <GastrometricsLogo className="mx-auto mb-4 h-24 w-24 opacity-[0.08]" />
                        <h3 className="text-lg font-medium text-foreground">{t("inventario_empty_title")}</h3>
                        <p className="mb-6 mt-1 text-muted-foreground">
                          {hasFilters ? t("inventario_empty_search_desc") : t("inventario_empty_no_search_desc")}
                        </p>
                        {hasFilters ? (
                          <Button
                            variant="outline"
                            onClick={clearFilters}
                          >
                            {t("inventario_clear_filters")}
                          </Button>
                        ) : (
                          <Button onClick={handleCreate}>
                            <PlusCircle className="h-4 w-4" />
                            {t("inventario_add_product_button")}
                          </Button>
                        )}
                      </div>
                    ) : (
                      <div data-tour="inv-table">
                        <StockList
                          items={filteredItems}
                          theoreticalStock={theoreticalStock}
                          packageContentOf={(item) => inventoryItemPackageContent(item, packageLookup)}
                          valueOf={(item) => valueById.get(item.id) ?? 0}
                          columns={columns}
                          onOpenDetails={setDetailItem}
                          stationNamesOf={hasStations ? stationNamesOf : undefined}
                          presentationPicker={(item) => <PresentationPicker item={item} businessId={businessId} onSaved={onPresentationSaved} />}
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Estaciones (docs/424): solo con estaciones; tocar una abre su panel. */}
              {hasStations && (
                <TabsContent value="stations" className="space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-muted-foreground">{t("stations_tab_desc")}</p>
                    {!isMember && (
                      <Button variant="outline" className="min-h-[40px] shrink-0" onClick={() => setEditingStation(null)} data-testid="stations-new">
                        <PlusCircle className="h-4 w-4" />
                        {t("stations_new_title")}
                      </Button>
                    )}
                  </div>
                  <StationsView stations={stations.stations} summaries={stationSummaries} onOpen={setDetailStation} />
                </TabsContent>
              )}

              {/* Resumen (docs/423): valoración arriba (solo con costos) y las gráficas del inventario. */}
              <TabsContent value="dashboard" className="space-y-4">
                <CostOnly>
                  <InventoryValuationCard items={items} ingredients={ingredients} packageLookup={packageLookup} businessId={businessId} />
                </CostOnly>
                <InventoryDashboard
                  inventoryItems={items}
                  inventoryHistory={inventoryHistory}
                  isLoading={isLoading}
                  packageLookup={packageLookup}
                />
              </TabsContent>

              <TabsContent value="control">
                <CostOnly fallback={<p className="py-8 text-center text-sm text-muted-foreground">{t("cost_gate_hidden")}</p>}>
                  <StockControlCard items={items} theoretical={theoreticalStock} packageLookup={packageLookup} />
                </CostOnly>
              </TabsContent>

              <TabsContent value="history">
                {inventoryHistory && inventoryHistory.length > 0 ? (
                  <HistoryView
                    inventoryHistory={inventoryHistory}
                    exportInventory={exportInventory}
                    isLoading={isLoading}
                  />
                ) : (
                  <Card>
                    <CardContent className="flex flex-col items-center justify-center py-16">
                      <Calendar className="mb-4 h-16 w-16 text-muted-foreground" />
                      <h3 className="text-lg font-medium">{t("inventario_history_empty_title")}</h3>
                      <p className="mb-6 mt-1 max-w-md text-center text-muted-foreground">
                        {t("inventario_history_empty_desc")}
                      </p>
                      <Button onClick={() => handleRegisterInventoryClick()}>
                        <ClipboardList className="h-4 w-4" />
                        {t("inventario_count_button")}
                      </Button>
                    </CardContent>
                  </Card>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </main>
      </div>

      <Dialog open={isNoIngredientsDialogOpen} onOpenChange={setIsNoIngredientsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              {t("inventario_no_ingredients_title")}
            </DialogTitle>
            <DialogDescription>{t("inventario_no_ingredients_desc")}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center p-4">
            <Package className="h-10 w-10 text-muted-foreground" aria-hidden />
          </div>
          <p className="text-center text-sm text-muted-foreground px-4">{t("inventario_no_ingredients_body")}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsNoIngredientsDialogOpen(false)}>
              {t("common_cancel")}
            </Button>
            <Button onClick={navigateToIngredients}>
              {t("inventario_go_to_ingredients_button")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedItem ? t("inventario_edit_item_title") : t("inventario_add_item_title")}</DialogTitle>
            <DialogDescription>{t("inventario_item_form_desc")}</DialogDescription>
          </DialogHeader>
          <InventoryForm
            onSubmit={handleSubmit}
            onCancel={handleCancel}
            initialData={selectedItem}
            ingredients={ingredients}
            linked={selectedItem ? ingredients.some((ing) => ing.id === selectedItem.id) : undefined}
          />
        </DialogContent>
      </Dialog>

      {user && countSheetOpen === `${user.id}:${businessId || "main"}` && canExportCountSheet === true && (
        <CountSheetDialog key={`${user.id}:${businessId || "main"}`} userId={user.id} businessId={businessId}
          initialStation={stationFilter} initialCategory={categoryFilter} initialMenuId={menuFilter} onClose={() => setCountSheetOpen(false)} />
      )}

      <RegisterInventoryModal
        open={isRegisterModalOpen}
        onOpenChange={(open) => {
          setIsRegisterModalOpen(open)
          if (!open) {
            refreshInventoryData()
          }
        }}
        ingredients={ingredients}
        businessId={businessId}
        stations={stations.stations}
        initialStationId={countStationId}
        initialMenuId={countStationId ? "" : menuFilter}
        menuOptions={menuOptions}
      />

      {/* «Registrar pérdida» desde Acciones (docs/423): primero se elige el producto. */}
      <Dialog
        open={lossPickerOpen}
        onOpenChange={(open) => {
          setLossPickerOpen(open)
          if (!open) setLossSearch("")
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("stock_loss_action")}</DialogTitle>
            <DialogDescription>{t("inventario_loss_pick_desc")}</DialogDescription>
          </DialogHeader>
          <Input
            type="search"
            autoFocus
            value={lossSearch}
            onChange={(e) => setLossSearch(e.target.value)}
            placeholder={t("inventario_search_placeholder")}
            aria-label={t("inventario_search_placeholder")}
          />
          <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-md border border-border" data-testid="inventory-loss-picker">
            {items
              .filter((i) => i.name.toLowerCase().includes(lossSearch.toLowerCase()))
              .map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent/60"
                    onClick={() => {
                      setLossPickerOpen(false)
                      setLossSearch("")
                      setLossItem(i)
                    }}
                  >
                    <span className="min-w-0 truncate font-medium">{i.name}</span>
                    <StockStatusBadge status={statusOf(i)} />
                  </button>
                </li>
              ))}
          </ul>
        </DialogContent>
      </Dialog>

      <InventarioInfoDialog open={isInfoDialogOpen} onOpenChange={setIsInfoDialogOpen} />

      {/* Panel de acciones del producto: clic o toque en su fila (docs/219). */}
      <DetailPanel
        open={detailItem !== null}
        onOpenChange={(open) => !open && setDetailItem(null)}
        title={detailItem?.name ?? ""}
        badges={detailItem ? [{ label: t(STATUS_LABEL[statusOf(detailItem)]), tone: "accent" }] : []}
        stats={
          detailItem
            ? [
                {
                  label: t("inventario_col_estimated"),
                  value: (() => {
                    const est = estimatedStock(detailItem.currentStock, theoreticalStock.get(detailItem.id)?.theoretical)
                    return est === null ? "—" : formatStockAmount(est, detailItem.unit, language)
                  })(),
                },
                { label: t("panel_stock_min"), value: formatStockAmount(detailItem.minStock || 0, detailItem.unit, language) },
                {
                  label: t("inventario_col_last_count"),
                  value: detailItem.stockCountedAt ? formatDate(detailItem.stockCountedAt, getDateLocale(language)) : "—",
                },
                { label: t("ingredientes_col_supplier"), value: detailItem.supplier || "—" },
                ...(hasStations ? [{ label: t("stations_column"), value: stationNamesOf(detailItem).join(", ") || "—" }] : []),
                ...(seeCosts
                  ? [
                      { label: t("panel_stock_value"), value: formatCurrency(valueById.get(detailItem.id) ?? 0) },
                      { label: t("panel_purchase_price"), value: formatCurrency(detailItem.price || 0) },
                    ]
                  : []),
              ]
            : []
        }
        actions={
          detailItem
            ? [
                { key: "count", label: t("inventario_count_button"), icon: ClipboardList, primary: true, onClick: () => handleRegisterInventoryClick() },
                // Derrame, rota, cortesía fuera del POS, vencido (docs/283).
                { key: "loss", label: t("stock_loss_action"), icon: PackageMinus, onClick: () => setLossItem(detailItem) },
                { key: "edit", label: t("common_edit"), icon: Edit, onClick: () => handleEdit(detailItem) },
                { key: "ingredient", label: t("inventario_view_ingredient"), icon: Carrot, onClick: () => router.push(ingredientsHref) },
                { key: "history", label: t("panel_view_history"), icon: History, onClick: () => setActiveTab("history") },
              ]
            : []
        }
        danger={detailItem ? { key: "delete", label: t("common_delete"), icon: Trash2, onClick: () => handleDelete(detailItem.id) } : undefined}
      >
        {detailItem && !detailItem.presentation && (
          <div className="mb-4 space-y-2 rounded-lg border border-warning/40 bg-warning-soft/50 p-3" data-testid="inventory-presentation-missing">
            <p className="text-sm font-medium text-foreground">{t("inventario_table_presentation")}</p>
            <p className="text-xs text-muted-foreground">{t("inventario_presentation_missing_hint")}</p>
            <PresentationPicker item={detailItem} businessId={businessId} onSaved={onPresentationSaved} className="w-full" />
          </div>
        )}
        {detailItem && <StockBreakdown item={detailItem} entry={theoreticalStock.get(detailItem.id)} />}
      </DetailPanel>

      <StockLossDialog
        item={lossItem}
        packageContent={lossItem ? inventoryItemPackageContent(lossItem, packageLookup) : undefined}
        open={lossItem !== null}
        onOpenChange={(open) => !open && setLossItem(null)}
        onSave={async ({ quantity, reason, note }) => {
          if (!lossItem) return false
          const updated = await recordStockLoss(lossItem.id, { quantity, reason, note, by: user?.email ?? undefined }, businessId)
          if (!updated) {
            toast({ title: t("stock_loss_error"), variant: "destructive" })
            return false
          }
          setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)))
          if (detailItem?.id === updated.id) setDetailItem(updated)
          toast({ title: t("stock_loss_saved").replace("{name}", updated.name) })
          return true
        }}
      />

      {/* Estaciones (docs/424) */}
      <StationsSetupDialog
        open={stationsSetupOpen}
        onOpenChange={setStationsSetupOpen}
        recipes={recipesForStock}
        ingredients={ingredients}
        items={items}
        onCreate={async (created) => {
          const next = created.reduce((doc, st) => upsertStation(doc, st), stations)
          if (await persistStations(next)) {
            setStationsSetupOpen(false)
            setActiveTab("stations")
            toast({ title: t("stations_created").replace("{n}", String(created.length)) })
          }
        }}
        onCreateEmpty={() => {
          setStationsSetupOpen(false)
          setEditingStation(null)
        }}
      />
      <StationEditor
        open={editingStation !== undefined}
        onOpenChange={(open) => !open && setEditingStation(undefined)}
        station={editingStation ?? null}
        takenSections={takenSections(editingStation?.id ?? null)}
        businessId={businessId}
        recipes={recipesForStock}
        ingredients={ingredients}
        items={items}
        onSave={async (st) => {
          if (await persistStations(upsertStation(stations, st))) {
            setEditingStation(undefined)
            setActiveTab("stations")
            toast({ title: t("stations_saved").replace("{name}", st.name) })
          }
        }}
      />
      <DetailPanel
        open={detailStation !== null}
        onOpenChange={(open) => !open && setDetailStation(null)}
        title={detailStation?.name ?? ""}
        badges={detailStation?.responsible?.name ? [{ label: t("stations_responsible_is").replace("{name}", detailStation.responsible.name) }] : []}
        stats={
          detailStation
            ? (() => {
                const sum = stationSummaries.get(detailStation.id)
                return [
                  { label: t("stations_products_label"), value: String(sum?.total ?? 0) },
                  {
                    label: t("stations_counted_label"),
                    value: t("stations_counted_short").replace("{counted}", String(sum?.counted ?? 0)).replace("{total}", String(sum?.total ?? 0)),
                  },
                  { label: t("inventario_stat_restock"), value: String(sum?.restock ?? 0) },
                  { label: t("inventario_col_last_count"), value: sum?.lastCountAt ? formatDate(sum.lastCountAt, getDateLocale(language)) : "—" },
                ]
              })()
            : []
        }
        actions={
          detailStation
            ? [
                { key: "count", label: t("stations_count_action"), icon: ClipboardList, primary: true, onClick: () => handleRegisterInventoryClick(detailStation.id) },
                {
                  key: "products",
                  label: t("stations_view_products"),
                  icon: Search,
                  onClick: () => {
                    clearFilters()
                    setStationFilter(detailStation.id)
                    setActiveTab("inventory")
                  },
                },
                { key: "mep", label: t("stations_open_mep"), icon: GmMep, onClick: () => router.push(mepHref(detailStation.id)) },
                ...(!isMember ? [{ key: "edit", label: t("common_edit"), icon: Edit, onClick: () => setEditingStation(detailStation) }] : []),
              ]
            : []
        }
        danger={
          detailStation && !isMember
            ? {
                key: "delete",
                label: t("common_delete"),
                icon: Trash2,
                onClick: async () => {
                  const st = detailStation
                  if (!(await confirm(t("stations_delete_confirm").replace("{name}", st.name)))) return
                  if (await persistStations(removeStation(stations, st.id))) {
                    if (stationFilter === st.id) setStationFilter("")
                    if (stations.stations.length === 1) setActiveTab("inventory")
                  }
                },
              }
            : undefined
        }
      >
        {detailStation && detailStation.classifications.length > 0 && (
          <p className="pb-4 text-sm text-muted-foreground">
            {t("stations_sections_in_mep").replace("{n}", String(detailStation.classifications.length))}
          </p>
        )}
      </DetailPanel>
      {confirmDialog}

      <AdviceSignal id="inventario-08" when={guidanceStockLoaded&&guidanceHistoryLoaded&&ownCounted&&[...theoreticalStock.entries()].some(([id,s])=>items.some(i=>i.id===id&&!isExampleIngredientName(i.name))&&s.lastCountVariance!==null&&s.lastCountVariance<0)&&!hasGuidanceFact(user?.id,businessId,"inventory-loss-review-used")} selector='[data-tour="inv-control-tab"]'/>
      <AdviceSignal id="inventario-02" when={guidanceStockLoaded&&!isLoading&&ownCounted&&items.some(i=>!isExampleIngredientName(i.name)&&i.currentStock!==null&&Number.isFinite(i.currentStock)&&i.minStock>0)&&!hasGuidanceFact(user?.id,businessId,"inventory-status-used")&&canAccessInventory===true} selector='[data-testid="inventory-status-filter"]'/>
      <AdviceSignal id="inventario-06" when={guidanceStockLoaded&&!isLoading&&seeCosts&&items.some(i=>!isExampleIngredientName(i.name)&&i.currentStock!==null&&i.currentStock>0&&i.price>0&&(packageLookup(i.id)??0)>0)&&canAccessInventory===true} selector='[data-tour="inv-value"]'/>
      <AdviceSignal id="extra-05" when={guidanceStockLoaded&&guidanceHistoryLoaded&&!isLoading&&ownCounted&&items.some(i=>!!i.presentation&&i.currentStock!==null&&!isExampleIngredientName(i.name)&&(packageLookup(i.id)??0)>1)&&historyForStock.some(s=>s.inventoryMode==="metric"&&s.type!=="purchase")&&!historyForStock.some(s=>s.inventoryMode==="presentation")&&canAccessInventory===true} selector='[data-tour="inv-register"]'/>
      <AdviceSignal id="inventario-03" when={guidanceStockLoaded&&guidanceHistoryLoaded&&!isLoading&&ownIngredientsForCount&&!ownCounted&&!historyForStock.length&&canAccessInventory===true} selector='[data-tour="inv-register"]'/>
      <AdviceSignal id="inventario-05" when={guidanceStockLoaded&&guidanceHistoryLoaded&&hasStations&&ownCounted&&!historyForStock.some(s=>!!s.stationId)&&canAccessInventory===true} selector='[data-tour="inv-register"]'/>
      <AdviceSignal id="inventario-11" when={canAccessInventory===true&&canExportCountSheet===true&&hasGuidanceFact(user?.id,businessId,"count-sheet-exported")&&!hasGuidanceFact(user?.id,businessId,"count-sheet-bound")} selector='[data-tour="inv-register"]'/>
      <AdviceSignal id="inventario-12" when={canAccessInventory===true&&guidanceStockLoaded&&ownIngredientsForCount&&hasGuidanceFact(user?.id,businessId,"barcode-count-eligible")&&!hasGuidanceFact(user?.id,businessId,"barcode-count-used")} selector='[data-tour="inv-register"]'/>
      {/* Pistas por acción (docs/219): después del primer conteo, el stock teórico; y el primer panel. */}
      <ActionHint
        id="inventory-theoretical"
        when={guidanceStockLoaded&&guidanceHistoryLoaded&&ownCounted&&[...theoreticalStock.entries()].some(([id,s])=>items.some(i=>i.id===id&&!isExampleIngredientName(i.name))&&(s.consumed>0||s.received!==0))&&historyForStock.length>0}
        selector='[data-tour="inv-table"]'
        title={t("hint_inventory_theoretical_title")}
        description={t("hint_inventory_theoretical_desc")}
        tip={t("hint_inventory_theoretical_tip")}
        delay={1500}
      />
      <ActionHint
        id="inventory-panel"
        when={detailItem !== null}
        selector='[data-tour="detail-panel-actions"]'
        title={t("hint_inventory_panel_title")}
        description={t("hint_inventory_panel_desc")}
        delay={900}
      />
    </div>
  )
}
