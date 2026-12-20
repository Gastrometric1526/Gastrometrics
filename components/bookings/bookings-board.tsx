"use client"

/**
 * Encargos (docs/445): pedidos con fecha de entrega dentro del POS. Se toma el encargo con su
 * cliente y su anticipo, avanza hasta «Listo» y al entregarlo se cobra el saldo. Las reglas de
 * dinero viven en lib/bookings.ts; aquí solo se guardan y se muestran.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { v4 as uuidv4 } from "uuid"
import { ArrowRight, Ban, Check, ClipboardList, ShoppingCart, CheckCheck, Copy, FileText, Pencil, Plus, Printer, Trash2, Users, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { StatStrip, StatStripItem } from "@/components/stat-strip"
import { StatAmount } from "@/components/stat-amount"
import { CalcHelp } from "@/components/calc-help"
import { DetailPanel, openOnActivate, type DetailAction } from "@/components/detail-panel"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { BookingMarginLine } from "@/components/bookings/booking-margin"
import { BookingEditor } from "@/components/bookings/booking-editor"
import { BookingPaymentDialog, CancelBookingDialog, DeliverDialog } from "@/components/bookings/booking-dialogs"
import { CustomersDialog } from "@/components/bookings/customers-dialog"
import { useToast } from "@/hooks/use-toast"
import { useLanguage } from "@/contexts/language-context"
import { cn } from "@/lib/utils"
import { formatCurrency, getCurrentCurrencyCode } from "@/lib/currency"
import { formatDate, formatWeekdayDate, toIsoDate } from "@/lib/date-format"
import { normalizeSearch } from "@/lib/manual-sales"
import { channelLabel, channelOptions, channelTaxSpec, isTableChannel, ruleFor, sellingPrice, type ChannelProfile } from "@/lib/sales-channels"
import { taxSpecFor, type TaxProfile } from "@/lib/tax"
import { mergeSaleIntoDay, type PosTaxOf } from "@/lib/pos"
import { bookingMoney } from "@/lib/booking-money"
import {
  balanceOf,
  bookingLabel,
  bookingReceipt,
  bookingSale,
  bookingsByDay,
  bookingTotals,
  cancelBooking,
  dayMoneyOf,
  daysBefore,
  deliverBooking,
  depositAsked,
  depositsHeld,
  duplicateBooking,
  isExpiredQuote,
  isOpenBooking,
  keptDepositSale,
  missingDayMoney,
  newBooking,
  nextBookingNumber,
  nextStatus,
  paymentState,
} from "@/lib/bookings"
import { deleteBooking, deleteCustomer, fetchBookings, saveBooking, saveCustomer, saveDayMoney, saveToDay } from "@/lib/storage/bookings"
import { ensureSalesImportsLoaded, getSalesImports } from "@/lib/storage/sales-imports"
import { downloadPosReceiptPDF } from "@/lib/pdf/pos-receipt-pdf-generator"
import { downloadQuotePDF } from "@/lib/pdf/quote-pdf-generator"
import { getBusinessById } from "@/lib/storage/businesses"
import { BOOKING_MENU_PREFIX, toProduce } from "@/lib/booking-production"
import { useFeatureAccess } from "@/lib/plan-access"
import { useCanSeeCosts } from "@/components/cost-gate"
import { notifyAdminActivity } from "@/lib/services/activity-log"
import type { PosCarta, PosSellable } from "@/lib/pos-carta"
import type { PosReceipt } from "@/lib/pos-waiter"
import type { Booking, BookingPayment, Customer } from "@/types/booking"
import type { Recipe } from "@/types/recipe"
import type { Menu } from "@/lib/types/menus"
import type { PaymentMethod, SalesChannel } from "@/types/sales-import"

type View = "open" | "quotes" | "owed" | "done"
type Sheet = { kind: "edit" | "pay" | "deliver" | "cancel"; id: string } | null
type Charge = { amount: number; method: PaymentMethod }

const REFRESH_MS = 20000
const byName = (a: Customer, b: Customer) => a.name.localeCompare(b.name)

const STATUS_TONE: Record<Booking["status"], string> = {
  quote: "bg-muted text-muted-foreground",
  confirmed: "bg-warning-soft text-warning",
  preparing: "bg-info-soft text-info",
  ready: "bg-success-soft text-success",
  delivered: "bg-muted text-muted-foreground",
  cancelled: "bg-muted text-muted-foreground",
}

export interface BookingsBoardProps {
  businessId: string
  businessName: string | null
  recipes: Recipe[]
  menus: Menu[]
  cartas: PosCarta[]
  channels: ChannelProfile | null
  taxProfile: TaxProfile | null
  canOrder: boolean
  canCharge: boolean
  canDiscount: boolean
  canVoid: boolean
  canReceipts: boolean
  /** Recibo (y factura) de lo entregado: la misma ventana del cobro de una mesa. */
  onReceipt: (receipt: PosReceipt, ticketId: string, client: Booking["customer"]) => void
}

