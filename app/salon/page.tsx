"use client"
import {markGuidanceFact} from "@/lib/contextual-guidance/client"

/**
 * Salón — POS propio de GastroMetrics (pedido del dueño, docs/268): «el sistema POS lo
 * podríamos hacer para crear un mapa del salón, colocar números de sillas, que se pueda ver
 * la receta o plato vía foto seleccionable y poder agregar o seleccionar extras».
 *
 * Tres pestañas: Salón (plano y pedidos), Cocina (lo que hay que preparar) y Ajustes (plano,
 * extras y carta). Los datos son compartidos entre aparatos (lib/storage/pos.ts) y la
 * pantalla relee cada pocos segundos. Al cobrar, la cuenta se suma al registro manual de
 * ventas del día (lib/pos.ts → mergeSaleIntoDay). Desde Sous Chef. No emite facturas
 * fiscales.
 *
 * Para el mesero con el celular (pedido del dueño, docs/302): las mesas en tarjetas grandes
 * (el plano queda como opción), aviso cuando un plato de sus mesas está listo, el mesero se
 * anota solo con el nombre de la cuenta, pre-cuenta y recibo en PDF, vuelto en efectivo y
 * factura desde el cobro. El invitado que solo tiene el POS entra directo aquí y no ve
 * Ajustes (parte «pos.settings», docs/303).
 *
 * Desde docs/443, pedir es una sola pantalla (components/pos/order-screen.tsx): la carta y la
 * cuenta juntas. Los guardados de un pedido salen en orden (lib/pos-saver.ts) y un pedido sin
 * mesa puede cobrarse antes de prepararse: sigue en Cocina como «Pagado».
 *
 * Desde docs/303: cada parte del POS se da por persona en Equipo (`usePart`, lib/team-parts.ts:
 * pedidos, cocina, cobrar, descuentos, anular, recibos, plano del día y Ajustes), y el plano
 * tiene una base y cambios del día (lib/pos-floor-base.ts).
 */

import dynamic from "next/dynamic"
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Building2, ChefHat, ClipboardList, Lock, LayoutGrid, Map as MapIcon, Plus, RefreshCw, Rows3, Settings2, ShoppingBag, WifiOff } from "lucide-react"
import { GmPos } from "@/components/icons/gm-icons" // ícono propio del módulo (docs/307)
import { InfoHint } from "@/components/info-hint"
import { TableGrid } from "@/components/pos/table-grid"
import { ReceiptDialog } from "@/components/pos/receipt-dialog"
import { realPosOnlyMember } from "@/components/pos/pos-only-redirect"
import { taxSpecFor } from "@/lib/tax"
import { useTaxProfile } from "@/lib/storage/tax-profile"
import { buildPosReceipt, newlyReady, readyItemIds, type PosReceipt } from "@/lib/pos-waiter"
import { usePart } from "@/lib/plan-access"
import { dailyReset, differsFromBase, restoreBase } from "@/lib/pos-floor-base"
import { downloadPosReceiptPDF } from "@/lib/pdf/pos-receipt-pdf-generator"
import { useActiveMembership, usePdfAccess } from "@/lib/plan-access"
import { StaffScheduleBoard } from "@/components/staff-schedule-board"
import { useCanSeeCosts } from "@/components/cost-gate"
import { GmBookings, GmShifts } from "@/components/icons/gm-icons"
import { effectiveMemberFeatures } from "@/lib/team-access"
import { useAuth } from "@/contexts/auth-context"
import { PosBusinessPicker, rememberPosBusiness } from "@/components/pos/pos-business-picker"
import { useAllBusinesses } from "@/lib/storage/businesses"
import { v4 as uuidv4 } from "uuid"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Sidebar } from "@/components/sidebar"
import { AuthGuard } from "@/components/auth-guard"
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { ServiceCardDialog } from "@/components/service-card-dialog"
const LiveServicePanel = dynamic(() => import("@/components/pos/live-service-panel").then(m=>m.LiveServicePanel), {ssr:false})
import { SalonTour } from "@/components/page-tours"
import { FloorMap } from "@/components/pos/floor-map"
import { OrderScreen } from "@/components/pos/order-screen"
import type { ScannerAdapter, ScannerCommitResult } from "@/components/barcode/contextual-scanner"
import { lookupSaleBarcode, validateSaleScanLines } from "@/lib/barcode-sale-adapter"
import { buildScannedPosOrder, posScanRefs } from "@/lib/barcode-pos-order"
import { recordScannerMetric } from "@/lib/scanner-metrics"
import { OrderTiles } from "@/components/pos/order-tiles"
import { buildCartas, type PosSellable } from "@/lib/pos-carta"
import { posDayId } from "@/lib/pos-rows"
import { createOrderSaver, OrderSaveError, type OrderSaver, type SaveResult } from "@/lib/pos-saver"
import { nextOrderNumber, ordersAsTiles, paidPrepOrder, stalePaidOrders, updateOrderItem } from "@/lib/pos-sale"
import { getClassificationLabel } from "@/lib/classification-labels"
import { CheckoutDialog, type CheckoutPayment } from "@/components/pos/checkout-dialog"
import { KitchenBoard } from "@/components/pos/kitchen-board"
import { isSoldOut, toggleFavorite, toggleSoldOut } from "@/lib/pos-quick-picks"
import { PosSettings } from "@/components/pos/pos-settings"
import { useToast } from "@/hooks/use-toast"
import { useLanguage } from "@/contexts/language-context"
import { useFeatureAccess, getAccessBlockReason, getMinimumPlanForFeature } from "@/lib/plan-access"
import { useSellableRecipes } from "@/lib/storage/products"
import { useMenus } from "@/lib/menus"
import { ensureSalesImportsLoaded } from "@/lib/storage/sales-imports"
import {
  fetchPosData,
  fetchPosOrder,
  fetchPosSyncReceipt,
  saveFloorPlan,
  savePosConfig,
  savePosOrderVersioned,
  deletePosOrder,
  isConnectionError,
  PosConflictError,
  PosScopeError,
  type PosData,
} from "@/lib/storage/pos"
import { acknowledgeQueueAttempt, blockQueueOrder, clearQueueAttempt, decideQueueReplay, dequeueOrder, enqueueOrder, enqueueScannerOrder, mergeQueuedEdit, matchesQueueEpoch, overlayQueued, posQueueKey, prepareQueueAttempt, protectVolatilePosQueue, readQueue, volatilePosQueue, withQueueReplayLock, PosQueueStorageError, type PosQueue, type QueuedAttempt, type QueuedOrder } from "@/lib/pos-queue"
import { savePosSaleToDay } from "@/lib/storage/sales-imports"
import { toIsoDate, formatDate } from "@/lib/date-format"
import { formatCurrency, getCurrentCurrencyCode } from "@/lib/currency"
import { notifyAdminActivity } from "@/lib/services/activity-log"
import {
  addOrderItem,
  buildPosSale,
  type PosTaxOf,
  defaultFloorPlan,
  emptyConfig,
  mergeSaleIntoDay,
  kitchenQueue,
  orderWithCurrentCosts,
  orderWithoutCosts,
  posTicketId,
  voidItem,
  sendToKitchen,
  serviceSummary,
  setItemQuantity,
  setItemStatus,
} from "@/lib/pos"
import { attendsTables, channelLabel, channelOptions, channelPrice, channelTaxSpec, isTableChannel, ruleFor, sellingPrice, type ChannelRule } from "@/lib/sales-channels"
import { useBookings } from "@/components/bookings/use-bookings"
import { kitchenBookings } from "@/lib/booking-production"
import { useChannelProfile } from "@/lib/storage/sales-channels"
import type { Booking } from "@/types/booking"
import type { FloorPlan, PosConfig, PosOrder, PosOrderExtra, PosVoidReason } from "@/types/pos"

/** Encargos (docs/445): se descarga al abrir su pestaña. */
const KitchenBookings = dynamic(() => import("@/components/bookings/kitchen-bookings").then((m) => m.KitchenBookings), { ssr: false })
const BookingsBoard = dynamic(() => import("@/components/bookings/bookings-board"), { ssr: false })

class UncertainWrite extends Error {
  constructor(readonly attempt:QueuedAttempt){super("pos-uncertain-write")}
}

const POLL_MS = 5000

const WAITER_KEY = "gm_pos_waiter"
/** Mesas en tarjetas o en plano (docs/302); se recuerda en el aparato. */
const VIEW_KEY = "gm_pos_view"

// Resumen del servicio (docs/273): mismos colores que el plano.
// Identidad «Oficio de cocina» (docs/371): la caja es neutra; el color del estado lo lleva solo la muestra.
const SUMMARY_STYLE = { free: "border-border bg-card", busy: "border-border bg-card", ready: "border-border bg-card", bill: "border-border bg-card" } as const
const SUMMARY_DOT = { free: "bg-card border-border", busy: "bg-primary/15 border-primary", ready: "bg-success/20 border-success", bill: "bg-warning/20 border-warning" } as const

