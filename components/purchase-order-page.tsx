"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { useRouter, useParams, useSearchParams } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { getPurchaseOrders, savePurchaseOrders, duplicatePurchaseOrder, ensurePurchaseOrdersLoaded } from "@/lib/storage/purchase-orders"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { logActivity } from "@/lib/services/activity-log"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/utils"
import { PurchaseOrderForm, type PurchaseOrderFormData, type PurchaseOrderFormItem } from "./purchase-order-form"
import {
  PackageSearch,
  CircleHelp,
  Info,
  FileUp,
} from "lucide-react"
import { OrdenesCompraTour } from "@/components/page-tours"
import { Sidebar } from "@/components/sidebar"

import { getIngredients, updateIngredient, ensureIngredientsLoaded } from "@/lib/storage/ingredients"
import { getInventory, ensureInventoryLoaded, receivePurchaseOrderIntoInventory } from "@/lib/storage/inventory"
import { getRecipes, ensureRecipesLoaded } from "@/lib/storage/recipes"
import { getMenuById, ensureMenusLoaded } from "@/lib/menus"
import type { PurchaseOrderComputationResult } from "@/lib/purchase-orders"
import { fetchBookingsForProduction } from "@/lib/storage/bookings"
import { generateMenuIngredientList, generateRecipeIngredientList, generateForecastIngredientList, generateBookingsIngredientList } from "@/lib/menus"
import { getSalesImports, ensureSalesImportsLoaded } from "@/lib/storage/sales-imports"
import { sortPurchaseOrderItemsBySupplier, sortPurchaseOrderItemsByCategory } from "@/lib/purchase-orders"
import { splitOrderBySupplier } from "@/lib/purchase-order-split"
import { computePresentationQuantity } from "@/lib/utils/presentation-quantity"
import { ActivityTracker } from "@/lib/activity-tracker"
import { getBusinessById } from "@/lib/storage/businesses"
import { downloadPurchaseOrderPDF, generatePurchaseOrderPDF, generatePurchaseOrderPDFFilename } from "@/lib/pdf/purchase-order-pdf-generator"
import { ShareDocumentMenu } from "@/components/share-document-menu"
import { DetailPanel, openOnActivate } from "@/components/detail-panel"
import { ActionHint } from "@/components/action-hint"
import { AdviceSignal,hasGuidanceFact,markGuidanceFact } from "@/lib/contextual-guidance/client"
import { isExampleIngredientName } from "@/lib/example-seed"
import { usePurchaseOrdersLoaded } from "@/lib/storage/purchase-orders"
import { Edit, Copy, Trash2, PackageCheck, Undo2 } from "lucide-react"
import { PurchaseReceiveDialog } from "@/components/purchase-receive-dialog"
import { ConfirmedReceiptsHistory } from "@/components/purchases/confirmed-receipts-history"
import { ReceiptOcrReviewDialog } from "@/components/purchases/receipt-ocr-review-dialog"
import { ContextualScannerButton } from "@/components/barcode/contextual-scanner"
import { createReceiptScannerAdapter, type StagedReceiptScan } from "@/lib/receipt-scanner-adapter"
import { PurchaseReturnDialog } from "@/components/purchase-return-dialog"
import { PurchaseReceiptSummary } from "@/components/purchase-receipt-summary"
import { landedUnitCost, receiptLines, receiptSummary, returnValue, lineKey } from "@/lib/purchase-receipt"
import { returnToSupplierFromInventory } from "@/lib/storage/inventory"
import { useTaxProfile } from "@/lib/storage/tax-profile"
import { taxToCostShare } from "@/lib/purchase-tax"
import type { PurchaseReceipt, PurchaseReturn } from "@/types/purchase-order"
import { purchaseOrderShareText } from "@/lib/share-text"
import { Download } from "lucide-react"
import { hasFeatureAccess, useFeatureAccess, useActiveMembership, useCurrentPlanSlug } from "@/lib/plan-access"
import { hasPdfAccess, usePdfAccess } from "@/lib/plan-access" // PDF por tipo (docs/303)
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { getAccessBlockReason } from "@/lib/plan-access"
import type { Ingredient } from "@/types/ingredient"
import { unitAbbreviations } from "@/types/ingredient"
import { getUnitLabel } from "@/lib/ingredient-labels"
import type { PurchaseOrder } from "@/types/purchase-order"
import { buildPackageContentLookup, inventoryItemValue } from "@/lib/inventory-value"
import { formatDate, toIsoDate } from "@/lib/date-format"
import { getPackageContent } from "@/lib/beverage"
import { suggestedRestockQuantity } from "@/lib/inventory-status"
import { useContinueParam } from "@/hooks/use-continue-param"
import { beginReceiptScope, confirmPurchaseReceipt, returnConfirmedPurchaseOrder, type ReceiptScope, type ConfirmedReceiptLine } from "@/lib/storage/purchase-receipts"
import { getCurrentCurrencyCode } from "@/lib/currency"
import { receiptValuationCopy } from "@/lib/i18n/receipt-valuation-copy"
import { recordScannerMetric } from "@/lib/scanner-metrics"
import { barcodeCatalog } from "@/lib/storage/barcode-catalog"
import type { BarcodeCatalogSnapshot } from "@/lib/barcode-catalog-contract"