export default function BookingsBoard(props: BookingsBoardProps) {
  const { businessId, businessName, recipes, menus, cartas, channels, taxProfile, canOrder, canCharge, canDiscount, canVoid, canReceipts, onReceipt } = props
  const { t, language } = useLanguage()
  const tk = t as (k: string) => string
  const { toast } = useToast()
  const [confirm, confirmDialog] = useConfirmDialog()
  const seesCosts = useCanSeeCosts()
  const router = useRouter()
  const canMep = useFeatureAccess("mep") === true
  const canBuy = useFeatureAccess("purchase_orders_auto") === true
  const [bookings, setBookings] = useState<Booking[] | null>(null)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState<View>("open")
  const [query, setQuery] = useState("")
  const [openId, setOpenId] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [fresh, setFresh] = useState<Booking | null>(null)
  const [customersOpen, setCustomersOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const busy = useRef(0)
  /** Cambia cuando cambian los registros de ventas (0 = todavía no se leyeron). */
  const [dayVersion, setDayVersion] = useState(0)
  const today = toIsoDate(new Date())
  const dayFile = t("manual_sales_entry_label")
  const activityBusiness = businessId !== "main" ? businessId : null

  const load = useCallback(async () => {
    if (busy.current) return
    try {
      const data = await fetchBookings(businessId)
      if (busy.current) return
      setBookings(data.bookings)
      setCustomers(data.customers)
      setFailed(false)
    } catch (error) {
      console.error("[encargos] No se pudo leer:", error)
      setFailed(true)
    }
  }, [businessId])
  useEffect(() => {
    void load()
    ensureSalesImportsLoaded(businessId)
      .then(() => setDayVersion((n) => n + 1))
      .catch(() => {})
    const id = setInterval(() => document.visibilityState === "visible" && void load(), REFRESH_MS)
    return () => clearInterval(id)
  }, [businessId, load])

  const taxOf = useCallback(
    (b: Booking, day?: string): PosTaxOf =>
      (i) => {
        const when = b.sale?.day ?? day ?? b.dueDate
        const what = i.sourceType === "menu" ? { menu: menus.find((m) => m.id === i.refId) } : { recipe: recipes.find((r) => r.id === i.refId) }
        return channelTaxSpec(taxSpecFor(what, recipes, taxProfile, when), ruleFor(channels, b.channel), taxProfile, when)
      },
    [menus, recipes, taxProfile, channels],
  )
  const totalOf = useCallback((b: Booking, day?: string) => bookingTotals(b, taxOf(b, day)).total, [taxOf])
  const currency = getCurrentCurrencyCode()
  // Cada cosa una sola vez: los platos, los menús completos y los productos.
  const sellables = useMemo(() => [...new Map(cartas.flatMap((c) => c.items).map((i) => [`${i.sourceType}:${i.refId}`, i])).values()], [cartas])
  const priceOf = (s: PosSellable, channel: SalesChannel) => sellingPrice(s, channel, channels, currency)

  const list = useMemo(() => bookings ?? [], [bookings])
  const put = (b: Booking) => setBookings((prev) => (prev?.some((x) => x.id === b.id) ? prev.map((x) => (x.id === b.id ? b : x)) : [...(prev ?? []), b]))
  const opened = list.find((b) => b.id === openId) ?? null
  const target = sheet ? list.find((b) => b.id === sheet.id) ?? null : null

  // Dinero que no llegó a la caja de su día porque se cortó la conexión: se anota al volver.
  const reconciled = useRef(false)
  useEffect(() => {
    if (reconciled.current || !bookings || !canCharge || !dayVersion) return
    reconciled.current = true
    const missing = missingDayMoney(bookings, getSalesImports(businessId), daysBefore(today, 7))
    void (async () => {
      for (const m of missing) await saveDayMoney(m.day, m.money, businessId, dayFile)
      if (missing.length) setDayVersion((n) => n + 1)
    })().catch((e) => console.error("[encargos] caja del día:", e))
  }, [bookings, canCharge, dayVersion, businessId, today, dayFile])

  /** Guarda y muestra cómo quedó. null = no se pudo (ya avisó). */
  const store = async (base: Booking | null, next: Booking): Promise<Booking | null> => {
    busy.current++
    setSaving(true)
    try {
      const saved = await saveBooking(base, next, businessId)
      put(saved)
      return saved
    } catch (error) {
      console.error("[encargos] No se pudo guardar:", error)
      toast({ title: t("pos_save_error"), variant: "destructive" })
      return null
    } finally {
      busy.current--
      setSaving(false)
    }
  }
  const changedElsewhere = () => {
    setSheet(null)
    toast({ title: t("bk_changed_title"), description: t("bk_changed_desc") })
  }
  const registerMoney = async (b: Booking, p: BookingPayment) => {
    try {
      await saveDayMoney(p.day, dayMoneyOf(b, p), businessId, dayFile)
      setDayVersion((n) => n + 1)
    } catch (error) {
      console.error("[encargos] No se pudo sumar a la caja:", error)
      reconciled.current = false
      toast({ title: t("bk_day_pending_title"), description: t("bk_day_pending_desc"), variant: "destructive" })
    }
  }
  const payment = (kind: BookingPayment["kind"], p: Charge): BookingPayment => ({ id: uuidv4(), kind, ...p, day: toIsoDate(new Date()), at: new Date().toISOString() })

  const onSave = async (draft: Booking, deposit: Charge | null) => {
    const base = list.find((b) => b.id === draft.id) ?? null
    const at = new Date().toISOString()
    const who = { ...draft.customer, name: draft.customer.name.trim() }
    // La ficha del cliente se crea o se completa sola con lo que se escribió.
    const known =
      customers.find((c) => c.id === draft.customerId) ??
      customers.find((c) => normalizeSearch(c.name) === normalizeSearch(who.name) && (!who.phone || !c.phone || c.phone === who.phone))
    const card: Customer = {
      id: known?.id ?? uuidv4(),
      name: who.name,
      phone: who.phone || known?.phone || "",
      email: who.email || known?.email || "",
      taxId: who.taxId || known?.taxId || "",
      address: known?.address || draft.address || "",
      notes: known?.notes ?? "",
      createdAt: known?.createdAt ?? at,
      updatedAt: at,
    }
    const p = deposit ? payment("deposit", deposit) : null
    const saved = await store(base, { ...draft, customer: who, customerId: card.id, payments: p ? [...draft.payments, p] : draft.payments, updatedAt: at })
    if (!saved) return
    setFresh(null)
    setSheet(null)
    setOpenId(saved.id)
    saveCustomer(card, businessId)
      .then(() => setCustomers((prev) => [...prev.filter((c) => c.id !== card.id), card].sort(byName)))
      .catch((e) => console.error("[encargos] cliente:", e))
    if (p) await registerMoney(saved, p)
    if (saved.status === "quote") setView("quotes")
    toast({ title: t(saved.status === "quote" ? "bk_quote_saved" : base ? "bk_saved" : "bk_created").replace("{n}", String(saved.number)) })
  }

  const onPay = async (b: Booking, kind: "deposit" | "collection", o: Charge) => {
    const p = payment(kind, o)
    const saved = await store(b, { ...b, payments: [...b.payments, p], updatedAt: p.at })
    if (!saved) return
    if (!saved.payments.some((x) => x.id === p.id)) return changedElsewhere()
    setSheet(null)
    setOpenId(saved.id)
    await registerMoney(saved, p)
    toast({ title: t("bk_payment_saved").replace("{n}", formatCurrency(p.amount)) })
  }

  /** Primero queda decidida la entrega en el encargo y después se anota la venta: repetirlo no la duplica. */
  const onDeliver = async (b: Booking, o: { payments: { method: PaymentMethod; amount: number }[]; tip: number }) => {
    const day = toIsoDate(new Date())
    const decided = b.sale ? b : await store(b, deliverBooking(b, { ...o, total: totalOf(b, day), day }))
    if (!decided) return
    if (!decided.sale) return changedElsewhere()
    busy.current++
    setSaving(true)
    try {
      const sale = bookingSale(decided, { recipes, menus, taxOf: taxOf(decided), channel: ruleFor(channels, decided.channel) })
      await saveToDay(decided.sale.day, businessId, dayFile, (current, ctx) => mergeSaleIntoDay(current, sale, ctx))
      setDayVersion((n) => n + 1)
    } catch (error) {
      console.error("[encargos] No se pudo anotar la venta:", error)
      setSheet(null)
      toast({ title: t("bk_deliver_error_title"), description: t("bk_deliver_error_desc"), variant: "destructive" })
      return
    } finally {
      busy.current--
      setSaving(false)
    }
    const saved = await store(decided, { ...decided, status: "delivered", updatedAt: new Date().toISOString() })
    setSheet(null)
    if (!saved) return
    setOpenId(null)
    notifyAdminActivity({ module: "salon", action: "charged", businessId: activityBusiness, label: formatCurrency(totalOf(saved)) })
    toast({ title: t("bk_delivered_toast").replace("{n}", String(saved.number)) })
    showReceipt(saved)
  }

  const onCancel = async (b: Booking, refund: Charge | null) => {
    const id = uuidv4()
    const saved = await store(b, cancelBooking(b, { refund: refund ? { id, ...refund } : null, day: toIsoDate(new Date()) }))
    if (!saved) return
    if (saved.status !== "cancelled") return changedElsewhere()
    setSheet(null)
    const back = saved.payments.find((p) => p.id === id)
    if (back) await registerMoney(saved, back)
    await registerKept(saved)
    setOpenId(null)
    toast({ title: t("bk_cancelled_toast").replace("{n}", String(saved.number)) })
  }
  /** El anticipo que no se devuelve es un ingreso del día de la cancelación. */
  const registerKept = async (b: Booking) => {
    const kept = keptDepositSale(b, t("bk_kept_line"))
    if (!kept) return
    try {
      await saveToDay(b.cancelled!.day, businessId, dayFile, (current, ctx) => mergeSaleIntoDay(current, kept, ctx))
      setDayVersion((n) => n + 1)
    } catch (error) {
      console.error("[encargos] anticipo no devuelto:", error)
      toast({ title: t("bk_day_pending_title"), description: t("bk_kept_error"), variant: "destructive" })
    }
  }
  const keptMissing = (b: Booking) =>
    dayVersion > 0 && (b.cancelled?.kept ?? 0) > 0 && !getSalesImports(businessId).some((i) => i.tickets?.some((x) => x.id === `booking-${b.id}-kept`))

  const onAdvance = async (b: Booking) => {
    const status = nextStatus(b.status)
    if (!status || status === "delivered") return
    // Aceptar una cotización sin fecha: primero se elige el día de entrega.
    if (b.status === "quote" && !b.dueDate) {
      setSheet({ kind: "edit", id: b.id })
      toast({ title: t("bk_need_date") })
      return
    }
    const saved = await store(b, { ...b, status, updatedAt: new Date().toISOString() })
    if (saved && b.status === "quote") {
      setView("open")
      toast({ title: t("bk_quote_accepted").replace("{n}", String(saved.number)) })
    } else if (saved) toast({ title: `${bookingLabel(saved)}: ${tk(`bk_status_${saved.status}`)}` })
  }
  const onDelete = async (b: Booking) => {
    if (!(await confirm(t("bk_delete_confirm").replace("{n}", bookingLabel(b)), { confirmLabel: t("common_delete") }))) return
    try {
      await deleteBooking(b.id, businessId)
      setBookings((prev) => prev?.filter((x) => x.id !== b.id) ?? null)
    } catch (error) {
      console.error("[encargos] eliminar:", error)
      toast({ title: t("pos_save_error"), variant: "destructive" })
    }
  }
  const receiptOf = (b: Booking) => bookingReceipt(b, taxProfile?.chargesTax ? taxOf(b) : undefined)
  const showReceipt = (b: Booking) => onReceipt(receiptOf(b), b.sale!.ticketId, b.customer)
  const print = (b: Booking) => {
    try {
      if (b.status === "quote") downloadQuotePDF(b, receiptOf(b), { businessId, businessName, businessLogo: getBusinessById(businessId)?.logo })
      else downloadPosReceiptPDF(receiptOf(b), { businessId, businessName })
    } catch (error) {
      console.error("[encargos] comprobante:", error)
      toast({ title: t("pos_receipt_error"), variant: "destructive" })
    }
  }

  if (!bookings) {
    return (
      <Card>
        <CardContent className="space-y-3 py-10 text-center text-sm text-muted-foreground">
          <p>{t(failed ? "bk_load_error" : "bk_loading")}</p>
          {failed && (
            <Button variant="outline" onClick={() => void load()}>
              {t("bk_retry")}
            </Button>
          )}
        </CardContent>
      </Card>
    )
  }

  const open = list.filter(isOpenBooking)
  const quotes = list.filter((b) => b.status === "quote").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const owed = list.filter((b) => b.status === "delivered" && balanceOf(b, totalOf(b)).balance > 0)
  const done = list.filter((b) => b.status === "delivered" || b.status === "cancelled").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const q = normalizeSearch(query)
  const match = (b: Booking) => !q || normalizeSearch(`${bookingLabel(b)} ${b.customer.phone} ${b.items.map((i) => i.name).join(" ")}`).includes(q)
  const held = open.reduce((s, b) => s + depositsHeld(b), 0)
  const toDeliver = open.reduce((s, b) => s + totalOf(b), 0)
  const owedTotal = owed.reduce((s, b) => s + balanceOf(b, totalOf(b)).balance, 0)
  const dueToday = open.filter((b) => b.dueDate <= today).length
  const fromDays = bookingMoney(getSalesImports(businessId))

  const start = (quote = false) => {
    const options = channelOptions(channels)
    const channel = (options.find((c) => !isTableChannel(c.id)) ?? options[0]).id
    setFresh({ ...newBooking({ id: uuidv4(), number: nextBookingNumber(list), dueDate: "", channel }), ...(quote ? { status: "quote" as const, validUntil: daysBefore(today, -15) } : {}) })
  }

  const row = (b: Booking) => {
    const total = totalOf(b)
    const state = paymentState(b, total)
    const { balance } = balanceOf(b, total)
    const facts = [
      view !== "open" && b.dueDate ? formatDate(b.dueDate) : null,
      b.guests ? `${b.guests} ${t("bk_guests").toLowerCase()}` : null,
      channelLabel(b.channel, tk, channels),
      b.sale && b.status !== "delivered" ? t("bk_half_delivered") : null,
    ].filter(Boolean)
    return (
      <li
        key={b.id}
        {...openOnActivate(() => setOpenId(b.id))}
        className="flex cursor-pointer items-start justify-between gap-3 py-3 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {b.dueTime && view === "open" && <span className="font-semibold tabular-nums">{b.dueTime}</span>}
            <span className="min-w-0 break-words font-medium">{bookingLabel(b)}</span>
            <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", STATUS_TONE[b.status])}>{tk(`bk_status_${b.status}`)}</span>
            {isExpiredQuote(b, today) && <span className="text-xs font-medium text-warning">{t("bk_quote_expired")}</span>}
          </p>
          <p className="line-clamp-2 text-sm text-muted-foreground">{b.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
          <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-semibold tabular-nums">{formatCurrency(total)}</p>
          {b.status !== "cancelled" && b.status !== "quote" && (
            <p className={cn("text-xs tabular-nums", state === "paid" ? "text-success" : "text-muted-foreground")}>
              {state === "paid" ? t("bk_state_paid") : t("bk_owes_n").replace("{n}", formatCurrency(balance))}
            </p>
          )}
        </div>
      </li>
    )
  }

  const actionsFor = (b: Booking): DetailAction[] => {
    const next = nextStatus(b.status)
    const { balance } = balanceOf(b, totalOf(b))
    const live = isOpenBooking(b)
    const out: DetailAction[] = []
    if (b.status === "quote") {
      if (canOrder) out.push({ key: "accept", label: t("bk_quote_accept"), icon: Check, primary: true, closeOnClick: false, disabled: saving, onClick: () => void onAdvance(b) })
      if (canReceipts) out.push({ key: "pdf", label: t("bk_quote_pdf"), icon: FileText, onClick: () => print(b) })
      if (canOrder) out.push({ key: "edit", label: t("common_edit"), icon: Pencil, onClick: () => setSheet({ kind: "edit", id: b.id }) })
    }
    const copy: DetailAction = {
      key: "copy",
      label: t("bk_duplicate"),
      icon: Copy,
      onClick: () => setFresh({ ...duplicateBooking(b, { id: uuidv4(), number: nextBookingNumber(list), itemId: uuidv4 }), validUntil: daysBefore(today, -15) }),
    }
    const deliver: DetailAction = {
      key: "deliver",
      label: t("bk_deliver"),
      icon: CheckCheck,
      primary: b.status === "ready" || !!b.sale,
      onClick: () => (b.sale ? void onDeliver(b, { payments: [], tip: 0 }) : setSheet({ kind: "deliver", id: b.id })),
    }
    if (live && canCharge && deliver.primary) out.push(deliver)
    if (live && canOrder && !b.sale && next && next !== "delivered") {
      out.push({ key: "next", label: tk(`bk_to_${next}`), icon: ArrowRight, primary: true, closeOnClick: false, disabled: saving, onClick: () => void onAdvance(b) })
    }
    if (live && canCharge && !b.sale && balance > 0) out.push({ key: "pay", label: t("bk_deposit_add"), icon: Wallet, onClick: () => setSheet({ kind: "pay", id: b.id }) })
    if (b.status === "delivered" && canCharge && balance > 0) {
      out.push({ key: "collect", label: t("bk_collect"), icon: Wallet, primary: true, onClick: () => setSheet({ kind: "pay", id: b.id }) })
    }
    if (live && canCharge && !deliver.primary) out.push(deliver)
    if (live && canOrder && !b.sale) out.push({ key: "edit", label: t("common_edit"), icon: Pencil, onClick: () => setSheet({ kind: "edit", id: b.id }) })
    if (b.status === "cancelled" && canCharge && keptMissing(b)) out.push({ key: "kept", label: t("bk_kept_retry"), icon: Wallet, primary: true, onClick: () => void registerKept(b) })
    if (b.status === "delivered" && canReceipts) out.push({ key: "receipt", label: t("bk_receipt_invoice"), icon: FileText, onClick: () => showReceipt(b) })
    if (canMep && toProduce(b)) out.push({ key: "mep", label: t("bk_open_mep"), icon: ClipboardList, onClick: () => router.push(`/mep?business=${businessId}&menu=${BOOKING_MENU_PREFIX}${b.dueDate}`) })
    if (live && canReceipts) out.push({ key: "print", label: t("bk_print"), icon: Printer, onClick: () => print(b) })
    if (canOrder) out.push(copy)
    return out
  }

  const marginOf = (b: Booking) =>
    seesCosts && b.items.length > 0 ? <BookingMarginLine booking={b} recipes={recipes} menus={menus} taxOf={taxOf(b)} channel={ruleFor(channels, b.channel)} /> : null
  const days = bookingsByDay(open.filter(match), today)
  const flat = (view === "owed" ? owed : view === "quotes" ? quotes : done).filter(match)
  const openedTotal = opened ? totalOf(opened) : 0
  const dayTitle = (day: string) => (day === today ? t("bk_today") : day === daysBefore(today, -1) ? t("bk_tomorrow") : formatWeekdayDate(day, language))
  const views: [View, number][] = [["open", open.length], ["quotes", quotes.length], ["owed", owed.length], ["done", 0]]

  return (
    <div className="space-y-4" data-tour="salon-bookings">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("bk_tab")}>
          {views.map(([v, n]) => (
            <Button key={v} size="sm" variant={view === v ? "selected" : "outline"} aria-pressed={view === v} onClick={() => setView(v)}>
              {tk(`bk_view_${v}`)}
              {n > 0 ? ` (${n})` : ""}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setCustomersOpen(true)}>
            <Users className="h-4 w-4" />
            {t("bk_customers")}
          </Button>
          {canOrder && (
            <>
            <Button variant="outline" onClick={() => start(true)}>
              <FileText className="h-4 w-4" />
              {t("bk_quote_new")}
            </Button>
            <Button onClick={() => start()} className="flex-1 sm:flex-none">
              <Plus className="h-4 w-4" />
              {t("bk_new")}
            </Button>
            </>
          )}
        </div>
      </div>

      {list.length > 0 && (
        <StatStrip>
          <StatStripItem value={dueToday} label={t("bk_kpi_today")} />
          <StatStripItem value={<StatAmount value={formatCurrency(toDeliver)} />} label={t("bk_kpi_open")} />
          <StatStripItem
            value={<StatAmount value={formatCurrency(held)} />}
            label={t("bk_kpi_held")}
            help={
              <CalcHelp
                title={t("bk_kpi_held")}
                intro={t("bk_held_intro")}
                steps={[
                  {
                    label: t("bk_kpi_held"),
                    formula: `${formatCurrency(fromDays.received)} − ${formatCurrency(fromDays.refunded)} − ${formatCurrency(fromDays.applied)} = ${formatCurrency(fromDays.held)}`,
                    note: t("bk_held_note"),
                  },
                ]}
              />
            }
          />
          <StatStripItem value={<StatAmount value={formatCurrency(owedTotal)} />} label={t("bk_kpi_owed")} />
        </StatStrip>
      )}
      {list.length > 5 && <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("bk_find")} aria-label={t("bk_find")} />}

      {view === "open" && canBuy && list.some(toProduce) && (
        <Button variant="outline" asChild className="w-full sm:w-auto">
          <Link href={`/business/${businessId}/ordenes-compra?bookings=1`}>
            <ShoppingCart className="h-4 w-4" />
            {t("bk_buy_missing")}
          </Link>
        </Button>
      )}

      {view === "open" && days.length > 0 &&
        days.map((g) => (
          <section key={g.day}>
            <h2 className={cn("border-b border-border pb-1 text-sm font-semibold first-letter:uppercase", g.late && "text-destructive")}>
              {dayTitle(g.day)}
              {g.late && ` · ${t("bk_late")}`}
            </h2>
            <ul className="divide-y divide-border">{g.bookings.map(row)}</ul>
          </section>
        ))}
      {view === "open" && days.length === 0 && (
        <Card>
          <CardContent className="space-y-2 py-12 text-center">
            <p className="font-medium">{t(q ? "bk_no_results" : "bk_empty_title")}</p>
            {!q && <p className="mx-auto max-w-md text-sm text-muted-foreground">{t("bk_empty_desc")}</p>}
          </CardContent>
        </Card>
      )}
      {view !== "open" && flat.length > 0 && <ul className="divide-y divide-border border-y border-border">{flat.slice(0, 200).map(row)}</ul>}
      {view !== "open" && flat.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">{t(q ? "bk_no_results" : view === "owed" ? "bk_none_owed" : view === "quotes" ? "bk_none_quotes" : "bk_none_done")}</CardContent>
        </Card>
      )}

      {opened && (
        <DetailPanel
          open
          onOpenChange={(o) => !o && setOpenId(null)}
          title={bookingLabel(opened)}
          badges={[
            { label: tk(`bk_status_${opened.status}`), tone: "accent" },
            ...(isExpiredQuote(opened, today) ? [{ label: t("bk_quote_expired") }] : []),
            ...(opened.status !== "cancelled" && opened.status !== "quote" ? [{ label: tk(`bk_state_${paymentState(opened, openedTotal)}`) }] : []),
          ]}
          stats={[
            { label: t(opened.kind === "event" ? "bk_kind_event" : "bk_delivery"), value: <span className="block whitespace-normal text-sm leading-tight">{[opened.dueDate && formatDate(opened.dueDate), opened.dueTime].filter(Boolean).join(" · ") || "—"}</span> },
            { label: t("ventas_ticket_total"), value: formatCurrency(openedTotal) },
            ...(opened.status === "quote"
              ? [{ label: t("bk_valid_until"), value: opened.validUntil ? formatDate(opened.validUntil) : "—" }]
              : [{ label: t("bk_paid"), value: formatCurrency(balanceOf(opened, openedTotal).paid) }]),
            opened.status === "quote"
              ? { label: t("bk_pay_deposit"), value: formatCurrency(depositAsked(opened, openedTotal)) }
              : opened.status === "cancelled"
              ? { label: t("bk_kept"), value: formatCurrency(opened.cancelled?.kept ?? 0) }
              : { label: t("bk_balance"), value: formatCurrency(balanceOf(opened, openedTotal).balance) },
          ]}
          actions={actionsFor(opened)}
          danger={
            opened.status === "quote" && canOrder
              ? { key: "reject", label: t("bk_quote_reject"), icon: Ban, onClick: () => void onCancel(opened, null) }
              : isOpenBooking(opened) && !opened.sale && canVoid
              ? { key: "cancel", label: t("bk_cancel"), icon: Ban, onClick: () => setSheet({ kind: "cancel", id: opened.id }) }
              : opened.status === "cancelled" && canVoid && !keptMissing(opened)
                ? { key: "delete", label: t("common_delete"), icon: Trash2, onClick: () => void onDelete(opened) }
                : undefined
          }
        >
          <BookingFacts booking={opened} />
          {opened.status !== "cancelled" && opened.status !== "delivered" && marginOf(opened)}
        </DetailPanel>
      )}

      <BookingEditor
        initial={fresh ?? (sheet?.kind === "edit" ? target : null)}
        isNew={!!fresh}
        onClose={() => {
          setFresh(null)
          setSheet(null)
        }}
        onSave={(b, d) => void onSave(b, d)}
        customers={customers}
        sellables={sellables}
        priceOf={priceOf}
        totalOf={totalOf}
        channels={channels}
        saving={saving}
        canCharge={canCharge}
        canDiscount={canDiscount}
        margin={marginOf}
      />
      {sheet?.kind === "pay" && target && (
        <BookingPaymentDialog
          label={bookingLabel(target)}
          balance={balanceOf(target, totalOf(target)).balance}
          collection={target.status === "delivered"}
          saving={saving}
          onClose={() => setSheet(null)}
          onConfirm={(p) => void onPay(target, target.status === "delivered" ? "collection" : "deposit", p)}
        />
      )}
      {sheet?.kind === "deliver" && target && (
        <DeliverDialog
          label={bookingLabel(target)}
          total={totalOf(target, today)}
          paid={balanceOf(target, totalOf(target, today)).paid}
          saving={saving}
          onClose={() => setSheet(null)}
          onConfirm={(o) => void onDeliver(target, o)}
        />
      )}
      {sheet?.kind === "cancel" && target && (
        <CancelBookingDialog label={bookingLabel(target)} held={depositsHeld(target)} canRefund={canCharge} saving={saving} onClose={() => setSheet(null)} onConfirm={(r) => void onCancel(target, r)} />
      )}
      <CustomersDialog
        open={customersOpen}
        onClose={() => setCustomersOpen(false)}
        customers={customers}
        bookings={list}
        totalOf={totalOf}
        saving={saving}
        onSave={(c) => changeCustomer(() => saveCustomer(c, businessId), (prev) => [...prev.filter((x) => x.id !== c.id), c].sort(byName))}
        onDelete={async (c) =>
          (await confirm(t("bk_customer_delete_confirm").replace("{name}", c.name), { confirmLabel: t("common_delete") })) &&
          changeCustomer(() => deleteCustomer(c.id, businessId), (prev) => prev.filter((x) => x.id !== c.id))
        }
      />
      {confirmDialog}
    </div>
  )

  async function changeCustomer(write: () => Promise<void>, apply: (prev: Customer[]) => Customer[]): Promise<boolean> {
    setSaving(true)
    try {
      await write()
      setCustomers(apply)
      return true
    } catch (error) {
      console.error("[encargos] cliente:", error)
      toast({ title: t("pos_save_error"), variant: "destructive" })
      return false
    } finally {
      setSaving(false)
    }
  }
}

/** Lo que pidió, lo que pagó y cómo ubicar al cliente. */
function BookingFacts({ booking: b }: { booking: Booking }) {
  const { t } = useLanguage()
  const tk = t as (k: string) => string
  const contact = b.customer.phone || b.customer.email || b.address || b.notes
  return (
    <div className="space-y-4 pb-4 text-sm">
      <ul className="divide-y divide-border border-y border-border">
        {b.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3 py-2">
            <span className="min-w-0 break-words">
              <span className="tabular-nums">{i.quantity} ×</span> {i.name}
              {i.note && <span className="block text-xs italic text-muted-foreground">«{i.note}»</span>}
            </span>
            <span className="shrink-0 tabular-nums">{formatCurrency(i.quantity * i.unitPrice)}</span>
          </li>
        ))}
        {b.discount > 0 && (
          <li className="flex justify-between gap-3 py-2 text-muted-foreground">
            <span>{t("ventas_discount_label")}</span>
            <span className="tabular-nums">− {formatCurrency(b.discount)}</span>
          </li>
        )}
      </ul>
      {b.payments.length > 0 && (
        <div>
          <p className="pb-1 text-xs text-muted-foreground">{t("bk_payments")}</p>
          <ul className="space-y-1">
            {b.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span className="min-w-0">{[formatDate(p.day), tk(`bk_pay_${p.kind}`), tk(`ventas_payment_${p.method}`)].join(" · ")}</span>
                <span className="shrink-0 tabular-nums">
                  {p.kind === "refund" ? "− " : ""}
                  {formatCurrency(p.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {contact && (
        <div className="space-y-1 break-words text-muted-foreground">
          {b.customer.phone && (
            <p>
              <a className="text-primary underline-offset-2 hover:underline" href={`tel:${b.customer.phone.replace(/[^\d+]/g, "")}`}>
                {b.customer.phone}
              </a>
            </p>
          )}
          {b.customer.email && <p>{b.customer.email}</p>}
          {b.address && <p>{b.address}</p>}
          {b.notes && <p className="whitespace-pre-wrap">{b.notes}</p>}
        </div>
      )}
    </div>
  )
}