function TabBadge({ n, label, tone }: { n: number; label: string; tone: "success" | "info" }) {
  return (
    <span
      aria-label={label}
      title={label}
      className={`ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${tone === "success" ? "bg-success-soft text-success" : "bg-info-soft text-info"}`}
    >
      {n}
    </span>
  )
}

export default function SalonPage() {
  return (
    <Suspense fallback={null}>
      <SalonRouter />
    </Suspense>
  )
}

/**
 * El POS trabaja siempre dentro de un negocio a la vez (docs/276). Sin negocio en la dirección,
 * se elige uno (PosBusinessPicker); el espacio principal es el primero de la cuenta.
 */
function SalonRouter() {
  const searchParams = useSearchParams()
  const { user, authChecked } = useAuth()
  const business = searchParams.get("business")
  const hasPos = useFeatureAccess("pos")
  const hasBookings = useFeatureAccess("bookings")
  const canAccess = hasPos === null || hasBookings === null ? null : hasPos || hasBookings
  const { t } = useLanguage()
  if (!authChecked || !user) return <AuthGuard>{null}</AuthGuard>
  if (canAccess === null) return null
  if (!canAccess) {
    return getAccessBlockReason("pos") === "admin" ? (
      <AdminRestrictedPage sectionName={t("nav_salon")} />
    ) : (
      <FeatureLockedPage feature="pos" title={t("pos_locked_title")} description={t("pos_locked_desc")} />
    )
  }
  if (!business) {
    return (
      <AuthGuard>
        <PosBusinessPicker />
      </AuthGuard>
    )
  }
  // Con clave: cambiar de negocio empieza de cero (cuentas, cola y guardados).
  return <SalonPageInner key={JSON.stringify([user.id,business])} userId={user.id} businessId={business} />
}