export function PurchaseOrderPage() {
  const router = useRouter()
  const params = useParams()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const { user } = useAuth()
  const { t, language } = useLanguage()
  // Nombre legible para las órdenes sugeridas: antes llevaban una marca de tiempo interna
  // ("OC-almuerzo-1788297564730", docs/156). Se puede editar en el formulario.
  const orderDateLabel = () =>
    formatDate(new Date())
  const businessId = params?.id as string | undefined
  const taxProfile = useTaxProfile(businessId)

  const orderStatusLabels: Record<string, string> = {
    pending: t("ordenes_status_pending"),
    approved: t("ordenes_status_approved"),
    ordered: t("ordenes_status_ordered"),
    received: t("ordenes_status_received"),
    cancelled: t("ordenes_status_cancelled"),
  }
  const canAccessManualOrders = useFeatureAccess("purchase_orders_manual")
  const canAccessAutoOrders = useFeatureAccess("purchase_orders_auto")
  const canAccessInventory = useFeatureAccess("inventory")
  const ownTier = useCurrentPlanSlug()
  const membership = useActiveMembership()
  const effectiveTier = membership.member?.ownerPlanSlug ?? ownTier
  const stockEntitled = ["chef-de-partie","sous-chef","chef-ejecutivo"].includes(effectiveTier ?? "")
  const canAtomicReceipt = (canAccessManualOrders === true || canAccessAutoOrders === true) && ["home-cook","chef-de-partie","sous-chef","chef-ejecutivo"].includes(effectiveTier ?? "") && (!stockEntitled || canAccessInventory === true)
  // PDF de la orden (para el proveedor): nivel «Para compartir» o más en Equipo (docs/216).
  const canExportOrderPdf = usePdfAccess("purchase_order", "export")

  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const guidanceOrdersLoaded=usePurchaseOrdersLoaded(businessId||"main")
  const [searchTerm, setSearchTerm] = useState("")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null)
  const [suggestedFormData, setSuggestedFormData] = useState<PurchaseOrderFormData | null>(null)
  // La orden generada desde un menú ya trae el proveedor real por ingrediente — el
  // campo único de "Proveedor" para toda la orden no aplica ahí (ver
  // components/purchase-order-form.tsx, prop hideSupplierField).
  const [isSuggestedFromMenu, setIsSuggestedFromMenu] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [standaloneReceiptOpen,setStandaloneReceiptOpen]=useState(false)
  const [receiptSuppliers,setReceiptSuppliers]=useState<{id:string;name:string}[]>([])
  const standaloneScopeRef=useRef<ReceiptScope|null>(null)
  const standaloneKey=JSON.stringify([user?.id??null,businessId??null,standaloneReceiptOpen])
  const standaloneActive=useRef({key:standaloneKey,active:false})
  standaloneActive.current={key:standaloneKey,active:standaloneReceiptOpen&&!!user&&canAtomicReceipt}
  useEffect(()=>{
    standaloneScopeRef.current=null
    if(!standaloneActive.current.active||!user)return
    let cancelled=false
    const active=()=>!cancelled&&standaloneActive.current.key===standaloneKey&&standaloneActive.current.active
    void beginReceiptScope(user.id,businessId??null).then(scope=>{if(active())standaloneScopeRef.current=scope}).catch(()=>{})
    return ()=>{cancelled=true;standaloneScopeRef.current=null}
  },[standaloneKey,canAtomicReceipt,user?.id,businessId])
  useEffect(()=>{
    setReceiptSuppliers([]);if(!user||(!canAccessManualOrders&&!canAccessAutoOrders))return
    let live=true
    void barcodeCatalog({op:"list",context:"purchase",businessId:businessId==="main"?null:businessId??null}).then(r=>{const list=(r as BarcodeCatalogSnapshot).providers;if(live&&Array.isArray(list))setReceiptSuppliers(list.map(p=>({id:p.id,name:p.name})))}).catch(()=>{})
    return()=>{live=false}
  },[user?.id,businessId,canAccessManualOrders,canAccessAutoOrders])
  const [inventoryItems, setInventoryItems] = useState<ReturnType<typeof getInventory>>([])
  const [recipeIngredientCounts, setRecipeIngredientCounts] = useState<[string, number][]>([])
  const [isAutoSuggestInfoOpen, setIsAutoSuggestInfoOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      ensureIngredientsLoaded(businessId),
      ensureInventoryLoaded(businessId),
      ensureRecipesLoaded(businessId),
    ]).then(() => {
      if (cancelled) return
      setIngredients(getIngredients(businessId))
      setInventoryItems(getInventory(businessId))

      const recipes = getRecipes(businessId)
      const counts = new Map<string, number>()
      recipes.forEach((r) => {
        const namesInRecipe = new Set((r.ingredients || []).map((ing) => ing.name).filter(Boolean))
        namesInRecipe.forEach((name) => counts.set(name, (counts.get(name) || 0) + 1))
      })
      setRecipeIngredientCounts(Array.from(counts.entries()).sort((a, b) => b[1] - a[1]))
    })
    return () => {
      cancelled = true
    }
  }, [businessId])

  const mostUsedIngredients = useMemo(() => recipeIngredientCounts.slice(0, 3), [recipeIngredientCounts])

  // Precio del envase ÷ su contenido (lib/inventory-value.ts, docs/136).
  const packageLookup = useMemo(() => buildPackageContentLookup(ingredients), [ingredients])
  const mostSpentInventoryIngredients = useMemo(
    () =>
      [...inventoryItems]
        .map((item) => ({ ...item, totalValue: inventoryItemValue(item, packageLookup) }))
        .filter((item) => item.totalValue > 0)
        .sort((a, b) => b.totalValue - a.totalValue)
        .slice(0, 3),
    [inventoryItems, packageLookup],
  )

  const mostExpensiveIngredients = useMemo(
    () =>
      // Por precio de compra (lo que se paga por el paquete): comparar precio por gramo
      // contra precio por unidad mezclaba cosas no comparables (docs/156).
      [...ingredients]
        .filter((ing) => (ing.pricing?.purchasePrice || 0) > 0)
        .sort((a, b) => (b.pricing?.purchasePrice || 0) - (a.pricing?.purchasePrice || 0))
        .slice(0, 3),
    [ingredients],
  )

  const lowStockItems = useMemo(
    () => inventoryItems.filter((item) => item.status === "low" || item.status === "critical"),
    [inventoryItems],
  )

  const handleDownloadOrderPDF = (order: PurchaseOrder) => {
    try {
      const business = getBusinessById(businessId || "main")
      downloadPurchaseOrderPDF(order, { businessName: business?.name, businessLogo: business?.logo, businessId: businessId || "main" })
    } catch (error) {
      console.error("Error downloading purchase order PDF:", error)
      toast({
        title: t("ordenes_toast_pdf_error_title"),
        description: t("ordenes_toast_pdf_error_desc"),
        variant: "destructive",
      })
    }
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await Promise.all([
        businessId ? ensurePurchaseOrdersLoaded(businessId) : Promise.resolve(),
        businessId ? ensureMenusLoaded(businessId) : Promise.resolve(),
        businessId ? ensureIngredientsLoaded(businessId) : Promise.resolve(),
        businessId ? ensureRecipesLoaded(businessId) : Promise.resolve(),
      ])
      if (cancelled) return
      loadOrdersAndDeepLinks()
    })()
    return () => {
      cancelled = true
    }
  }, [businessId, searchParams, toast, t])

  /** Abre la orden sugerida con la lista que sale del pronóstico o de los encargos (docs/322, docs/448). */
  function openSuggested(result: PurchaseOrderComputationResult, prefix: string, name: string, notes: string) {
    const items: PurchaseOrderFormItem[] = sortPurchaseOrderItemsByCategory(
      result.items.map((item, index) => ({
        id: `${prefix}-${item.ingredientId}-${index}`,
        ingredientId: item.ingredientId,
        ingredientName: item.ingredientName,
        quantity: Math.round(item.quantity * 100) / 100,
        unit: item.unit,
        unitPrice: Math.round(item.unitPrice * 1e6) / 1e6,
        totalPrice: Math.round(item.totalPrice * 100) / 100,
        supplier: item.supplier || "",
        category: item.category,
        presentation: item.presentation,
        presentationQuantity: item.presentationQuantity,
      })),
    )
    const subtotal = items.reduce((sum, item) => sum + item.totalPrice, 0)
    setEditingOrder(null)
    setIsSuggestedFromMenu(true)
    setSuggestedFormData({
      orderNumber: `OC ${name} · ${orderDateLabel()}`,
      supplier: "",
      orderDate: toIsoDate(new Date()),
      expectedDeliveryDate: "",
      status: "pending",
      items,
      subtotal,
      tax: 0,
      total: subtotal,
      notes,
    })
    setIsCreateDialogOpen(true)
  }

  function loadOrdersAndDeepLinks() {
    const loadedOrders = businessId ? getPurchaseOrders(businessId) : []
    setOrders(loadedOrders)

    // Deep-link desde menu-y-compras: ?edit={orderId} abre directo el diálogo de edición.
    const editId = searchParams.get("edit")
    if (editId) {
      const orderToEdit = loadedOrders.find((o) => o.id === editId)
      if (orderToEdit) {
        setEditingOrder(orderToEdit)
        setIsCreateDialogOpen(true)
      } else {
        toast({
          title: t("ordenes_toast_order_not_found_title"),
          description: t("ordenes_toast_order_not_found_desc"),
          variant: "destructive",
        })
      }
      return
    }

    // Deep-link desde /menus ("Generar Orden de Compra" en el menú de acciones de un
    // menú): ?fromMenu={menuId} arma una orden sugerida a partir de lo que ese menú
    // necesita (ver lib/menus.ts generateMenuIngredientList) menos lo que ya hay en
    // inventario, y abre el diálogo ya lleno para revisar antes de guardar.
    // docs/322: ?forecast=7 desde Reportes → Planear arma la orden con lo que se espera vender
    // en los próximos días (pronóstico) menos lo que ya hay en inventario.
    // docs/448: ?bookings=1 (y &day=AAAA-MM-DD) desde Encargos o su MEP.
    if (searchParams.get("bookings") && businessId) {
      if (!hasFeatureAccess("purchase_orders_auto")) {
        toast({ title: t("ordenes_toast_plan_locked_title"), description: t("ordenes_toast_plan_locked_auto_menu_desc"), variant: "destructive" })
        return
      }
      fetchBookingsForProduction(businessId)
        .then(({ bookings }) => {
          const result = generateBookingsIngredientList(businessId, bookings, searchParams.get("day"))
          if (result.items.length === 0) toast({ title: t("ordenes_toast_nothing_to_buy_title"), description: t("bk_order_nothing") })
          else openSuggested(result, "bookings", t("bk_order_name"), t("bk_order_notes"))
        })
        .catch((error) => {
          console.error("[PurchaseOrders] encargos:", error)
          toast({ title: t("bk_load_error"), variant: "destructive" })
        })
      return
    }
    const forecastParam = searchParams.get("forecast")
    if (forecastParam && businessId) {
      if (!hasFeatureAccess("purchase_orders_auto")) {
        toast({ title: t("ordenes_toast_plan_locked_title"), description: t("ordenes_toast_plan_locked_auto_menu_desc"), variant: "destructive" })
        return
      }
      const horizon = Math.min(14, Math.max(1, Number(forecastParam) || 7))
      ensureSalesImportsLoaded(businessId).then(() => {
        const result = generateForecastIngredientList(businessId, getSalesImports(businessId), toIsoDate(new Date()), horizon)
        if (result.items.length === 0) {
          toast({ title: t("ordenes_toast_nothing_to_buy_title"), description: t("forecast_order_nothing") })
          return
        }
        openSuggested(result, "forecast", t("forecast_order_name"), t("forecast_order_notes").replace("{days}", String(horizon)).replace("{amount}", formatCurrency(result.forecastRevenue)))
      })
      return
    }

    const fromMenuId = searchParams.get("fromMenu")
    if (fromMenuId && businessId) {
      if (!hasFeatureAccess("purchase_orders_auto")) {
        toast({
          title: t("ordenes_toast_plan_locked_title"),
          description: t("ordenes_toast_plan_locked_auto_menu_desc"),
          variant: "destructive",
        })
        return
      }

      const menu = getMenuById(businessId, fromMenuId)
      if (!menu) {
        toast({
          title: t("ordenes_toast_menu_not_found_title"),
          description: t("ordenes_toast_menu_not_found_desc"),
          variant: "destructive",
        })
        return
      }

      const result = generateMenuIngredientList(businessId, menu)
      if (result.unscaledRecipes?.length) {
        toast({
          title: t("ordenes_toast_unscaled_title"),
          description: t("ordenes_toast_unscaled_desc").replace("{recipes}", result.unscaledRecipes.join(", ")),
        })
      }
      if (result.items.length === 0) {
        toast({
          title: t("ordenes_toast_nothing_to_buy_title"),
          description: t("ordenes_toast_nothing_to_buy_desc"),
        })
        return
      }

      const currentIngredients = getIngredients(businessId)
      const items: PurchaseOrderFormItem[] = sortPurchaseOrderItemsByCategory(
        result.items.map((item, index) => ({
          id: `menu-${fromMenuId}-${item.ingredientId}-${index}`,
          ingredientId: item.ingredientId,
          ingredientName: item.ingredientName,
          quantity: Math.round(item.quantity * 100) / 100,
          unit: item.unit,
          unitPrice: Math.round(item.unitPrice * 1e6) / 1e6, // precio por g/ml: centavos lo arruinaban (docs/187)
          totalPrice: Math.round(item.totalPrice * 100) / 100,
          supplier: item.supplier || "",
          category: item.category,
          presentation: item.presentation,
          presentationQuantity: item.presentationQuantity,
        })),
      )
      const subtotal = items.reduce((sum, item) => sum + item.totalPrice, 0)

      setEditingOrder(null)
      setIsSuggestedFromMenu(true)
      setSuggestedFormData({
        orderNumber: `OC ${menu.name} · ${orderDateLabel()}`,
        supplier: "",
        orderDate: toIsoDate(new Date()),
        expectedDeliveryDate: "",
        status: "pending",
        items,
        subtotal,
        tax: 0,
        total: subtotal,
        notes: t("ordenes_notes_from_menu").replace("{menu}", menu.name),
      })
      setIsCreateDialogOpen(true)
      toast({
        title: t("ordenes_toast_generated_from_menu_title"),
        description: t("ordenes_toast_generated_from_menu_desc").replace("{count}", String(items.length)).replace("{menu}", menu.name),
      })
      return
    }

    // Deep-link desde Ficha Técnica ("Generar Orden de Compra" en el encabezado de una
    // receta): ?fromRecipe={recipeId}&compax={n} arma una orden sugerida a partir de
    // los ingredientes de esa receta (con inventario ya restado, ver
    // lib/menus.ts generateRecipeIngredientList), y abre el diálogo ya lleno para
    // revisar antes de guardar. `compax` es opcional — llega escalado si el
    // Modificador de PAX estaba activo en la Ficha Técnica (ver docs/112), y se omite
    // (equivalente a 1) si no.
    const fromRecipeId = searchParams.get("fromRecipe")
    if (fromRecipeId && businessId) {
      if (!hasFeatureAccess("purchase_orders_auto")) {
        toast({
          title: t("ordenes_toast_plan_locked_title"),
          description: t("ordenes_toast_plan_locked_auto_menu_desc"),
          variant: "destructive",
        })
        return
      }

      const recipe = getRecipes(businessId).find((r) => r.id === fromRecipeId)
      if (!recipe) {
        toast({
          title: t("ordenes_toast_recipe_not_found_title"),
          description: t("ordenes_toast_recipe_not_found_desc"),
          variant: "destructive",
        })
        return
      }

      const compaxParam = searchParams.get("compax")
      const compax = compaxParam ? Number.parseFloat(compaxParam) : 1
      const result = generateRecipeIngredientList(businessId, fromRecipeId, isNaN(compax) || compax <= 0 ? 1 : compax)
      if (result.items.length === 0) {
        toast({
          title: t("ordenes_toast_nothing_to_buy_title"),
          description: t("ordenes_toast_nothing_to_buy_recipe_desc"),
        })
        return
      }

      const items: PurchaseOrderFormItem[] = sortPurchaseOrderItemsByCategory(
        result.items.map((item, index) => ({
          id: `recipe-${fromRecipeId}-${item.ingredientId}-${index}`,
          ingredientId: item.ingredientId,
          ingredientName: item.ingredientName,
          quantity: Math.round(item.quantity * 100) / 100,
          unit: item.unit,
          unitPrice: Math.round(item.unitPrice * 1e6) / 1e6, // precio por g/ml: centavos lo arruinaban (docs/187)
          totalPrice: Math.round(item.totalPrice * 100) / 100,
          supplier: item.supplier || "",
          category: item.category,
          presentation: item.presentation,
          presentationQuantity: item.presentationQuantity,
        })),
      )
      const subtotal = items.reduce((sum, item) => sum + item.totalPrice, 0)

      setEditingOrder(null)
      setIsSuggestedFromMenu(true)
      setSuggestedFormData({
        orderNumber: `OC ${recipe.name} · ${orderDateLabel()}`,
        supplier: "",
        orderDate: toIsoDate(new Date()),
        expectedDeliveryDate: "",
        status: "pending",
        items,
        subtotal,
        tax: 0,
        total: subtotal,
        notes: t("ordenes_notes_from_recipe").replace("{recipe}", recipe.name),
      })
      setIsCreateDialogOpen(true)
      toast({
        title: t("ordenes_toast_generated_from_recipe_title"),
        description: t("ordenes_toast_generated_from_recipe_desc")
          .replace("{count}", String(items.length))
          .replace("{recipe}", recipe.name),
      })
    }
  }

  // Fija/cambia la presentación de un ingrediente directo desde la orden de compra (el
  // usuario la está viendo faltante justo ahí) y la persiste en su ficha, para que no
  // vuelva a faltar en la próxima orden que lo incluya.
  const handlePresentationPersist = (ingredientId: string, presentation: string) => {
    if (!businessId) return
    updateIngredient(ingredientId, { presentation: presentation as Ingredient["presentation"] }, businessId)
    setIngredients(getIngredients(businessId))
  }

  // Filtrar órdenes según término de búsqueda y estado
  const filteredOrders = orders.filter((order) => {
    const matchesSearch = order.name.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesStatus = statusFilter === "all" || (order.status || "pending") === statusFilter
    return matchesSearch && matchesStatus
  })

  // Ordenar por fecha de creación (más reciente primero)
  const sortedOrders = [...filteredOrders].sort(
    (a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime(),
  )

  // Funciones para crear, editar y eliminar órdenes
  const handleCreateOrder = () => {
    setEditingOrder(null)
    setSuggestedFormData(null)
    setIsSuggestedFromMenu(false)
    setIsCreateDialogOpen(true)
  }
  // ?continuar=1 («Continúa donde lo dejaste», docs/407): orden nueva con su borrador.
  useContinueParam(handleCreateOrder)

  // Genera una orden pre-llenada a partir de los ingredientes con stock bajo/crítico
  // (mismo status que ya calcula Inventario, ver types/inventory.ts). No se guarda nada
  // todavía: solo abre el formulario ya lleno para que el usuario revise cantidades y
  // proveedor antes de confirmar, igual que si la hubiera armado a mano.
  const handleAutoSuggestLocked = () => {
    toast({
      title: t("ordenes_toast_plan_locked_title"),
      description: t("ordenes_toast_plan_locked_auto_stock_desc"),
      variant: "destructive",
    })
  }

  const handleAutoSuggestOrder = () => {
    if (lowStockItems.length === 0) {
      toast({
        title: t("ordenes_toast_no_low_stock_title"),
        description: t("ordenes_toast_no_low_stock_desc"),
      })
      return
    }

    const items: PurchaseOrderFormItem[] = sortPurchaseOrderItemsBySupplier(
      lowStockItems.map((item, index) => {
        const ingredient = ingredients.find((ing) => ing.id === item.id)
        // Se compra stock físico: precio de compra por unidad (envase ÷ contenido físico), no
        // el precio con merma (docs/187).
        const packageContent = ingredient ? getPackageContent(ingredient) : 0
        const unitPrice =
          ingredient && packageContent > 0 && (ingredient.pricing?.purchasePrice || 0) > 0
            ? ingredient.pricing.purchasePrice / packageContent
            : ingredient?.pricing?.pricePerUnit || item.price || 0
        // Repone hasta el doble del mínimo configurado, para dejar margen antes de
        // volver a caer en alerta en vez de comprar justo lo mínimo otra vez.
        const quantity = suggestedRestockQuantity(item.currentStock, item.minStock)
        const { presentation, presentationQuantity } = computePresentationQuantity(
          (ingredient as Ingredient | undefined) || ({ presentation: item.presentation, unit: item.unit } as Ingredient),
          quantity,
        )

        return {
          id: `sugerido-${item.id}-${index}`,
          ingredientId: item.id,
          ingredientName: item.name,
          quantity: Math.round(quantity * 100) / 100,
          unit: item.unit,
          unitPrice: Math.round(unitPrice * 1e6) / 1e6,
          totalPrice: Math.round(quantity * unitPrice * 100) / 100,
          supplier: ingredient?.supplier || item.supplier || "",
          presentation,
          presentationQuantity,
        }
      }),
    )

    const subtotal = items.reduce((sum, item) => sum + item.totalPrice, 0)

    // El campo "Proveedor" del encabezado es obligatorio en el formulario; si todos los
    // ingredientes sugeridos comparten proveedor se usa ese, si no, un texto genérico
    // (mismo texto que ya usan las órdenes armadas a mano con varios proveedores).
    const distinctSuppliers = new Set(items.map((item) => item.supplier).filter(Boolean))
    const headerSupplier = distinctSuppliers.size === 1 ? Array.from(distinctSuppliers)[0]! : t("ordenes_multiple_suppliers")

    setEditingOrder(null)
    setIsSuggestedFromMenu(false)
    setSuggestedFormData({
      orderNumber: `${t("ordenes_suggested_order_name")} · ${orderDateLabel()}`,
      supplier: headerSupplier,
      orderDate: toIsoDate(new Date()),
      expectedDeliveryDate: "",
      status: "pending",
      items,
      subtotal,
      tax: 0,
      total: subtotal,
      notes: t("ordenes_notes_auto_suggested"),
    })
    setIsCreateDialogOpen(true)
    toast({
      title: t("ordenes_toast_suggestion_generated_title"),
      description: t("ordenes_toast_suggestion_generated_desc").replace("{count}", String(items.length)),
    })
  }

  const handleEditOrder = (order: PurchaseOrder) => {
    setEditingOrder(order)
    setIsCreateDialogOpen(true)
  }

  // BUG CORREGIDO: usaba confirm() nativo del navegador — sin estilo, no se adapta a
  // modo oscuro, y bloquea el hilo principal — en vez del AlertDialog que ya usa el
  // resto de la app para confirmaciones destructivas (ej. cerrar sesión en el sidebar).
  const [orderPendingDelete, setOrderPendingDelete] = useState<string | null>(null)
  // Panel de acciones de una orden (docs/219): tocar la fila lo abre.
  const [detailOrder, setDetailOrder] = useState<PurchaseOrder | null>(null)
  // Recibir revisando y devolver al proveedor (docs/322).
  const [receiveOrder, setReceiveOrder] = useState<PurchaseOrder | null>(null)
  const [returnOrder, setReturnOrder] = useState<PurchaseOrder | null>(null)
  const returnScopeKey=JSON.stringify([user?.id??null,businessId??null,returnOrder?.id??null])
  const returnScopeRef=useRef<{key:string;scope:ReceiptScope}|null>(null)
  const returnActiveRef=useRef(returnScopeKey);returnActiveRef.current=returnScopeKey
  useEffect(()=>{
    returnScopeRef.current=null;if(!user||!returnOrder?.receiptOperationId)return
    let cancelled=false;void beginReceiptScope(user.id,businessId??null).then(scope=>{if(!cancelled&&returnActiveRef.current===returnScopeKey)returnScopeRef.current={key:returnScopeKey,scope}}).catch(()=>{})
    return()=>{cancelled=true;returnScopeRef.current=null}
  },[returnScopeKey,user?.id,businessId,returnOrder?.receiptOperationId])
  const activeReceiptKey = JSON.stringify([user?.id??null,businessId??null,receiveOrder?.id??null])
  const receiptScopeRef = useRef<{key:string;scope:ReceiptScope;operationId:string}|null>(null)
  const receiptActiveRef = useRef({key:activeReceiptKey,active:false})
  const allOrderLinks = !!receiveOrder && receiveOrder.items.length>0 && receiveOrder.items.every(item=>!!item.ingredientId)
  const exactOrderLinks = allOrderLinks && !!receiveOrder && receiveOrder.items.every(item=>ingredients.some(i=>i.id===item.ingredientId&&i.unit===item.unit))
  receiptActiveRef.current={key:activeReceiptKey,active:!!user&&!!receiveOrder&&canAtomicReceipt&&exactOrderLinks}
  useEffect(()=>{
    receiptScopeRef.current=null
    if(!receiptActiveRef.current.active||!user)return
    let cancelled=false
    const operationId=crypto.randomUUID()
    void beginReceiptScope(user.id,businessId??null).then(scope=>{if(!cancelled&&receiptActiveRef.current.key===activeReceiptKey)receiptScopeRef.current={key:activeReceiptKey,scope,operationId}}).catch(()=>{})
    return ()=>{cancelled=true;receiptScopeRef.current=null}
  },[activeReceiptKey,canAtomicReceipt,exactOrderLinks,user?.id,businessId])

  const persistOrder = (updated: PurchaseOrder) => {
    if (!businessId) return
    const next = orders.map((o) => (o.id === updated.id ? updated : o))
    savePurchaseOrders(businessId, next)
    setOrders(next)
    setDetailOrder((d) => (d && d.id === updated.id ? updated : d))
  }

  // Parte del impuesto de la compra que entra al costo (docs/439).
  const taxToCost = taxToCostShare(taxProfile)
  const handleReceiveConfirm = async (receipt: PurchaseReceipt, operationId?:string) => {
    if (!businessId || !receiveOrder) return
    if(exactOrderLinks && canAtomicReceipt){
      const bound=receiptScopeRef.current
      if(!bound||bound.key!==activeReceiptKey||!receiptActiveRef.current.active)throw new Error("receipt_rejected")
      const byKey=new Map(receipt.lines.map(l=>[l.key,l]))
      const payload:ConfirmedReceiptLine[]=receiveOrder.items.map((item,index)=>{
        const key=lineKey(item,index),r=byKey.get(key)
        if(!r||!item.ingredientId)throw new Error("receipt_rejected")
        const snap=(r as typeof r & {presentationSnapshot?:{id:string;unit:string;content:number;packs:number}}).presentationSnapshot
        return {ingredientId:item.ingredientId,orderLineKey:key,unit:item.unit,quantity:r.quantity,unitCost:r.priceKnown===false?null:r.unitCost,...(snap?{presentationId:snap.id,packageUnit:snap.unit,packageContent:snap.content,packageQuantity:snap.packs}:{})}
      })
      const currency=getCurrentCurrencyCode()
      const result=await confirmPurchaseReceipt({scope:bound.scope,operationId:operationId??bound.operationId,order:receiveOrder,lines:payload,currency,applyStock:stockEntitled,taxToCost,reference:receipt.invoiceNumber})
      if(result.status!=="confirmed")throw new Error(result.status==="uncertain"?"receipt_uncertain":"receipt_rejected")
      if(receiptActiveRef.current.key!==activeReceiptKey)return
      const confirmed:PurchaseOrder={...receiveOrder,status:"received",receivedAt:result.receipt.confirmedAt,receipt:{...receipt,at:result.receipt.confirmedAt},receiptOperationId:result.receipt.id,receiptCurrency:currency,receiptUnknownPriceLines:payload.filter(l=>l.quantity>0&&l.unitCost===null).length,...(taxToCost===undefined?{}:{taxToCost})}
      const cached=getPurchaseOrders(businessId)
      setOrders(prev=>cached.some(o=>o.id===confirmed.id&&o.receiptOperationId===confirmed.receiptOperationId)?cached:prev.map(o=>o.id===confirmed.id?confirmed:o))
      setDetailOrder(d=>d?.id===confirmed.id?confirmed:d);setReceiveOrder(null)
      setInventoryItems(getInventory(businessId))
      if(user?.id){markGuidanceFact(user.id,businessId,"receipt-reviewed");if(payload.some(l=>l.presentationId))markGuidanceFact(user.id,businessId,"receipt-package-confirmed")}
      recordScannerMetric({context:"receipt",outcome:"confirmed",method:"manual",businessId,count:payload.length})
      toast({title:t("receive_toast_title"),description:confirmed.receiptUnknownPriceLines?receiptValuationCopy[language].description:undefined})
      return
    }
    // Legacy orders without exact ingredient IDs remain manually receivable, but the
    // scanner is not enabled for them; no new barcode flow ever uses name fallback.
    if(allOrderLinks || operationId || receipt.lines.some(l=>l.priceKnown===false))throw new Error("receipt_rejected")
    const updated: PurchaseOrder = { ...receiveOrder, status: "received", receivedAt: receiveOrder.receivedAt || receipt.at, receipt, ...(taxToCost === undefined ? {} : { taxToCost }) }
    persistOrder(updated)
    setReceiveOrder(null)
    if (user) logActivity({ user, businessId: businessId !== "main" ? businessId : null, module: "ordenes_compra", action: "received", entityLabel: updated.name })
    const lines = receiptLines(updated).filter((l) => l.receivedQuantity > 0)
    const { matchedCount, unmatchedNames } = await receivePurchaseOrderIntoInventory(
      lines.map((l) => ({ ingredientId: l.ingredientId, name: l.name, quantity: l.receivedQuantity, unitCost: landedUnitCost(updated, l.invoicedUnitCost) })),
      businessId,
    )
    const diff = receiptSummary(updated).differenceTotal
    toast({
      title: t("receive_toast_title"),
      description: diff === 0 ? t("receive_toast_same") : t("receive_toast_diff").replace("{amount}", formatCurrency(diff)),
    })
    if (unmatchedNames.length > 0) {
      toast({ title: t("ordenes_toast_stock_unmatched_title"), description: t("ordenes_toast_stock_unmatched_desc").replace("{names}", unmatchedNames.join(", ")) })
    }
    if (matchedCount > 0) setInventoryItems(getInventory(businessId))
  }

  const handleStandaloneConfirm=async(draft:{operationId:string;currency:string|null;lines:ConfirmedReceiptLine[];taxToCost?:number;reference?:string|null;sourceDocumentCount:number})=>{
    const scope=standaloneScopeRef.current
    if(!scope||!standaloneActive.current.active||standaloneActive.current.key!==standaloneKey)return {status:"error" as const}
    const result=await confirmPurchaseReceipt({scope,operationId:draft.operationId,lines:draft.lines,currency:draft.currency,applyStock:stockEntitled,taxToCost:draft.taxToCost??taxToCost,reference:draft.reference})
    if(result.status!=="confirmed")return {status:result.status}
    if(standaloneActive.current.key===standaloneKey){
      setInventoryItems(getInventory(businessId));setStandaloneReceiptOpen(false)
      toast({title:receiptValuationCopy[language].receiptSaved,description:draft.lines.some(l=>l.unitCost===null)?receiptValuationCopy[language].description:undefined})
      if(user?.id){markGuidanceFact(user.id,businessId,"receipt-reviewed");if(draft.lines.some(l=>l.presentationId))markGuidanceFact(user.id,businessId,"receipt-package-confirmed")}
      recordScannerMetric({context:"receipt",outcome:"confirmed",method:draft.sourceDocumentCount?"ocr":"manual",businessId,count:draft.lines.length})
    }
    return {status:"confirmed" as const}
  }

  const handleReturnConfirm = async (ret: PurchaseReturn,operationId?:string) => {
    if (!businessId || !returnOrder) return
    if(returnOrder.receiptOperationId){
      const bound=returnScopeRef.current
      if(!bound||bound.key!==returnScopeKey||!operationId)throw new Error("receipt_rejected")
      const result=await returnConfirmedPurchaseOrder({scope:bound.scope,operationId,order:returnOrder,ret})
      if(result.status!=="confirmed")throw new Error(result.status==="uncertain"?"receipt_uncertain":"receipt_rejected")
      if(returnActiveRef.current!==returnScopeKey)return
      const cached=getPurchaseOrders(businessId)
      const updated=cached.find(o=>o.id===returnOrder.id&&o.returns?.some(r=>r.id===operationId))??{...returnOrder,returns:[...(returnOrder.returns??[]),{...ret,id:operationId,at:result.receipt.confirmedAt}]}
      setOrders(prev=>prev.map(o=>o.id===updated.id?updated:o));setDetailOrder(d=>d?.id===updated.id?updated:d);setInventoryItems(getInventory(businessId));setReturnOrder(null)
      toast({title:t("return_toast_title"),description:ret.lines.some(l=>l.priceKnown===false)?receiptValuationCopy[language].description:t("return_toast_desc").replace("{amount}",formatCurrency(returnValue(updated,ret).total))})
      return
    }
    const updated: PurchaseOrder = { ...returnOrder, returns: [...(returnOrder.returns ?? []), ret] }
    persistOrder(updated)
    setReturnOrder(null)
    if (user) logActivity({ user, businessId: businessId !== "main" ? businessId : null, module: "ordenes_compra", action: "returned", entityLabel: updated.name })
    const byKey = new Map(receiptLines(updated).map((l) => [l.key, l]))
    const { matchedCount, unmatchedNames } = await returnToSupplierFromInventory(
      ret.lines.map((l) => ({ ingredientId: byKey.get(l.key)?.ingredientId, name: byKey.get(l.key)?.name || "", quantity: l.quantity, unitCost: landedUnitCost(updated, l.unitCost) })),
      businessId,
    )
    toast({ title: t("return_toast_title"), description: t("return_toast_desc").replace("{amount}", formatCurrency(returnValue(updated, ret).total)) })
    if (unmatchedNames.length > 0) {
      toast({ title: t("ordenes_toast_stock_unmatched_title"), description: t("ordenes_toast_stock_unmatched_desc").replace("{names}", unmatchedNames.join(", ")) })
    }
    if (matchedCount > 0) setInventoryItems(getInventory(businessId))
  }

  const handleDeleteOrder = (orderId: string) => {
    setOrderPendingDelete(orderId)
  }

  const confirmDeleteOrder = () => {
    if (!orderPendingDelete) return
    const orderId = orderPendingDelete
    const updatedOrders = orders.filter((order) => order.id !== orderId)
    if (businessId) {
      savePurchaseOrders(businessId, updatedOrders)
    }
    setOrders(updatedOrders)
    setOrderPendingDelete(null)
    toast({
      title: t("ordenes_toast_deleted_title"),
      description: t("ordenes_toast_deleted_desc"),
    })
  }

  const handleDuplicateOrder = async (orderId: string) => {
    if (!businessId) return
    try {
      const newOrder = await duplicatePurchaseOrder(businessId, orderId)
      if (newOrder) {
        setOrders(businessId ? getPurchaseOrders(businessId) : [])
        toast({
          title: t("ordenes_toast_duplicated_title"),
          description: t("ordenes_toast_duplicated_desc"),
        })
      }
    } catch (error) {
      console.error("Error duplicating order:", error)
      toast({
        title: t("ordenes_toast_duplicate_error_title"),
        description: t("ordenes_toast_duplicate_error_desc"),
        variant: "destructive",
      })
    }
  }

  const handleCloseDialog = () => {
    setIsCreateDialogOpen(false)
    setEditingOrder(null)
    setSuggestedFormData(null)
    setIsSuggestedFromMenu(false)

    const updatedOrders = businessId ? getPurchaseOrders(businessId) : []
    setOrders(updatedOrders)
  }

  // BUG CORREGIDO: este componente le pasaba a <PurchaseOrderForm> props que ese
  // formulario nunca declara (businessId, onClose) en vez de los que sí usa
  // (onSubmit, onCancel) — el botón "Crear Orden"/"Actualizar Orden" llamaba a
  // onSubmit(formData) con onSubmit === undefined, crasheando siempre al enviar.
  // Tampoco se le pasaba availableIngredients, así que el selector de ingredientes
  // del formulario estaba siempre vacío. Se conecta correctamente aquí, mapeando
  // entre la forma que persiste lib/storage/purchase-orders.ts (types/purchase-order.ts)
  // y la forma que usa el formulario internamente (PurchaseOrderFormData).
  // Una orden por proveedor, en lote (docs/264): se guardan todas juntas y cada una suma su
  // inventario si se crea como recibida.
  const handleSplitSubmit = async (data: PurchaseOrderFormData) => {
    if (!businessId) return
    const parts = splitOrderBySupplier(data, t("ordenes_no_supplier"))
    const now = Date.now()
    const created: PurchaseOrder[] = parts.map((part, index) => ({
      id: `OC-${now}-${index + 1}`,
      name: part.orderNumber,
      number: now + index,
      date: part.orderDate,
      recipes: [],
      items: part.items.map((item) => ({
        id: item.id,
        ...(item.ingredientId ? { ingredientId: item.ingredientId } : {}),
        name: item.ingredientName,
        totalQuantity: item.quantity,
        unit: item.unit,
        costPerUnit: item.unitPrice,
        purchaseCost: item.totalPrice,
        quantityToBuy: item.quantity,
        supplier: item.supplier || part.supplier || "",
        presentation: item.presentation,
        presentationQuantity: item.presentationQuantity,
      })),
      total: part.total,
      subtotal: part.subtotal,
      tax: part.tax,
      expectedDeliveryDate: part.expectedDeliveryDate || undefined,
      notes: part.notes || undefined,
      status: part.status,
      supplier: part.supplier,
      createdAt: new Date().toISOString(),
      ...(part.status === "received" ? { receivedAt: new Date().toISOString(), ...(taxToCost === undefined ? {} : { taxToCost }) } : {}),
    }))
    const updatedOrders = [...orders, ...created]
    savePurchaseOrders(businessId, updatedOrders)
    setOrders(updatedOrders)
    setIsCreateDialogOpen(false)
    setEditingOrder(null)
    setSuggestedFormData(null)
    setIsSuggestedFromMenu(false)
    for (const order of created) {
      ActivityTracker.addActivity(t("ordenes_activity_created").replace("{name}", order.name), "purchase-order", businessId, { orderId: order.id, total: order.total })
      if (user) {
        logActivity({ user, businessId: businessId !== "main" ? businessId : null, module: "ordenes_compra", action: "created", entityLabel: order.name })
      }
    }
    toast({ title: t("ordenes_toast_split_created").replace("{count}", String(created.length)) })
    if (data.status === "received") {
      let matched = 0
      const unmatched: string[] = []
      for (const order of created) {
        const r = await receivePurchaseOrderIntoInventory(
          order.items.map((item) => ({ ingredientId: item.ingredientId, name: item.name, quantity: item.totalQuantity, unitCost: landedUnitCost(order, item.costPerUnit) })),
          businessId,
        )
        matched += r.matchedCount
        unmatched.push(...r.unmatchedNames)
      }
      if (unmatched.length > 0) {
        toast({ title: t("ordenes_toast_stock_unmatched_title"), description: t("ordenes_toast_stock_unmatched_desc").replace("{names}", unmatched.join(", ")) })
      }
      if (matched > 0) {
        setInventoryItems(getInventory(businessId))
        toast({ title: t("ordenes_toast_stock_updated_title"), description: t("ordenes_toast_stock_updated_desc").replace("{count}", String(matched)) })
      }
    }
  }

  const handleFormSubmit = async (data: PurchaseOrderFormData) => {
    if (!businessId) return

    // NUEVO (ver docs/119): si esta orden pasa a "recibida" (y no lo estaba ya antes —
    // re-guardar una orden ya recibida no debe sumar stock de nuevo), cada línea suma su
    // cantidad al inventario real. Se detecta ANTES de sobreescribir editingOrder abajo.
    const wasAlreadyReceived = editingOrder?.status === "received"
    const isNowReceived = data.status === "received"

    const order: PurchaseOrder = {
      id: editingOrder?.id || `OC-${Date.now()}`,
      name: data.orderNumber,
      number: editingOrder?.number ?? Date.now(),
      date: data.orderDate,
      recipes: editingOrder?.recipes || [],
      items: data.items.map((item) => ({
        id: item.id,
        ...(item.ingredientId ? { ingredientId: item.ingredientId } : {}),
        name: item.ingredientName,
        totalQuantity: item.quantity,
        unit: item.unit,
        costPerUnit: item.unitPrice,
        purchaseCost: item.totalPrice,
        quantityToBuy: item.quantity,
        supplier: item.supplier || data.supplier || "",
        presentation: item.presentation,
        presentationQuantity: item.presentationQuantity,
      })),
      total: data.total,
      subtotal: data.subtotal,
      tax: data.tax,
      expectedDeliveryDate: data.expectedDeliveryDate || undefined,
      notes: data.notes || undefined,
      status: data.status,
      supplier: data.supplier,
      createdAt: editingOrder?.createdAt || new Date().toISOString(),
      // Fecha de recepción (docs/305): la del momento en que pasa a «Recibida»; si deja de
      // estar recibida, se quita (ya no cuenta como compra en Finanzas).
      // Una orden recibida antes de este campo lo sigue sin tener (cuenta por su fecha).
      ...(isNowReceived && !wasAlreadyReceived ? { receivedAt: new Date().toISOString(), ...(taxToCost === undefined ? {} : { taxToCost }) } : {}),
      ...(isNowReceived && wasAlreadyReceived && editingOrder?.taxToCost !== undefined ? { taxToCost: editingOrder.taxToCost } : {}),
      ...(isNowReceived && wasAlreadyReceived && editingOrder?.receivedAt ? { receivedAt: editingOrder.receivedAt } : {}),
      // docs/322: editar no borra lo revisado al recibir ni las devoluciones.
      ...(isNowReceived && editingOrder?.receipt ? { receipt: editingOrder.receipt } : {}),
      ...(editingOrder?.returns?.length ? { returns: editingOrder.returns } : {}),
    }

    const updatedOrders = editingOrder
      ? orders.map((o) => (o.id === order.id ? order : o))
      : [...orders, order]

    savePurchaseOrders(businessId, updatedOrders)
    setOrders(updatedOrders)
    setIsCreateDialogOpen(false)
    setEditingOrder(null)
    setSuggestedFormData(null)
    setIsSuggestedFromMenu(false)
    ActivityTracker.addActivity(
      (editingOrder ? t("ordenes_activity_updated") : t("ordenes_activity_created")).replace("{name}", order.name),
      "purchase-order",
      businessId,
      { orderId: order.id, total: order.total },
    )
    if (user && businessId) {
      logActivity({
        user,
        businessId: businessId !== "main" ? businessId : null,
        module: "ordenes_compra",
        action: editingOrder ? "updated" : "created",
        entityLabel: order.name,
      })
    }
    toast({
      title: editingOrder ? t("ordenes_toast_updated_title") : t("ordenes_toast_created_title"),
      description: t("ordenes_toast_saved_desc").replace("{name}", order.name),
    })

    if (isNowReceived && !wasAlreadyReceived) {
      const { matchedCount, unmatchedNames } = await receivePurchaseOrderIntoInventory(
        order.items.map((item) => ({ ingredientId: item.ingredientId, name: item.name, quantity: item.totalQuantity, unitCost: landedUnitCost(order, item.costPerUnit) })),
        businessId,
      )
      if (unmatchedNames.length > 0) {
        // Antes solo quedaba en la consola (docs/190): la persona creía que todo se había sumado.
        toast({
          title: t("ordenes_toast_stock_unmatched_title"),
          description: t("ordenes_toast_stock_unmatched_desc").replace("{names}", unmatchedNames.join(", ")),
        })
      }
      if (matchedCount > 0) {
        setInventoryItems(getInventory(businessId))
        toast({
          title: t("ordenes_toast_stock_updated_title"),
          description: t("ordenes_toast_stock_updated_desc").replace("{count}", String(matchedCount)),
        })
      }
    }
  }

  // Traduce la orden guardada (forma de types/purchase-order.ts) a la forma que espera
  // el formulario para poder editarla — son campos distintos por diseño (ver arriba).
  const editingOrderFormData: PurchaseOrderFormData | null = editingOrder
    ? {
        id: editingOrder.id,
        orderNumber: editingOrder.name,
        supplier: editingOrder.supplier || "",
        orderDate: editingOrder.date,
        expectedDeliveryDate: editingOrder.expectedDeliveryDate || "",
        status: editingOrder.status || "pending",
        items: editingOrder.items.map((item, index) => ({
          id: item.id || `item-${index}`,
          ingredientId: item.ingredientId || "",
          ingredientName: item.name,
          quantity: item.totalQuantity,
          unit: item.unit,
          unitPrice: item.costPerUnit,
          totalPrice: item.purchaseCost,
          supplier: item.supplier,
          presentation: item.presentation,
          presentationQuantity: item.presentationQuantity,
        })),
        // Órdenes guardadas antes de docs/190 no tienen subtotal/impuesto: el total era el subtotal.
        subtotal: editingOrder.subtotal ?? editingOrder.total,
        tax: editingOrder.tax ?? 0,
        total: editingOrder.total,
        notes: editingOrder.notes || "",
      }
    : null

  if (canAccessManualOrders === null) {
    return null
  }

  if (!canAccessManualOrders) {
    return getAccessBlockReason("purchase_orders_manual") === "admin" ? (
      <AdminRestrictedPage sectionName={t("ordenes_title")} />
    ) : (
      <FeatureLockedPage feature="purchase_orders_manual" title={t("ordenes_locked_title")} description={t("ordenes_locked_desc")} />
    )
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="container mx-auto min-w-0 flex-1 space-y-6 px-4 py-6 md:px-6 lg:px-8">
        <OrdenesCompraTour />
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between" data-tour="ordenes-header">
          <div className="flex min-w-0 items-center gap-2 md:gap-4">
            <Link href={businessId && businessId !== "main" ? `/business/${businessId}` : "/dashboard"}>
              <Button
                variant="ghost"
                size="sm"
                className="gap-2 hover:bg-accent hover:text-accent-foreground transition-all duration-200"
              >
                <ArrowLeft className="h-4 w-4" />
                {t("common_back")}
              </Button>
            </Link>
            <h1 className="min-w-0 text-2xl font-bold tracking-tight text-foreground [overflow-wrap:anywhere] md:text-3xl">{t("ordenes_title")}</h1>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 xl:justify-end">
            <Button data-tour="ordenes-new" onClick={handleCreateOrder} className="min-h-11 w-full whitespace-normal sm:w-auto">{t("ordenes_new_button")}</Button>
            <div className="flex min-w-0 flex-wrap items-center gap-1">
            <Button
              data-tour="ordenes-auto-suggest"
              variant="outline"
              onClick={canAccessAutoOrders ? handleAutoSuggestOrder : handleAutoSuggestLocked}
              className="h-auto min-h-11 gap-2 whitespace-normal py-2 text-left"
            >
              <PackageSearch className="h-4 w-4" />
              {t("ordenes_auto_suggest_button")}
              {canAccessAutoOrders && lowStockItems.length > 0 && (
                <Badge variant="destructive" className="ml-1">
                  {lowStockItems.length}
                </Badge>
              )}
            </Button>
            {canAccessAutoOrders && (
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 text-muted-foreground"
                onClick={() => setIsAutoSuggestInfoOpen(true)}
                title={t("ordenes_auto_suggest_info_tooltip")}
              >
                <CircleHelp className="h-4 w-4" />
              </Button>
            )}
            </div>
            {/* La pantalla de PDFs de proveedores existía pero no tenía ningún enlace (docs/134). */}
            <Link href={`/procesar-ordenes${businessId && businessId !== "main" ? `?business=${businessId}` : ""}`}>
              <Button variant="outline" className="h-auto min-h-11 gap-2 whitespace-normal py-2 text-left">
                <FileUp className="h-4 w-4" />
                {t("ordenes_import_pdf_button")}
              </Button>
            </Link>
            {canAtomicReceipt&&<Button variant="outline" className="h-auto min-h-11 max-w-full gap-2 whitespace-normal py-2 text-left" data-testid="receipt-review-open" onClick={()=>setStandaloneReceiptOpen(true)}><PackageCheck className="h-4 w-4"/>{receiptValuationCopy[language].newReceipt}</Button>}
          </div>
        </div>

        <section data-tour="ordenes-search" aria-labelledby="ordenes-search-title" className="space-y-2 border-y border-border py-3">
          <h2 id="ordenes-search-title" className="text-sm font-semibold text-foreground">{t("ordenes_search_title")}</h2>
            <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)]">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="search">{t("ordenes_search_name_label")}</Label>
                <Input
                  id="search"
                  placeholder={t("ordenes_search_placeholder")}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="status-filter">{t("ordenes_status_label")}</Label>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger id="status-filter">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("ordenes_status_all")}</SelectItem>
                    {Object.entries(orderStatusLabels).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4" data-tour="ordenes-insights">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                {t("ordenes_insight_most_used_title")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {mostUsedIngredients.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("ordenes_insight_no_data")}</p>
              ) : (
                mostUsedIngredients.map(([name, count]) => (
                  <div key={name} className="flex items-center justify-between text-xs">
                    <span className="truncate pr-2">{name}</span>
                    <span className="font-semibold text-foreground shrink-0">{count}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                {t("ordenes_insight_most_spent_title")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {mostSpentInventoryIngredients.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("ordenes_insight_no_data")}</p>
              ) : (
                mostSpentInventoryIngredients.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-xs">
                    <span className="truncate pr-2">{item.name}</span>
                    <span className="font-semibold text-foreground shrink-0">{formatCurrency(item.totalValue)}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                {t("ordenes_insight_most_expensive_title")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {mostExpensiveIngredients.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("ordenes_insight_no_data")}</p>
              ) : (
                mostExpensiveIngredients.map((ing) => (
                  <div key={ing.id} className="flex items-center justify-between text-xs">
                    <span className="truncate pr-2">{ing.name}</span>
                    <span className="font-semibold text-foreground shrink-0">
                      {formatCurrency(ing.pricing?.purchasePrice || 0)} / {ing.pricing?.netContent ?? ""}{" "}
                      {unitAbbreviations[ing.unit] || ing.unit}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{t("ordenes_list_title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="border rounded-md">
              <div className="max-h-[600px] overflow-y-auto">
                <Table>
                  <TableHeader className="sticky top-0 bg-background z-10">
                    <TableRow>
                      <TableHead>{t("ordenes_table_name")}</TableHead>
                      <TableHead>{t("ordenes_table_date")}</TableHead>
                      <TableHead>{t("ordenes_status_label")}</TableHead>
                      <TableHead>{t("ordenes_table_items")}</TableHead>
                      <TableHead>{t("ordenes_table_total")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedOrders.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-8">
                          {t("ordenes_table_empty")}
                        </TableCell>
                      </TableRow>
                    ) : (
                      sortedOrders.map((order) => (
                        <TableRow
                          key={order.id}
                          data-order-row={order.id}
                          data-order-status={order.status || "pending"}
                          {...openOnActivate(() => setDetailOrder(order))}
                          className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <TableCell className="font-medium">{order.name}</TableCell>
                          <TableCell>{formatDate(order.date)}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{orderStatusLabels[order.status || "pending"]}</Badge>
                          </TableCell>
                          <TableCell>{order.items.length}</TableCell>
                          <TableCell>{formatCurrency(order.total)}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Panel de acciones de la orden (docs/219), mismo diseño que el de una receta */}
        {businessId&&<ConfirmedReceiptsHistory businessId={businessId} ingredients={ingredients} providers={receiptSuppliers}/>}
        {detailOrder && (
          <DetailPanel
            open={!!detailOrder}
            onOpenChange={(open) => !open && setDetailOrder(null)}
            title={`#${detailOrder.number} — ${detailOrder.name}`}
            badges={[{ label: orderStatusLabels[detailOrder.status || "pending"], tone: "accent" }]}
            stats={[
              { label: t("ordenes_table_date"), value: formatDate(detailOrder.date) },
              { label: t("ordenes_table_total"), value: formatCurrency(detailOrder.total) },
              { label: t("ordenes_table_items"), value: detailOrder.items.length },
              ...(detailOrder.expectedDeliveryDate ? [{ label: t("panel_order_delivery"), value: formatDate(detailOrder.expectedDeliveryDate) }] : []),
              ...(detailOrder.supplier ? [{ label: t("panel_supplier"), value: detailOrder.supplier }] : []),
            ]}
            actions={[
              ...((detailOrder.status || "pending") !== "received" && detailOrder.status !== "cancelled"
                ? [{ key: "receive", label: t("receive_action"), icon: PackageCheck, primary: true, onClick: () => setReceiveOrder(detailOrder) }]
                : []),
              { key: "edit", label: t("ordenes_edit_button"), icon: Edit, primary: detailOrder.status === "received" || detailOrder.status === "cancelled", onClick: () => handleEditOrder(detailOrder) },
              ...(detailOrder.status === "received"
                ? [{ key: "return", label: t("return_action"), icon: Undo2, onClick: () => setReturnOrder(detailOrder) }]
                : []),
              ...(canExportOrderPdf !== false
                ? [{ key: "pdf", label: t("ordenes_pdf_button"), icon: Download, onClick: () => handleDownloadOrderPDF(detailOrder) }]
                : []),
              { key: "duplicate", label: t("ordenes_duplicate_button"), icon: Copy, onClick: () => handleDuplicateOrder(detailOrder.id) },
            ]}
            actionsExtra={
              /* Enviar por WhatsApp o correo, o compartir el PDF (docs/202). */
              <ShareDocumentMenu
                tourId="ordenes-row-send"
                variant="outline"
                size="default"
                className="w-full justify-start"
                pdfAllowed={canExportOrderPdf !== false}
                track={{ kind: "purchase_order", businessId }}
                filename={generatePurchaseOrderPDFFilename(detailOrder)}
                subject={`${t("po_share_title")} #${detailOrder.number} — ${detailOrder.name}`}
                buildPdf={() => {
                  const business = getBusinessById(businessId || "main")
                  return generatePurchaseOrderPDF(detailOrder, { businessName: business?.name, businessLogo: business?.logo, businessId: businessId || "main" })
                }}
                shareText={() =>
                  purchaseOrderShareText({
                    order: detailOrder,
                    language,
                    ingredients: getIngredients(businessId || "main"),
                    money: formatCurrency,
                    dateLabel: (iso) => formatDate(iso),
                    labels: {
                      title: t("po_share_title"),
                      delivery: t("po_share_delivery"),
                      supplier: t("po_share_supplier"),
                      total: t("po_share_total"),
                      notes: t("po_share_notes"),
                      sentWith: t("share_sent_with"),
                    },
                  })
                }
              />
            }
            danger={{ key: "delete", label: t("ordenes_delete_button"), icon: Trash2, onClick: () => handleDeleteOrder(detailOrder.id) }}
          >
            <PurchaseReceiptSummary order={detailOrder} />
          </DetailPanel>
        )}
        <PurchaseReceiveDialog order={receiveOrder} open={!!receiveOrder} onOpenChange={(o) => !o && setReceiveOrder(null)} onConfirm={handleReceiveConfirm} taxToCost={taxToCost} scannerContext={receiptActiveRef.current.active&&user?{userId:user.id,businessId:businessId??null,active:()=>receiptActiveRef.current.key===activeReceiptKey&&receiptActiveRef.current.active}:undefined} />
        {canAtomicReceipt&&<ReceiptOcrReviewDialog
          open={standaloneReceiptOpen} onOpenChange={setStandaloneReceiptOpen} ingredients={ingredients} suppliers={receiptSuppliers}
          businessCurrency={getCurrentCurrencyCode()} allowCosts={true} allowOcr={["sous-chef","chef-ejecutivo"].includes(effectiveTier??"")} taxToCost={taxToCost}
          onConfirm={handleStandaloneConfirm}
          renderScanner={(stage:(lines:StagedReceiptScan[])=>boolean,context?:{supplierId?:string|null;market?:string|null})=><ContextualScannerButton adapter={createReceiptScannerAdapter({businessId:businessId??null,scopeKey:JSON.stringify([standaloneKey,context?.supplierId??null,context?.market??null]),label:t("nav_ordenes_compra"),ingredients,unitLabel:u=>getUnitLabel(u,language),active:()=>standaloneActive.current.active&&standaloneActive.current.key===standaloneKey,stage,...(context?.supplierId&&context.market?{privateContext:{providerId:context.supplierId,market:context.market}}:{})})}/>}
        />}
        <PurchaseReturnDialog order={returnOrder} open={!!returnOrder} onOpenChange={(o) => !o && setReturnOrder(null)} onConfirm={handleReturnConfirm} />
        <AdviceSignal id="compras-05" when={guidanceOrdersLoaded&&canAtomicReceipt&&!detailOrder&&!receiveOrder&&orders.some(o=>o.status!=="received"&&o.status!=="cancelled"&&o.items.length>0&&o.items.every(i=>i.ingredientId&&i.quantityToBuy>0&&ingredients.some(ing=>ing.id===i.ingredientId&&!isExampleIngredientName(ing.name))))&&!hasGuidanceFact(user?.id,businessId,"receipt-reviewed")} selector='[data-order-row]:not([data-order-status="received"]):not([data-order-status="cancelled"])'/>
        <AdviceSignal id="compras-08" when={guidanceOrdersLoaded&&canAtomicReceipt&&receiptSuppliers.length>0&&hasGuidanceFact(user?.id,businessId,"barcode-count-eligible")&&!hasGuidanceFact(user?.id,businessId,"receipt-package-confirmed")&&!standaloneReceiptOpen&&!receiveOrder} selector='[data-testid="receipt-review-open"]'/>
        <AdviceSignal id="compras-02" when={guidanceOrdersLoaded&&canAccessManualOrders===true&&!orders.length&&ingredients.filter(i=>!i.recipeId&&!isExampleIngredientName(i.name)).length>=3} selector='[data-tour="ordenes-new"]'/>
        <ActionHint
          id="orders-receive"
          when={guidanceOrdersLoaded&&!detailOrder && orders.some((o) => (o.status || "pending") !== "received" && o.status !== "cancelled")}
          title={t("hint_orders_receive_title")}
          description={t("hint_orders_receive_desc")}
          tip={t("hint_orders_receive_tip")}
          selector='[data-order-row]:not([data-order-status="received"]):not([data-order-status="cancelled"])'
          delay={1500}
        />
        <ActionHint
          id="orders-panel"
          when={!!detailOrder}
          title={t("hint_orders_panel_title")}
          description={t("hint_orders_panel_desc")}
          selector='[data-tour="detail-panel-actions"]'
        />

        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingOrder ? t("ordenes_dialog_title_edit") : t("ordenes_dialog_title_new")}</DialogTitle>
              <DialogDescription>
                {editingOrder ? t("ordenes_dialog_desc_edit") : t("ordenes_dialog_desc_new")}
              </DialogDescription>
            </DialogHeader>

            {/* BUG CORREGIDO: montado condicionalmente a propósito — Dialog de Radix solo
                oculta su contenido con CSS al cerrarse, así que <PurchaseOrderForm> seguía
                montado (y su estado interno de items intacto) entre una sesión y la
                siguiente. Sin esto, cancelar una orden nueva o editar una y luego tocar
                "Nueva Orden" reabría el formulario con los items de la sesión anterior
                todavía adentro, listos para guardarse sin que el usuario lo notara — ver
                initialData={null} de abajo, que nunca cambia de referencia entre sesiones
                de "crear" seguidas, así que el useEffect que sincroniza initialData nunca
                alcanzaba a limpiar el formulario por sí solo. Desmontar/remontar fuerza el
                useState inicial (createEmptyPurchaseOrderFormData) en cada apertura real. */}
            {isCreateDialogOpen && (
              <PurchaseOrderForm
                initialData={editingOrderFormData || suggestedFormData}
                availableIngredients={ingredients}
                onSubmit={handleFormSubmit}
                onSubmitSplit={editingOrder ? undefined : handleSplitSubmit}
                onCancel={handleCloseDialog}
                onPresentationChange={handlePresentationPersist}
                hideSupplierField={!editingOrder && isSuggestedFromMenu}
                draftBusinessId={businessId}
              />
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={isAutoSuggestInfoOpen} onOpenChange={setIsAutoSuggestInfoOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Info className="h-5 w-5 text-primary" />
                {t("ordenes_auto_suggest_info_tooltip")}
              </DialogTitle>
              <DialogDescription>{t("ordenes_suggest_info_desc")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <div className="p-3 bg-muted/50 rounded border font-mono text-xs">{t("ordenes_suggest_info_formula")}</div>
              <p className="text-muted-foreground">{t("ordenes_suggest_info_note")}</p>
              {lowStockItems.length > 0 &&
                (() => {
                  const example = lowStockItems[0]
                  const targetStock = example.minStock * 2
                  const suggested = Math.max(targetStock - (example.currentStock || 0), example.minStock)
                  return (
                    <div className="p-3 bg-warning-soft rounded-lg border border-warning/30 text-warning">
                      <p className="font-medium mb-1">{t("ordenes_suggest_info_example_prefix").replace("{name}", example.name)}</p>
                      <p className="font-mono text-xs">
                        máx(2 × {example.minStock} − {example.currentStock || 0}, {example.minStock}) = {Math.round(suggested * 100) / 100}{" "}
                        {getUnitLabel(example.unit, language)}
                      </p>
                    </div>
                  )
                })()}
            </div>
          </DialogContent>
        </Dialog>

        <AlertDialog open={!!orderPendingDelete} onOpenChange={(open) => !open && setOrderPendingDelete(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("ordenes_delete_confirm_title")}</AlertDialogTitle>
              <AlertDialogDescription>{t("ordenes_delete_confirm_desc")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common_cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={confirmDeleteOrder} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                {t("ordenes_delete_button")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  )
}