function SalonPageInner({ businessId, userId }: { businessId: string; userId: string }) {
  const mounted=useRef(false)
  const scope=useMemo(()=>({userId,businessId,epoch:null as string|null,active:()=>mounted.current && window.location.pathname.replace(/\/$/,"")==="/salon" && new URLSearchParams(window.location.search).get("business")===businessId}),[userId,businessId])
  useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])

  const isMain = businessId === "main"
  const { t, language } = useLanguage()
  const businesses = useAllBusinesses()
  const businessName = isMain ? t("pos_main_space") : businesses.find((b) => b.id === businessId)?.name ?? null
  useEffect(() => {
    rememberPosBusiness(businessId)
  }, [businessId])
  // Plano y extras del espacio principal, para copiarlos a un negocio nuevo (docs/276).
  const [mainPos, setMainPos] = useState<PosData | null>(null)

  const { toast } = useToast()
  // docs/457: «pos» = POS Express (venta directa); «pos_pro» = mesas, cocina, cuentas divididas y
  // horario (Sous Chef); sin «pos», Home Cook entra solo a Encargos y cotizaciones.
  const posFull = useFeatureAccess("pos") === true
  const posPro = useFeatureAccess("pos_pro") === true
  const hasBookings = useFeatureAccess("bookings") === true
  const bookingsOnly = !posFull && hasBookings
  const canAccess = posFull || bookingsOnly
  const canInvoice = useFeatureAccess("invoices") === true
  const { user } = useAuth()
  const { member } = useActiveMembership()
  // Partes del POS de esta persona (docs/303); el dueño las tiene todas.
  const canOrder = usePart("pos.orders") === true
  const canKitchen = usePart("pos.kitchen") === true && posPro
  const canLiveService = posPro && (canOrder || canKitchen)
  const canServiceMenus = useFeatureAccess("menus")
  const canServicePdf = usePdfAccess("menu", "export")
  const canServiceCard = canServiceMenus === true && canServicePdf === true && posFull && (canOrder || canKitchen)
  const [serviceOpenFor, setServiceOpenFor] = useState<string | null>(null)
  const servicePlanLocked = !member && canServiceMenus === false && getAccessBlockReason("menus") === "plan"
  const serviceMinPlan = getMinimumPlanForFeature("menus")?.name
  const canCharge = usePart("pos.charge") === true
  const canDiscount = usePart("pos.discount") === true
  const canVoid = usePart("pos.void") === true
  const canReceipts = usePart("pos.receipts") === true
  const canFloorDay = usePart("pos.floor_day") === true
  const canSettings = usePart("pos.settings") === true
  useEffect(()=>{
    if(isMain || !canSettings) return
    void fetchPosData("main",{...scope,businessId:"main"},false).then(d=>{if(scope.active())setMainPos(d)}).catch(()=>{})
  },[isMain,canSettings,scope])
  // Horario del personal (docs/323): lo arma el dueño o quien tenga esta parte en Equipo.
  const canSchedule = usePart("pos.schedule") === true && posPro
  const canSchedulePdf = usePdfAccess("schedule", "export") === true
  const showScheduleCosts = useCanSeeCosts()
  const showSalon = posFull && (canOrder || canCharge)
  const channels = useChannelProfile(businessId)
  const showAdjust = posFull && (canSettings || canFloorDay)
  const [tab, setTab] = useState<string | null>(null)
  const firstTab = bookingsOnly ? "encargos" : showSalon ? "salon" : canKitchen ? "cocina" : showAdjust ? "ajustes" : canSchedule ? "horario" : "salon"
  const activeTab =
    tab && ((tab === "salon" && showSalon) || (tab === "encargos" && (bookingsOnly || (showSalon && channels?.bookings !== false))) || (tab === "cocina" && canKitchen) || (tab === "servicio" && canLiveService) || (tab === "ajustes" && showAdjust) || (tab === "horario" && canSchedule)) ? tab : firstTab
  // Encargos en preparación, dentro de Cocina (docs/448).
  const { bookings: kitchenList, markReady } = useBookings(businessId || "main", activeTab === "cocina" && channels?.bookings !== false, true)
  const cooking = useMemo(() => kitchenBookings(kitchenList), [kitchenList])
  const [posOnly, setPosOnly] = useState(false)
  useEffect(() => setPosOnly(realPosOnlyMember()), [member])
  // Tarjetas en el celular, plano en pantallas grandes; la elección se recuerda (docs/302).
  const [view, setView] = useState<"grid" | "map">("grid")
  useEffect(() => {
    let saved: string | null = null
    try {
      saved = localStorage.getItem(VIEW_KEY)
    } catch {}
    setView(saved === "map" || saved === "grid" ? saved : window.innerWidth >= 1024 ? "map" : "grid")
  }, [])
  const chooseView = (v: "grid" | "map") => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {}
  }
  // Minutos de cada mesa: se refresca cada 30 segundos.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(id)
  }, [])
  const [receipt, setReceipt] = useState<{ receipt: PosReceipt; ticketId: string; customer?: Booking["customer"] } | null>(null)

  const recipes = useSellableRecipes(businessId)
  const taxProfile = useTaxProfile(businessId)
  // Canales del negocio (docs/442). Sin mesas, el POS abre en las cuentas y no en el plano.
  // El POS Express no atiende mesas: vende directo (docs/457).
  const withTables = posPro && attendsTables(channels)
  // Encargos y eventos se apagan en «Canales de venta» sin borrar lo anotado (docs/447).
  const showBookings = bookingsOnly || (showSalon && channels?.bookings !== false)
  const orderChannels = channelOptions(channels).filter((c) => !isTableChannel(c.id))
  const menus = useMenus(businessId)
  const [data, setData] = useState<PosData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [areaId, setAreaId] = useState<string | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null) // tableId o id de pedido para llevar
  const [draft, setDraft] = useState<PosOrder | null>(null)
  const [seat, setSeat] = useState(1)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const busy = useRef(0)
  const generation=useRef(0)
  const beginWork=()=>{generation.current++;busy.current++}
  const polling=useRef(false)
  const retryAfter=useRef(0)
  const pollFailures=useRef(0)
  // Cambios que no se pudieron guardar por la conexión (docs/275).
  const [queued, setQueued] = useState(0)
  const [queueBlocked,setQueueBlocked]=useState(0)
  const [queueStorageError,setQueueStorageError]=useState(false)
  const storageFailed=useRef(false)
  // Keep failed durable writes in this mounted account/business only. Never
  // report these as safely queued; the persistent warning forbids checkout.
  const volatileQueue=useRef<PosQueue>(volatilePosQueue(scope))
  const queuePermission=useRef(false)
  queuePermission.current=posFull && (canOrder || canCharge || canKitchen)
  const queueInFlight=useRef(new Set<string>())
  const readPending=useCallback(async()=>{
    const q=await readQueue(scope)
    return Object.assign(Object.create(null),q,volatileQueue.current) as PosQueue
  },[scope])
  const showQueue=useCallback((q:PosQueue)=>{
    if(!scope.active())return
    setQueued(Object.keys(q).length)
    setQueueBlocked(Object.values(q).filter(x=>x.blocked).length)
    setQueueStorageError(storageFailed.current||Object.keys(volatileQueue.current).length>0)
  },[scope])
  const refreshQueue=useCallback(async()=>{
    try{const q=await readPending();showQueue(q);return q}
    catch{storageFailed.current=true;if(scope.active())setQueueStorageError(true);return null}
  },[readPending,showQueue,scope])
  const flushing = useRef(false)
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  useEffect(() => {
    ensureSalesImportsLoaded(businessId).catch(() => {})
  }, [businessId])

  const reload = useCallback(async (force=false) => {
    if (!scope.active() || polling.current || busy.current > 0 || navigator.onLine===false
      || document.visibilityState!=="visible" || (!force && Date.now()<retryAfter.current)) return
    polling.current=true
    const started=generation.current
    try {
      const fresh = await fetchPosData(businessId,scope)
      if (!scope.active() || busy.current>0 || started!==generation.current || document.visibilityState!=="visible") return
      if (!fresh.syncEpoch) throw new PosScopeError()
      if(scope.epoch && scope.epoch!==fresh.syncEpoch){window.location.reload();return}
      scope.epoch=fresh.syncEpoch
      setLoadError(false)
      pollFailures.current=0
      retryAfter.current=0
      // A damaged/unavailable outbox never silently becomes an empty one.
      if(!queuePermission.current){setData(fresh);return}
      const q=await refreshQueue()
      if(!scope.active() || busy.current>0 || started!==generation.current)return
      if(q) {
        for(const entry of Object.values(q)) if(!matchesQueueEpoch(entry,scope.epoch)) await blockQueueOrder(scope,entry)
        setData({...fresh,orders:overlayQueued(fresh.orders,Object.fromEntries(Object.entries(q).filter(([,entry])=>matchesQueueEpoch(entry,scope.epoch))))})
      }
      else setData(d=>d??fresh)
    } catch (error) {
      if(!scope.active() || started!==generation.current)return
      pollFailures.current++
      retryAfter.current=Date.now()+Math.min(60000,POLL_MS*2**Math.min(pollFailures.current,4))
      setLoadError(true)
    } finally {polling.current=false}
  }, [businessId,scope,refreshQueue])

  useEffect(() => {
    if (!canAccess) return
    void reload()
    const id=setInterval(()=>void reload(),POLL_MS)
    const onVis=()=>{if(document.visibilityState==="visible")void reload(true)}
    const onOnline=()=>void reload(true)
    document.addEventListener("visibilitychange",onVis)
    window.addEventListener("online",onOnline)
    return()=>{clearInterval(id);document.removeEventListener("visibilitychange",onVis);window.removeEventListener("online",onOnline)}
  }, [canAccess,reload])

  // Primera vez: se guarda un plano de inicio para que todos los aparatos usen las mismas mesas.
  useEffect(() => {
    if (!data || data.missingTable || data.floor) return
    const plan = defaultFloorPlan(t("ventas_channel_dine_in"), uuidv4)
    setData({ ...data, floor: plan })
    if (canSettings || canFloorDay) saveFloorPlan(plan, businessId).catch((e) => console.error("[salon] plano inicial:", e))
  }, [data, businessId, t, canFloorDay, canSettings])

  // Vuelta automática al plano base, la primera vez que se abre el POS cada día (docs/303).
  const resetChecked = useRef(false)
  useEffect(() => {
    if (!data?.floor || resetChecked.current || !(canFloorDay || canSettings)) return
    resetChecked.current = true
    const busy = data.orders.filter((o) => o.tableId).map((o) => o.tableId as string)
    const next = dailyReset(data.floor, toIsoDate(new Date()), busy)
    if (!next) return
    setData((d) => (d ? { ...d, floor: next } : d))
    saveFloorPlan(next, businessId).catch((e) => console.error("[salon] vuelta al plano base:", e))
  }, [data, businessId, canFloorDay, canSettings])

  // Pedidos pagados de otro día que nadie marcó como entregados (docs/443).
  const staleChecked = useRef(false)
  useEffect(() => {
    if (!data || data.missingTable || staleChecked.current || !(canOrder || canCharge)) return
    if(navigator.onLine===false)return
    void (async()=>{
      const pending=await refreshQueue()
      if(!pending||!scope.active()||staleChecked.current)return
      staleChecked.current=true
      const old=stalePaidOrders(data.orders,toIsoDate(new Date())).filter(o=>!pending[o.id]).map(o=>o.id)
      if(!old.length)return
      setData(d=>d?{...d,orders:d.orders.filter(o=>!old.includes(o.id))}:d)
      old.forEach(id=>deletePosOrder(id,scope).catch(e=>console.error("[salon] limpiar pagados:",e)))
    })()

  }, [data, canOrder, canCharge, refreshQueue,scope])

  const floor = data?.floor ?? null
  const config = data?.config ?? emptyConfig()
  const orders = data?.orders ?? []
  const area = floor?.areas.find((a) => a.id === areaId) ?? floor?.areas[0] ?? null
  const areaTables = useMemo(() => (floor && area ? floor.tables.filter((tb) => tb.areaId === area.id) : []), [floor, area])
  const byTable = useMemo(() => new Map(orders.filter((o) => o.tableId).map((o) => [o.tableId as string, o])), [orders])
  const takeaways = ordersAsTiles(orders, withTables, floor?.tables.map((tb) => tb.id) ?? [])
  // Resumen del servicio y avisos de las pestañas (docs/273).
  const summary = useMemo(() => serviceSummary(areaTables, byTable, takeaways), [areaTables, byTable, takeaways])
  const kitchenWaiting = useMemo(() => kitchenQueue(orders).filter((g) => g.items.some((i) => i.status === "sent")).length, [orders])
  const readyTables = useMemo(() => orders.filter((o) => o.items.some((i) => i.status === "ready")).length, [orders])

  // «Listo para servir» (docs/302): cuando cocina marca un plato de una mesa de este mesero,
  // aviso y vibración. La primera lectura solo toma nota (no avisa lo que ya estaba listo).
  const seenReady = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!data) return
    const ids = readyItemIds(orders)
    if (seenReady.current) {
      let me: string | null = null
      try {
        me = localStorage.getItem(WAITER_KEY)
      } catch {}
      const fresh = newlyReady(seenReady.current, orders, me)
      if (fresh.length) {
        const names = fresh.map((g) => g.order.tableLabel).join(", ")
        const n = fresh.reduce((s, g) => s + g.items.reduce((x, i) => x + i.quantity, 0), 0)
        toast({ title: t("pos_ready_toast_title").replace("{tables}", names), description: t("pos_ready_toast_desc").replace("{n}", String(n)) })
        try {
          navigator.vibrate?.([120, 60, 120])
        } catch {}
      }
    }
    seenReady.current = ids
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders])

  // Cartas del POS (docs/271): cada menú creado y «Mis Recetas».
  const baseCartas = useMemo(
    () =>
      buildCartas(menus, recipes, {
        recipes: t("pos_carta_all_recipes"),
        products: t("products_title"),
        productKind: (k) => t(`products_kind_${k}` as const),
        other: t("pos_category_other"),
        wholeMenu: t("pos_carta_whole_menu"),
        classification: (c) => getClassificationLabel(c as never, language),
      }),
    [recipes, menus, t, language],
  )

  // ---------- pedido abierto ----------
  const openTable = floor?.tables.find((tb) => tb.id === openKey) ?? null
  const openOrder: PosOrder | null = openKey ? (byTable.get(openKey) ?? orders.find((o) => o.id === openKey) ?? (draft && (draft.tableId === openKey || draft.id === openKey) ? draft : null)) : null
  const openSeats = openTable?.seats ?? 0

  const newOrder = (tableId: string | null, label: string, areaName: string | null, channel: PosOrder["channel"]): PosOrder => {
    const now = new Date().toISOString()
    // El mesero del aparato se recuerda (docs/273): no hay que escribirlo en cada mesa.
    let waiter: string | null = null
    try {
      waiter = localStorage.getItem(WAITER_KEY) || null
    } catch {}
    // Sin mesero guardado en el aparato, el nombre de la cuenta (docs/302); nunca el correo.
    if (!waiter && user?.name && !user.name.includes("@")) waiter = user.name.trim().slice(0, 40) || null
    return { id: uuidv4(), tableId, tableLabel: label, areaName, channel, guests: null, waiter, openedAt: now, status: "open", items: [], updatedAt: now }
  }

  // Las funciones de guardado usan siempre lo último de la pantalla; el orden lo lleva `saver`.
  const saverRef = useRef<OrderSaver | null>(null)
  const lastTouched = useRef<Record<string, PosOrder>>({})

  /**
   * Guarda con versión (docs/275): si otro aparato cambió la mesa en el medio, se juntan los dos
   * cambios (`mergeOrderEdit`) y se vuelve a intentar. Devuelve null si el pedido ya no existe
   * (se cobró o se liberó en otro aparato).
   */
  const saveWithMerge = async (base: PosOrder | null, mine: PosOrder): Promise<SaveResult> => {
    let candidate = mine
    let from = base
    let merged = false
    for (let attempt = 0; attempt < 4; attempt++) {
      if(!scope.active() || !queuePermission.current)throw new PosScopeError()
      if(navigator.onLine===false)throw new Error("network request failed: offline")
      const attemptId=uuidv4()
      try {
        return { saved: await savePosOrderVersioned(candidate, businessId, from?.rev??null, scope,attemptId), merged }
      } catch (error) {
        if (!(error instanceof PosConflictError)) {
          if(isConnectionError(error))throw new UncertainWrite({id:attemptId,base:from,mine:candidate,desired:mine})
          throw error
        }
        const theirs = await fetchPosOrder(mine.id,scope)
        if (!theirs) return { saved: null, merged }
        candidate = mergeQueuedEdit(base, mine, theirs)
        from=theirs
        merged = true
      }
    }
    throw new PosConflictError()
  }
  // Solo usa el negocio de esta pantalla, que no cambia sin volver a montarla.
  const saver = (saverRef.current ??= createOrderSaver(saveWithMerge))

  const putOrderInState = (order: PosOrder, onlyIf?: PosOrder) =>
    setData((d) => {
      if (!d) return d
      const exists = d.orders.some((o) => o.id === order.id)
      if (onlyIf && exists && d.orders.find((o) => o.id === order.id) !== onlyIf) return d // ya hay un cambio más nuevo en pantalla
      return { ...d, orders: exists ? d.orders.map((o) => (o.id === order.id ? order : o)) : [...d.orders, order] }
    })

  const storePending=async(base:PosOrder|null,mine:PosOrder,attempt:QueuedAttempt|null=null,blocked=false)=>{
    try{
      const volatile=volatileQueue.current[mine.id]
      const entry=await enqueueOrder(scope,volatile?volatile.base:base,mine,volatile?.attempt??attempt)
      if(blocked||volatile?.blocked)await blockQueueOrder(scope,entry)
      delete volatileQueue.current[mine.id]
      storageFailed.current=false
    }catch{
      storageFailed.current=true
      const prev=volatileQueue.current[mine.id]
      volatileQueue.current[mine.id]={base:prev?prev.base:base?orderWithoutCosts(base):null,mine:orderWithoutCosts(mine),version:uuidv4(),queuedAt:prev?.queuedAt??new Date().toISOString(),epoch:prev?prev.epoch:scope.epoch,
        attempt:prev?.attempt??(attempt?{...attempt,base:attempt.base?orderWithoutCosts(attempt.base):null,mine:orderWithoutCosts(attempt.mine),desired:orderWithoutCosts(attempt.desired)}:null),blocked:prev?.blocked||blocked}
      if(scope.active())setQueueStorageError(true)
    }
    protectVolatilePosQueue()
    refreshQueue()
  }

  /** Guarda un pedido (optimista): con versión, juntando cambios y con cola sin conexión. */
  const persistOrder = async (next: PosOrder) => {
    if(!scope.active()||!queuePermission.current)return
    const base = data?.orders.find((o) => o.id === next.id) ?? null
    const pending=await refreshQueue()
    if(!scope.active()||!queuePermission.current)return
    if(pending?.[next.id]?.blocked){
      toast({title:t("pos_queue_blocked").replace("{n}","1"),variant:"destructive"})
      return
    }
    beginWork()
    putOrderInState(next)
    lastTouched.current[next.id] = next
    setDraft(null)
    queueInFlight.current.add(next.id)
    try{
      if(!pending || pending[next.id] || navigator.onLine===false){
        await storePending(base,next)
        return
      }
      const { saved, merged } = await saver.save(base, next)
      if (!scope.active() || lastTouched.current[next.id] !== next) return
      if (!saved) {
        setData((d) => (d ? { ...d, orders: d.orders.filter((o) => o.id !== next.id) } : d))
        toast({ title: t("pos_order_gone_title"), description: t("pos_order_gone_desc") })
        return
      }
      putOrderInState(saved, next)
      if (merged) {
        putOrderInState(saved)
        toast({ title: t("pos_merged_title"), description: t("pos_merged_desc") })
      }
    } catch(error) {
      if(lastTouched.current[next.id]!==next)return
      const failed=error instanceof OrderSaveError?error:null
      const cause=failed?.cause??error
      const uncertain=cause instanceof UncertainWrite?cause.attempt:null
      const retry=!!uncertain||isConnectionError(cause)||cause instanceof PosScopeError
      await storePending(failed?failed.base:base,failed?.mine??next,uncertain,!retry)
      if(scope.active()&&!retry)toast({title:t("pos_save_error"),variant:"destructive"})
    } finally {
      if(lastTouched.current[next.id]===next)queueInFlight.current.delete(next.id)
      busy.current--
    }
  }

  /** Durable write fence before sending: no silent deletion of a failed or
   * ambiguous edit, no duplicate delta after a lost response. */
  const flushQueue=async()=>{
    if(flushing.current||!scope.epoch||!scope.active()||!queuePermission.current||busy.current>0||navigator.onLine===false||document.visibilityState!=="visible")return
    const pending=await refreshQueue()
    if(flushing.current||!scope.active()||busy.current>0)return
    if(pending&&Object.values(pending).every(q=>q.blocked)&&!storageFailed.current)return
    flushing.current=true
    beginWork()
    try{
      await withQueueReplayLock(scope,async()=>{
        for(const q of Object.values(volatileQueue.current)){
          if(!scope.active()||!queuePermission.current)return
          if(!matchesQueueEpoch(q,scope.epoch)){q.blocked=true;continue}
          await storePending(q.base,q.mine,q.attempt,!!q.blocked)
        }
        if(Object.keys(volatileQueue.current).length)return
        for(const snapshot of Object.values(await readQueue(scope))){
          if(!scope.active()||!queuePermission.current||document.visibilityState!=="visible")break
          const q=(await readQueue(scope))[snapshot.mine.id]
          if(!q||q.blocked||queueInFlight.current.has(q.mine.id))continue
          if(!matchesQueueEpoch(q,scope.epoch)){await blockQueueOrder(scope,q);continue}
          try{
            // The receipt proves an earlier write committed even when another device
            // has since edited or closed the order. Never apply the delta twice.
            if(q.attempt){
              const revision=await fetchPosSyncReceipt(q.attempt.id,q.mine.id,scope)
              if(revision!==null){
                const saved={...q.attempt.mine,rev:revision}
                await acknowledgeQueueAttempt(scope,q,saved)
                continue
              }
            }
            const server=await fetchPosOrder(q.mine.id,scope)
            if(!scope.active()||!queuePermission.current)break
            const decision=decideQueueReplay(q,server)
            if(decision.kind==="blocked"){await blockQueueOrder(scope,q);continue}
            if(decision.kind==="ack"){
              const finished=await acknowledgeQueueAttempt(scope,q,decision.saved)
              if(finished&&scope.active())putOrderInState(decision.saved)
              continue
            }
            const prepared=await prepareQueueAttempt(scope,q,decision.base,decision.mine)
            if(!prepared||!scope.active()||!queuePermission.current)continue
            try{
              const saved=await savePosOrderVersioned(decision.mine,businessId,decision.base?.rev??null,scope,prepared.attempt!.id)
              const finished=await acknowledgeQueueAttempt(scope,prepared,saved)
              if(finished&&scope.active())putOrderInState(saved)
            }catch(error){
              if(error instanceof PosConflictError){
                // A definite version conflict is not an uncertain delivery.
                await clearQueueAttempt(scope,prepared)
                continue
              }
              if(isConnectionError(error)||error instanceof PosScopeError)break
              await blockQueueOrder(scope,prepared)
            }
          }catch(error){
            if(error instanceof PosQueueStorageError)throw error
            if(isConnectionError(error)||error instanceof PosScopeError)break
            await blockQueueOrder(scope,q)
          }
        }
      })
      if(!Object.keys(volatileQueue.current).length)storageFailed.current=false
    }catch{storageFailed.current=true;if(scope.active())setQueueStorageError(true)}
    finally{
      busy.current--
      flushing.current=false
      if(scope.active()){refreshQueue();void reload()}
    }
  }

  const flushRef=useRef(flushQueue)
  flushRef.current=flushQueue
  useEffect(()=>{
    const retry=()=>void flushRef.current()
    const onStorage=(e:StorageEvent)=>{if(e.key===posQueueKey(scope)){refreshQueue();if(document.visibilityState==="visible")retry()}}
    const onVis=()=>{if(document.visibilityState==="visible")retry()}
    refreshQueue()
    window.addEventListener("online",retry)
    window.addEventListener("storage",onStorage)
    document.addEventListener("visibilitychange",onVis)
    const id=setInterval(()=>{if(document.visibilityState==="visible"){void refreshQueue();retry()}},5000)
    return()=>{window.removeEventListener("online",retry);window.removeEventListener("storage",onStorage);document.removeEventListener("visibilitychange",onVis);clearInterval(id)}
  },[scope,refreshQueue])

  const removeOrder = async (id: string) => {
    if(!scope.active()||!queuePermission.current)return
    const pending=await refreshQueue()
    if(!scope.active())return
    if(navigator.onLine===false||flushing.current||!pending||pending[id]||queueInFlight.current.has(id)){
      toast({title:t("pos_checkout_wait_sync_title"),description:t("pos_checkout_wait_sync_desc"),variant:"destructive"})
      return
    }
    beginWork()
    setData((d) => (d ? { ...d, orders: d.orders.filter((o) => o.id !== id) } : d))
    try {
      await saver.settle(id)
      if(!scope.active())return
      await deletePosOrder(id,scope)
    } catch (error) {
      console.error("[salon] No se pudo liberar:", error)
      toast({ title: t("pos_save_error"), variant: "destructive" })
    } finally {
      busy.current--
    }
  }

  // Carta y extras con el precio del canal de la cuenta abierta (docs/442).
  const openChannel = openOrder?.channel ?? "dine_in"
  const openRule = ruleFor(channels, openChannel)
  const currency = getCurrentCurrencyCode()
  const cartas = useMemo(
    () => baseCartas.map((c) => ({ ...c, items: c.items.map((i) => ({ ...i, price: sellingPrice(i, openChannel, channels, currency) })) })),
    [baseCartas, openChannel, channels, currency],
  )
  // Agotados de hoy (docs/456): lo marcado otro día ya no cuenta.
  const soldOutToday = useMemo(() => Object.keys(config.soldOut ?? {}).filter((k) => isSoldOut(config, k, now)), [config, now])
  const channelConfig = useMemo(
    () => (openRule?.pricePercent ? { ...config, extras: config.extras.map((e) => ({ ...e, price: channelPrice(e.price, openRule, currency) })) } : config),
    [config, openRule, currency],
  )

  const ensureOrder = (): PosOrder | null => {
    if (openOrder) return openOrder
    if (!openTable) return null
    return newOrder(openTable.id, t("ventas_ticket_table_label").replace("{table}", openTable.label), area?.name ?? null, "dine_in")
  }

  const onSelectTable = (tableId: string) => {
    setOpenKey(tableId)
    setSeat(1)
    setDraft(null)
  }

  const addChannelOrder = (rule: ChannelRule) => {
    const n = nextOrderNumber(takeaways, rule.id)
    const order = newOrder(null, `${channelLabel(rule.id, t as (k: string) => string, channels)} ${n}`, null, rule.id)
    setDraft(order)
    setOpenKey(order.id)
    setSeat(0)
  }

  const onAddDish = (s: PosSellable, quantity: number, extras: PosOrderExtra[], note: string | null) => {
    const order = ensureOrder()
    if (!order) return
    const next = addOrderItem(order, {
      id: uuidv4(),
      sourceType: s.sourceType,
      refId: s.refId,
      name: s.name,
      seat: seat === 0 ? null : seat,
      quantity,
      unitPrice: s.price,
      unitCost: s.cost,
      extras,
      note,
      status: "new",
      sentAt: null,
      readyAt: null,
    })
    persistOrder(next)
  }

  // The dialog reviews a specific workspace/table/seat/order revision. Refreshing
  // other screens may not silently change the target of an in-flight scan.
  const scanKey = JSON.stringify([userId,businessId,scope.epoch,openKey,openOrder?.id??null,openOrder?.rev??null,seat])
  const scanAllowed = !!scope.epoch && posFull && canOrder && !!openKey && (!!openOrder || !!openTable) && !openOrder?.paidAt && (!openOrder || openOrder.status==="open") && (seat===0 || !!openTable && seat<=openSeats) && activeTab==="salon" && !checkoutOpen && !queueStorageError
  const scanRefs = posScanRefs(cartas,soldOutToday,formatCurrency)
  const scanState = useRef({key:scanKey,allowed:scanAllowed,cartas,refs:scanRefs})
  scanState.current={key:scanKey,allowed:scanAllowed,cartas,refs:scanRefs}
  const scanAttempts=useRef(new Map<string,{orderId:string;confirmed:boolean}>())
  const scanner:ScannerAdapter|undefined=scanAllowed?{
    kind:"pos",scopeKey:scanKey,telemetryBusinessId:businessId,
    label:[openTable?t("ventas_ticket_table_label").replace("{table}",openTable.label):openOrder?.tableLabel,openTable?(seat===0?t("pos_seat_table"):t("pos_seat_n").replace("{n}",String(seat))):null].filter(Boolean).join(" · "),
    active:()=>scope.active()&&scanState.current.allowed&&scanState.current.key===scanKey,
    lookup:async code=>{
      if(!scope.active()||scanState.current.key!==scanKey||!scanState.current.allowed||navigator.onLine===false)return {kind:"unavailable",reason:"scope"}
      return lookupSaleBarcode(code,businessId,"pos",scanState.current.refs)
    },
    confirm:async(lines,operationId):Promise<ScannerCommitResult>=>{
      const active=()=>scope.active()&&scanState.current.allowed&&scanState.current.key===scanKey&&navigator.onLine!==false
      // An uncertain write is never regenerated; receipt/queue reconciliation owns
      // the original operation, even if another device has already closed it.
      const prior=scanAttempts.current.get(operationId)
      if(prior){
        if(prior.confirmed)return {status:"confirmed"}
        try{if(scope.active()&&await fetchPosSyncReceipt(operationId,prior.orderId,scope)!==null){prior.confirmed=true;return {status:"confirmed"}}}catch{}
        void flushQueue()
        return {status:"uncertain"}
      }
      if(!active()||busy.current>0||flushing.current)return {status:"error"}
      beginWork()
      let attempted:{base:PosOrder|null;mine:PosOrder}|null=null
      try{
        const pending=await refreshQueue()
        if(!active()||!pending||Object.keys(pending).length||queueInFlight.current.size)return {status:"error"}
        if(!await validateSaleScanLines(lines,code=>lookupSaleBarcode(code,businessId,"pos",scanState.current.refs),active))return {status:"error"}
        const fresh=await fetchPosData(businessId,scope)
        if(!active()||fresh.syncEpoch!==scope.epoch||fresh.missingTable)return {status:"error"}
        const table=openTable?fresh.floor?.tables.find(x=>x.id===openTable.id):null
        if(openTable&&(!table||seat>table.seats))return {status:"error"}
        const base=openOrder?fresh.orders.find(x=>x.id===openOrder.id)??null:null
        // The extra check for a new table/draft also rejects a table opened on a
        // different device while this dialog was reviewing scans.
        if((openOrder&&data?.orders.some(x=>x.id===openOrder.id)&&!base)||(base&&base.rev!==openOrder?.rev)||(openTable&&fresh.orders.some(x=>x.tableId===openTable.id&&x.id!==base?.id)))return {status:"error"}
        const order=base??ensureOrder()
        if(!order||order.paidAt||order.status!=="open")return {status:"error"}
        const currentSoldOut=Object.keys(fresh.config?.soldOut??{}).filter(k=>!!fresh.config&&isSoldOut(fresh.config,k,new Date()))
        const refs=posScanRefs(scanState.current.cartas,[...soldOutToday,...currentSoldOut],formatCurrency)
        const mine=buildScannedPosOrder(order,lines,scanState.current.cartas,refs,seat,uuidv4)
        if(!mine||!active())return {status:"error"}
        let result:ScannerCommitResult={status:"error"}
        await withQueueReplayLock(scope,async()=>{
          if(!active())return
          // Durable fence before sending: even an immediate reload or lost
          // response keeps the exact operation, not a second quantity delta.
          const entry=await enqueueScannerOrder(scope,base,mine,operationId)
          if(!entry)return
          attempted={base,mine}
          scanAttempts.current.set(operationId,{orderId:mine.id,confirmed:false})
          queueInFlight.current.add(mine.id)
          if(!active()){
            await dequeueOrder(scope,mine.id,entry.version)
            scanAttempts.current.delete(operationId)
            return
          }
          try{
            const saved=await savePosOrderVersioned(mine,businessId,base?.rev??null,scope,operationId)
            scanAttempts.current.get(operationId)!.confirmed=true
            await acknowledgeQueueAttempt(scope,entry,saved)
            if(scope.active()){putOrderInState(saved);lastTouched.current[saved.id]=saved;setDraft(null)}
            for(const method of ["camera","photo","manual"] as const){const count=lines.filter(l=>(l.method??"manual")===method).length;if(count)recordScannerMetric({context:"pos",outcome:"confirmed",method,businessId,count})}
            result={status:"confirmed"}
          }catch(error){
            const definiteCode=String((error as {code?:string})?.code??"")
            if(error instanceof PosConflictError||(!isConnectionError(error)&&!(error instanceof PosScopeError)&&/^([0-9A-Z]{5})$/.test(definiteCode))){
              if(await dequeueOrder(scope,mine.id,entry.version)){scanAttempts.current.delete(operationId);return}
              await blockQueueOrder(scope,entry)
            }
            // Unknown outcome: retain the original dated/epoch-bound outbox
            // receipt. Reconciliation checks the receipt BEFORE any replay.
            if(scope.active()){putOrderInState(mine);lastTouched.current[mine.id]=mine;setDraft(null)}
            result={status:"uncertain"}
          }
        })
        return result
      }catch{
        return attempted?{status:"uncertain"}:{status:"error"}
      }finally{
        if(attempted)queueInFlight.current.delete((attempted as {mine:PosOrder}).mine.id)
        busy.current--
        if(scope.active())void reload(true)
      }
    },
  }:undefined

  // Impuesto del momento (docs/435): la venta lo guarda siempre; el recibo y el cobro lo dicen
  // cuando el negocio configuró su perfil.
  const saleTaxOf: PosTaxOf = (i) => {
    const today = toIsoDate(new Date())
    const spec = taxSpecFor(
      i.sourceType === "menu" ? { menu: menus.find((m) => m.id === i.refId) } : { recipe: recipes.find((r) => r.id === i.refId) },
      recipes,
      taxProfile,
      today,
    )
    return channelTaxSpec(spec, openRule, taxProfile, today)
  }
  const receiptTaxOf = taxProfile?.chargesTax ? saleTaxOf : undefined

  const onCheckout = async (pay: CheckoutPayment) => {
    if (!openOrder) return
    // Primero termina de guardarse lo último que se tocó (docs/443).
    setSaving(true)
    const settled = await saver.settle(openOrder.id)
    setSaving(false)
    if (settled && (!settled.saved || settled.merged)) {
      // Otro aparato la cerró o le cambió algo: se ve la cuenta nueva antes de cobrar (ya avisó).
      setCheckoutOpen(false)
      return
    }
    const pending=await refreshQueue()
    if (navigator.onLine===false || !scope.active() || !canCharge || !queuePermission.current || flushing.current || !pending || pending[openOrder.id] || queueInFlight.current.has(openOrder.id)) {
      // Con cambios sin guardar, primero se guardan: se cobra lo que de verdad está en la mesa.
      toast({ title: t("pos_checkout_wait_sync_title"), description: t("pos_checkout_wait_sync_desc"), variant: "destructive" })
      void flushQueue()
      return
    }
    setSaving(true)
    beginWork()
    try {
      const order = settled?.saved ?? openOrder
      const today = toIsoDate(new Date())
      const dayStart = new Date(`${today}T00:00:00`)
      const isoDate = dayStart.toISOString()
      // Id fijo por versión del pedido: un cobro repetido no suma la venta dos veces (docs/275).
      const ticketId = posTicketId(order)
      // Costo de hoy de cada plato (docs/381): el pedido guardado ya no lo lleva.
      const sale = buildPosSale({ ...orderWithCurrentCosts(order, recipes, menus), tableLabel: floor?.tables.find((tb) => tb.id === order.tableId)?.label ?? order.tableLabel }, pay, recipes, isoDate, ticketId, new Date(), saleTaxOf, openRule)
      const paidReceipt = buildPosReceipt(order, pay, new Date(), receiptTaxOf)
      const newDayId = posDayId(businessId, user?.id ?? "", today)
      const { already } = await savePosSaleToDay(
        businessId,
        (list) => list.find((imp) => imp.source === "manual" && !!imp.periodStart && toIsoDate(new Date(imp.periodStart)) === today) ?? null,
        (day) => mergeSaleIntoDay(day, sale, { id: newDayId, businessId, isoDate, fileName: `${t("manual_sales_entry_label")} — ${formatDate(dayStart)}` }),
        newDayId,
      )
      const charged = sale.lines.reduce((s, l) => s + l.revenue, 0) + pay.tip
      // Aviso a /admin de lo que el módulo hace de verdad: cobrar (docs/319). Solo push, sin
      // fila en «Actividad reciente»: un salón cobra muchas cuentas al día.
      if (!already) notifyAdminActivity({ module: "salon", action: "charged", businessId: businessId && businessId !== "main" ? businessId : null, label: formatCurrency(charged) })
      if (sale.remaining.length) await persistOrder({ ...order, items: sale.remaining, voids: [], status: "open", updatedAt: new Date().toISOString() })
      else {
        // Pagó antes de que saliera: cocina lo sigue viendo, sin precios (docs/443).
        const prep = paidPrepOrder(order, order.items, `${ticketId}-prep`, pay.sendNew)
        if (prep) await persistOrder(prep)
        await removeOrder(order.id)
        setOpenKey(null)
      }
      setCheckoutOpen(false)
      // Recibo, vuelto y factura (docs/302).
      setReceipt({ receipt: paidReceipt, ticketId })
      toast(
        already
          ? { title: t("pos_paid_already_title"), description: t("pos_paid_already_desc") }
          : { title: t("pos_paid_toast").replace("{total}", formatCurrency(charged)), description: t("pos_paid_toast_desc") },
      )
    } catch (error) {
      console.error("[salon] No se pudo cobrar:", error)
      toast({ title: t("pos_checkout_error"), description: t("pos_checkout_error_safe"), variant: "destructive" })
    } finally {
      busy.current--
      setSaving(false)
    }
  }

  const onKitchenStatus = (orderId: string, itemId: string, status: "sent" | "ready") => {
    if(user?.id&&scope.active())markGuidanceFact(user.id,businessId,"pos-kitchen-used")
    const order = orders.find((o) => o.id === orderId)
    // Lo que se marca listo en este aparato (la cocina) no avisa aquí mismo (docs/302).
    if (status === "ready") seenReady.current?.add(itemId)
    if (order) persistOrder(setItemStatus(order, itemId, status))
  }
  const onKitchenAllReady = (orderId: string) => {
    if(user?.id&&scope.active())markGuidanceFact(user.id,businessId,"pos-kitchen-used")
    const order = orders.find((o) => o.id === orderId)
    if (!order) return
    const waiting = order.items.filter((i) => i.status === "sent")
    waiting.forEach((i) => seenReady.current?.add(i.id))
    persistOrder(waiting.reduce((o, i) => setItemStatus(o, i.id, "ready"), order))
  }

  // ---------- ajustes (se guardan medio segundo después del último cambio) ----------
  const debounced = (key: string, fn: () => Promise<void>) => {
    if (timers.current[key]) clearTimeout(timers.current[key])
    else beginWork()
    timers.current[key] = setTimeout(async () => {
      delete timers.current[key]
      try {
        if(scope.active())await fn()
      } catch (error) {
        console.error("[salon] No se pudieron guardar los ajustes:", error)
        toast({ title: t("pos_save_error"), variant: "destructive" })
      } finally {
        busy.current = Math.max(0, busy.current - 1)
      }
    }, 600)
  }
  useEffect(()=>()=>{Object.values(timers.current).forEach(clearTimeout)},[])
  // Mesas con cuenta abierta: nunca se quitan al volver a la base (docs/303).
  const busyTableIds = useMemo(() => orders.filter((o) => o.tableId).map((o) => o.tableId as string), [orders])
  const onRestoreBase = () => {
    if (!floor || navigator.onLine===false) return
    const { plan, kept } = restoreBase(floor, busyTableIds)
    onPlan(plan)
    toast(
      kept.length
        ? { title: t("pos_floor_restored"), description: t("pos_floor_restored_kept").replace("{tables}", kept.map((k) => k.label).join(", ")) }
        : { title: t("pos_floor_restored") },
    )
  }
  const onPlan = (plan: FloorPlan) => {
    if(navigator.onLine===false){toast({title:t("pos_save_error"),variant:"destructive"});return}
    setData((d) => (d ? { ...d, floor: plan } : d))
    debounced("floor", () => saveFloorPlan(plan, businessId))
  }
  const onConfig = (next: PosConfig) => {
    if(navigator.onLine===false){toast({title:t("pos_save_error"),variant:"destructive"});return}
    setData((d) => (d ? { ...d, config: next } : d))
    debounced("config", () => savePosConfig(next, businessId))
  }

  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 overflow-hidden">
          <div className="h-full overflow-y-auto">
            <div className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8 space-y-6">
              <div className="flex items-center gap-2 md:gap-4" data-tour="salon-header">
                {!posOnly && (
                  <Link href={!isMain ? `/business/${businessId}` : "/dashboard"}>
                    <Button variant="ghost" size="sm" className="gap-2">
                      <ArrowLeft className="h-4 w-4" />
                      <span className="hidden sm:inline">{t("mi_plan_back_to_dashboard")}</span>
                    </Button>
                  </Link>
                )}
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <GmPos className="h-8 w-8 shrink-0 text-primary" aria-hidden />
                  <div className="min-w-0">
                    <h1 className="text-2xl md:text-3xl font-bold text-foreground">{t("nav_salon")}</h1>
                    <p className="text-sm md:text-base text-muted-foreground">
                      {businessName ? t("pos_working_in").replace("{name}", businessName) : t("nav_salon_desc")}
                    </p>
                  </div>
                </div>
                {businesses.length > 0 && (
                  <Link href="/salon" aria-label={t("pos_change_business")} title={t("pos_change_business")}>
                    <Button size="sm" variant="outline" tabIndex={-1}>
                      <Building2 className="h-4 w-4" />
                      <span className="hidden md:inline">{t("pos_change_business")}</span>
                    </Button>
                  </Link>
                )}
              </div>

              {(canOrder || canKitchen || bookingsOnly) && (
                <div data-tour="salon-service-card" className="flex flex-wrap gap-2">
                  {canServiceCard ? (
                    <Button variant="outline" size="sm" onClick={() => user && setServiceOpenFor(user.id)}>
                      <ClipboardList className="h-4 w-4" />{t("service_card_title")}
                    </Button>
                  ) : servicePlanLocked ? (
                    <Link href="/mi-plan" className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground">
                      <Lock className="h-4 w-4" />{t("service_card_title")} · {serviceMinPlan ? t("sidebar_locked_feature_hint").replace("{plan}",serviceMinPlan) : t("sidebar_locked_feature_hint_generic")}
                    </Link>
                  ) : (
                    <Button variant="outline" size="sm" disabled><Lock className="h-4 w-4" />{t("service_card_title")} · {t("service_card_no_permission")}</Button>
                  )}
                </div>
              )}
              {!posPro && !member && (
                <Link href="/mi-plan" className="inline-flex self-start items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground">
                  <Lock className="h-4 w-4"/>{t("live_service_title")} · {t("sidebar_locked_feature_hint").replace("{plan}",getMinimumPlanForFeature("pos_pro")?.name||"Sous Chef")}
                </Link>
              )}
              {canServiceCard && user && serviceOpenFor === user.id && <ServiceCardDialog key={user.id+":"+businessId} userId={user.id} businessId={businessId} entry="salon" menus={menus} recipes={recipes} onClose={() => setServiceOpenFor(null)} />}
              {!posPro && (
                <div data-testid="pos-mode" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="font-medium text-foreground">{t(bookingsOnly ? "pos_mode_bookings" : "pos_mode_express")}</span>
                    <span className="text-muted-foreground"> · {t(bookingsOnly ? "pos_mode_bookings_desc" : "pos_mode_express_desc")}</span>
                  </span>
                  {!member && (
                    <Link href="/mi-plan" className="shrink-0 self-start sm:self-auto">
                      <Button size="sm" variant="outline" tabIndex={-1}>
                        {t("pos_mode_see_plans")}
                      </Button>
                    </Link>
                  )}
                </div>
              )}

              {queuePermission.current && queueStorageError && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" data-testid="pos-queue-storage-error">{t("pos_queue_storage_error")}</div>}
              {queuePermission.current && queueBlocked>0 && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" data-testid="pos-queue-blocked">{t("pos_queue_blocked").replace("{n}",String(queueBlocked))}</div>}
              {queuePermission.current && (queued > 0 || queueStorageError) && (
                <div data-testid="pos-queue-pending" role="status" className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning sm:flex-row sm:items-center sm:justify-between">
                  <span className="flex items-center gap-2">
                    <WifiOff className="h-4 w-4 shrink-0" />
                    {t("pos_queue_pending").replace("{n}", String(queued))}
                  </span>
                  <Button size="sm" variant="outline" className="gap-2 self-start sm:self-auto" onClick={() => void flushQueue()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    {t("pos_queue_retry")}
                  </Button>
                </div>
              )}

              {data?.missingTable ? (
                <Card>
                  <CardContent className="py-10 text-center space-y-2">
                    <p className="font-medium">{t("pos_not_ready_title")}</p>
                    <p className="text-sm text-muted-foreground">{t("pos_not_ready_desc")}</p>
                  </CardContent>
                </Card>
              ) : !data || !floor ? (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-muted-foreground">{loadError ? t("pos_load_error") : t("pos_loading")}</CardContent>
                </Card>
              ) : (
                <Tabs value={activeTab} onValueChange={setTab} className="w-full">
                  <TabsList className="mb-4 flex h-auto w-full max-w-full flex-wrap justify-start gap-x-1 gap-y-0 sm:w-fit [&>[role=tab]]:min-h-11 [&>[role=tab]]:min-w-0 [&>[role=tab]]:max-w-full [&>[role=tab]]:whitespace-normal [&>[role=tab]]:break-words [&>[role=tab]]:px-2 sm:[&>[role=tab]]:px-3">
                    {showSalon && (
                    <TabsTrigger id="salon-tab-salon" value="salon" className="gap-2">
                      <LayoutGrid className="h-4 w-4" />
                      {t(withTables ? "pos_tab_floor" : "pos_tab_orders")}
                      {readyTables > 0 && <TabBadge tone="success" n={readyTables} label={t("pos_badge_ready").replace("{n}", String(readyTables))} />}
                    </TabsTrigger>
                    )}
                    {showBookings && (
                      <TabsTrigger id="salon-tab-encargos" value="encargos" className="gap-2">
                        <GmBookings className="h-4 w-4" />
                        {t("bk_tab")}
                      </TabsTrigger>
                    )}
                    {canKitchen && (
                    <TabsTrigger id="salon-tab-cocina" value="cocina" className="gap-2">
                      <ChefHat className="h-4 w-4" />
                      {t("pos_tab_kitchen")}
                      {kitchenWaiting > 0 && <TabBadge tone="info" n={kitchenWaiting} label={t("pos_badge_kitchen").replace("{n}", String(kitchenWaiting))} />}
                    </TabsTrigger>
                    )}
                    {canLiveService && (
                      <TabsTrigger id="salon-tab-servicio" value="servicio" className="gap-2">
                        <ClipboardList className="h-4 w-4" />
                        {t("live_service_title")}
                      </TabsTrigger>
                    )}
                    {canSchedule && (
                      <TabsTrigger id="salon-tab-horario" value="horario" className="gap-2">
                        <GmShifts className="h-4 w-4" />
                        {t("salon_tab_horario")}
                      </TabsTrigger>
                    )}
                    {showAdjust && (
                      <TabsTrigger id="salon-tab-ajustes" value="ajustes" className="gap-2">
                        <Settings2 className="h-4 w-4" />
                        {t("pos_tab_settings")}
                      </TabsTrigger>
                    )}
                  </TabsList>

                  <TabsContent value="salon" className="space-y-4 mt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-2">
                        {/* Con una sola área no hay nada que elegir (docs/371). */}
                        {withTables && floor.areas.length > 1 && floor.areas.map((a) => (
                          <Button key={a.id} size="sm" variant={a.id === area?.id ? "selected" : "outline"} aria-pressed={a.id === area?.id} className="h-10" onClick={() => setAreaId(a.id)}>
                            {a.name}
                          </Button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {withTables && <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label={t("pos_view_label")} data-tour="salon-view">
                          <Button size="sm" variant={view === "grid" ? "secondary" : "ghost"} className="h-9 gap-1.5" onClick={() => chooseView("grid")} aria-pressed={view === "grid"}>
                            <Rows3 className="h-4 w-4" />
                            {t("pos_view_grid")}
                          </Button>
                          <Button size="sm" variant={view === "map" ? "secondary" : "ghost"} className="h-9 gap-1.5" onClick={() => chooseView("map")} aria-pressed={view === "map"}>
                            <MapIcon className="h-4 w-4" />
                            {t("pos_view_map")}
                          </Button>
                        </div>}
                        {canOrder && orderChannels.length > 0 && (
                          <div className="flex flex-wrap gap-2" data-tour="salon-takeaway">
                            {orderChannels.map((c) => (
                              <Button key={c.id} size="sm" variant="outline" className="h-10 gap-2" onClick={() => addChannelOrder(c)}>
                                {c.id === "takeaway" ? <ShoppingBag className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                                {channelLabel(c.id, t as (k: string) => string, channels)}
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Cambios del día en el plano (docs/303). */}
                    {withTables && differsFromBase(floor) && (
                      <div role="status" className="flex flex-col gap-2 rounded-lg border border-info/40 bg-info-soft p-3 text-sm text-info sm:flex-row sm:items-center sm:justify-between">
                        <span>{t("pos_floor_day_banner")}</span>
                        {canFloorDay && (
                          <Button size="sm" variant="outline" className="self-start sm:self-auto" onClick={onRestoreBase}>
                            {t("pos_floor_restore")}
                          </Button>
                        )}
                      </div>
                    )}
                    {takeaways.length > 0 && (
                      <OrderTiles orders={takeaways} now={now} onOpen={(id) => { setOpenKey(id); setSeat(0) }} onDeliver={(o) => void removeOrder(o.id)} canDeliver={canOrder || canCharge} />
                    )}
                    {withTables && areaTables.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5" data-tour="salon-summary">
                        {(["free", "busy", "ready", "bill"] as const).map((s) => (
                          <div key={s} className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${SUMMARY_STYLE[s]}`}>
                            <span className={`h-3 w-3 shrink-0 rounded-sm border ${SUMMARY_DOT[s]}`} />
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{t(`pos_status_${s}` as "pos_status_free")}</span>
                            <span className="text-base font-semibold tabular-nums">{summary[s]}</span>
                          </div>
                        ))}
                        <div className="col-span-2 flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 sm:col-span-2 xl:col-span-1">
                          <span className="text-xs text-muted-foreground">{t("pos_summary_open_total")}</span>
                          <span className="text-base font-semibold tabular-nums">{formatCurrency(summary.openTotal)}</span>
                        </div>
                      </div>
                    )}
                    <div data-tour="salon-map">
                      {!withTables ? (
                        takeaways.length === 0 && (
                          <Card>
                            <CardContent className="py-10 text-center text-sm text-muted-foreground">{t("pos_no_orders")}</CardContent>
                          </Card>
                        )
                      ) : areaTables.length === 0 ? (
                        <Card>
                          <CardContent className="py-10 text-center text-sm text-muted-foreground">{t("pos_area_empty")}</CardContent>
                        </Card>
                      ) : (
                        view === "grid" ? (
                          <TableGrid tables={areaTables} orders={byTable} selectedId={openKey} onSelect={onSelectTable} now={now} />
                        ) : (
                          <FloorMap tables={areaTables} orders={byTable} mode="service" selectedId={openKey} onSelect={onSelectTable} showLegend={false} />
                        )
                      )}
                    </div>
                  </TabsContent>

                  {showBookings && (
                    <TabsContent value="encargos" className="mt-4">
                      <BookingsBoard
                        key={businessId || "main"}
                        businessId={businessId || "main"}
                        businessName={businessName}
                        recipes={recipes}
                        menus={menus}
                        cartas={baseCartas}
                        channels={channels}
                        taxProfile={taxProfile}
                        canOrder={canOrder}
                        canCharge={canCharge}
                        canDiscount={canDiscount}
                        canVoid={canVoid}
                        canReceipts={canReceipts}
                        onReceipt={(r, ticketId, customer) => setReceipt({ receipt: r, ticketId, customer })}
                      />
                    </TabsContent>
                  )}
                  <TabsContent value="cocina" className="mt-4 space-y-6" data-tour="salon-kitchen-tab">
                    <KitchenBookings bookings={cooking} onReady={markReady} />
                    {(cooking.length === 0 || kitchenQueue(orders).length > 0) && <KitchenBoard orders={orders} onStatus={onKitchenStatus} onAllReady={onKitchenAllReady} now={now} />}
                  </TabsContent>

                  {canLiveService && (
                    <TabsContent value="servicio" className="mt-4">
                      <LiveServicePanel key={userId+":"+businessId} userId={userId} businessId={businessId} roles={{orders:canOrder,kitchen:canKitchen}} orders={orders} recipes={recipes} menus={menus} canPrint={canServiceCard} onOpenPosOrder={canOrder||canCharge?(id)=>{setTab("salon");setOpenKey(id);setSeat(0)}:undefined}/>
                    </TabsContent>
                  )}
                  {showAdjust && (
                  <TabsContent value="ajustes" className="mt-4" data-tour="salon-settings">
                    <PosSettings
                      canSettings={canSettings}
                      busyTableIds={busyTableIds}
                      onRestoreBase={onRestoreBase}
                      plan={floor}
                      config={config}
                      recipes={recipes.filter((r) => !!r.id && !r.product)}
                      areaId={area?.id ?? floor.areas[0]?.id}
                      onArea={setAreaId}
                      onPlan={onPlan}
                      onConfig={onConfig}
                      mainFloor={!isMain ? mainPos?.floor ?? null : null}
                      mainExtras={!isMain ? mainPos?.config?.extras ?? [] : []}
                    />
                  </TabsContent>
                  )}
                  {canSchedule && (
                    <TabsContent value="horario" className="mt-4 space-y-3" data-tour="salon-schedule">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-lg font-bold">{t("salon_schedule_title")}</h2>
                          <InfoHint about={t("salon_schedule_title")}>{t("salon_schedule_desc")}</InfoHint>
                        </div>
                      </div>
                      <StaffScheduleBoard businessId={businessId || "main"} canEdit={canSchedule} showCosts={showScheduleCosts} canPdf={canSchedulePdf} />
                    </TabsContent>
                  )}
                </Tabs>
              )}
              {floor && <SalonTour canEdit={canSettings} />}
            </div>
          </div>
        </div>
      </div>

      <OrderScreen
        total={openOrder ? buildPosReceipt(openOrder, null, new Date(), receiptTaxOf).total : 0}
        openKey={openTable || openOrder ? openKey : null}
        onClose={() => {
          setOpenKey(null)
          setDraft(null)
        }}
        cartas={cartas}
        config={channelConfig}
        now={now}
        onAdd={onAddDish}
        scanner={scanner}
        onEditItem={(itemId, edit) => openOrder && persistOrder(updateOrderItem(openOrder, itemId, edit))}
        favorites={config.favorites ?? []}
        soldOut={soldOutToday}
        onFavorite={(key) => onConfig(toggleFavorite(config, key))}
        onSoldOut={(key) => onConfig(toggleSoldOut(config, key))}
        classificationOf={(i) => (i.sourceType === "recipe" ? recipes.find((r) => r.id === i.refId)?.classification ?? null : null)}
        title={openTable ? t("ventas_ticket_table_label").replace("{table}", openTable.label) : (openOrder?.tableLabel ?? "")}
        subtitle={openTable ? (area?.name ?? null) : null}
        seats={openSeats}
        order={openOrder}
        seat={seat}
        onSeat={setSeat}
        onQuantity={(itemId, q) => openOrder && persistOrder(setItemQuantity(openOrder, itemId, q))}
        onServed={(itemId) => openOrder && persistOrder(setItemStatus(openOrder, itemId, "served"))}
        onVoid={(itemId: string, reason: PosVoidReason) => openOrder && persistOrder(voidItem(openOrder, itemId, reason, recipes, uuidv4))}
        onPatch={(patch) => {
          if ("waiter" in patch) {
            try {
              if (patch.waiter) localStorage.setItem(WAITER_KEY, patch.waiter)
              else localStorage.removeItem(WAITER_KEY)
            } catch {}
          }
          const order = ensureOrder()
          if (order) persistOrder({ ...order, ...patch, updatedAt: new Date().toISOString() })
        }}
        onSend={() => {
          if (!openOrder) return
          persistOrder(sendToKitchen(openOrder))
          toast({ title: t("pos_sent_toast") })
        }}
        onBill={() => openOrder && persistOrder({ ...openOrder, status: "bill", updatedAt: new Date().toISOString() })}
        onCheckout={() => setCheckoutOpen(true)}
        canOrder={canOrder}
        canCharge={canCharge}
        canVoid={canVoid}
        canReceipts={canReceipts}
        onPrecheck={() => {
          if (!openOrder) return
          try {
            downloadPosReceiptPDF(buildPosReceipt(openOrder, null, new Date(), receiptTaxOf), { businessId, businessName, seatName: (s) => (s === 0 ? t("pos_seat_table") : t("pos_seat_n").replace("{n}", String(s))) })
          } catch (error) {
            console.error("[salon] No se pudo hacer la pre-cuenta:", error)
            toast({ title: t("pos_receipt_error"), variant: "destructive" })
          }
        }}
        onRelease={() => {
          if (openOrder) removeOrder(openOrder.id)
          setOpenKey(null)
        }}
      />

      <CheckoutDialog open={checkoutOpen} onOpenChange={setCheckoutOpen} order={openOrder} saving={saving} onConfirm={onCheckout} canDiscount={canDiscount} taxOf={receiptTaxOf} />
      <ReceiptDialog
        open={!!receipt}
        onOpenChange={(o) => !o && setReceipt(null)}
        receipt={receipt?.receipt ?? null}
        ticketId={receipt?.ticketId ?? null}
        businessId={businessId}
        businessName={businessName}
        canInvoice={canInvoice}
        canReceipts={canReceipts}
        onDocumentGenerated={()=>{if(user?.id&&scope.active())markGuidanceFact(user.id,businessId,"pos-receipt-generated")}}
        customer={receipt?.customer}
      />
    </AuthGuard>
  )
}
