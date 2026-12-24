"use client"

import { useEffect, useMemo, useState } from "react"
import { applyTax, invoiceTotals, respecTax, taxSpecFor, taxSpecForCategory, type TaxSpec } from "@/lib/tax"
import { useTaxProfile } from "@/lib/storage/tax-profile"
import { v4 as uuidv4 } from "uuid"
import { FileMinus2, Landmark, Plus, Receipt, Search, Trash2, Pencil, Download, Info, CheckCircle2, Ban, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { StatStrip, StatStripItem } from "@/components/stat-strip"
import { StatAmount } from "@/components/stat-amount"
import { Input } from "@/components/ui/input"
import { DateField } from "@/components/ui/date-field"
import { Label } from "@/components/ui/label"
import { NumericInput } from "@/components/ui/numeric-input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { logActivity } from "@/lib/services/activity-log"
import { formatCurrency } from "@/lib/currency"
import { useFeatureAccess, getAccessBlockReason } from "@/lib/plan-access"
import { hasPdfAccess, usePdfAccess } from "@/lib/plan-access" // PDF por tipo (docs/303)
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { getBusinessById } from "@/lib/storage/businesses"
import { ensureSellablesLoaded, getSellableRecipes } from "@/lib/storage/products"
import { getMenus, ensureMenusLoaded, getMenuUnitPriceAndCost } from "@/lib/menus"
import {
  useInvoices,
  ensureInvoicesLoaded,
  addInvoice,
  updateInvoice,
  deleteInvoice,
  getNextInvoiceNumber,
} from "@/lib/storage/invoices"
import { downloadInvoicePDF } from "@/lib/pdf/invoice-pdf-generator"
import { addSalesImport, updateSalesImport, deleteSalesImport } from "@/lib/storage/sales-imports"
import type { Invoice, InvoiceFiscal, InvoiceLineItem } from "@/types/invoice"
import type { Recipe } from "@/types/recipe"
import type { Menu } from "@/lib/types/menus"
import type { TranslationKey } from "@/lib/i18n/translations"
import type { SalesImport, SalesImportLine } from "@/types/sales-import"
import { formatDate, toIsoDate } from "@/lib/date-format"
import { DetailPanel, openOnActivate } from "@/components/detail-panel"
import { ActionHint } from "@/components/action-hint"
import { CalcHelp } from "@/components/calc-help"
import { CreditNoteDialog } from "@/components/invoices/credit-note-dialog"
import { FISCAL_STATUS_LABEL, OfficialInvoiceDialog } from "@/components/invoices/official-invoice-dialog"
import { creditableQuantities, creditSalesImport, creditsOf, invoicedAmount, hasOfficialInvoice, isCredit, isLocked } from "@/lib/invoice-credit"
import { fiscalCountry } from "@/lib/fiscal-countries"
import { commercialRecordsCsv, prepareExternalReference } from "@/lib/fiscal-adapter"

const NONE_VALUE = "__none__"

// Fecha local, no UTC (docs/187): en Honduras, después de las 6 p. m. el UTC ya es mañana.
function todayIso(): string {
  return toIsoDate(new Date())
}

interface DraftItem {
  id: string
  description: string
  quantity: string
  unitPrice: string
  sourceId?: string | null
  /** Impuesto de la línea, con perfil fiscal (docs/435). */
  tax?: TaxSpec
}

const MIXED_TAX = "__mixed__"

function emptyDraftItem(): DraftItem {
  return { id: uuidv4(), description: "", quantity: "1", unitPrice: "0" }
}

// Facturación a clientes — antes su propia página (`app/facturas/page.tsx`), movida
// acá como pestaña de /ventas (pedido explícito del dueño del proyecto: "creo que lo
// de invoice debería estar en lo de ventas, creo que eso tendría más sentido" — ambas
// son formas de registrar una venta real, así que comparten módulo). El gating por
// plan queda intacto (Home Cook+, `useFeatureAccess("invoices")`), pero ahora es
// interno a esta pestaña en vez de bloquear la página completa — así una cuenta con
// "invoices" pero sin "manual_sales"/"stats_finance" (Home Cook puro) puede seguir
// entrando a /ventas y usando Facturas, aunque las otras pestañas le queden bloqueadas.
export function FacturasPanel({ businessId }: { businessId: string }) {
  const { t } = useLanguage()
  const { toast } = useToast()
  const { user } = useAuth()
  const canAccessInvoices = useFeatureAccess("invoices")
  // PDF de la factura: nivel «Para compartir» o más en Equipo (docs/216).
  const canDownloadPdf = usePdfAccess("invoice", "export")
  const canExportAccounting = usePdfAccess("invoice", "admin")

  const invoices = useInvoices(businessId)
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [menus, setMenus] = useState<Menu[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null)
  const [invoiceToDelete, setInvoiceToDelete] = useState<Invoice | null>(null)
  // Anular (docs/305): la factura queda con su número, marcada «Anulada», y deja de contar como venta.
  const [invoiceToVoid, setInvoiceToVoid] = useState<Invoice | null>(null)
  // Panel de acciones de una factura (docs/219): tocar la fila lo abre.
  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null)
  // Nota de crédito y factura oficial (docs/449).
  const [invoiceToCredit, setInvoiceToCredit] = useState<Invoice | null>(null)
  const [invoiceToFile, setInvoiceToFile] = useState<Invoice | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Draft del diálogo
  const [draftNumber, setDraftNumber] = useState("")
  const [draftIssueDate, setDraftIssueDate] = useState(todayIso)
  const [draftClientName, setDraftClientName] = useState("")
  const [draftClientTaxId, setDraftClientTaxId] = useState("")
  const [draftClientEmail, setDraftClientEmail] = useState("")
  const [draftClientAddress, setDraftClientAddress] = useState("")
  const [draftItems, setDraftItems] = useState<DraftItem[]>([emptyDraftItem()])
  const [draftTaxPercent, setDraftTaxPercent] = useState("0")
  const [draftNotes, setDraftNotes] = useState("")
  const [draftError, setDraftError] = useState<string | null>(null)

  useEffect(() => {
    ensureInvoicesLoaded(businessId)
    Promise.all([ensureSellablesLoaded(businessId), ensureMenusLoaded(businessId)]).then(() => {
      setRecipes(getSellableRecipes(businessId))
      setMenus(getMenus(businessId))
    })
  }, [businessId])

  const sourceOptions = useMemo(
    () => [
      ...recipes.map((r) => ({ id: `recipe:${r.id}`, name: r.name, recipe: r, menu: undefined, price: r.unitPrice || 0 })),
      // El mismo precio del menú que cobran el POS y el registro manual (con «elige uno», docs/314).
      ...menus.map((m) => ({ id: `menu:${m.id}`, name: m.name, recipe: undefined, menu: m, price: getMenuUnitPriceAndCost(m, recipes).price })),
    ],
    [recipes, menus],
  )

  const filteredInvoices = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    const sorted = [...invoices].sort((a, b) => b.number.localeCompare(a.number))
    if (!term) return sorted
    return sorted.filter(
      (inv) => inv.clientName.toLowerCase().includes(term) || inv.number.toLowerCase().includes(term),
    )
  }, [invoices, searchTerm])

  // Las anuladas no suman (docs/305) y las notas de crédito restan (docs/449).
  const totalInvoiced = useMemo(
    () => invoices.reduce((sum, inv) => sum + invoicedAmount(inv), 0),
    [invoices],
  )

  const resetDraft = () => {
    setDraftNumber(getNextInvoiceNumber(businessId))
    setDraftIssueDate(todayIso())
    setDraftClientName("")
    setDraftClientTaxId("")
    setDraftClientEmail("")
    setDraftClientAddress("")
    setDraftItems([emptyDraftItem()])
    setDraftTaxPercent("0")
    setDraftNotes("")
    setDraftError(null)
  }

  const openNewDialog = () => {
    setEditingInvoice(null)
    resetDraft()
    setIsDialogOpen(true)
  }

  const openEditDialog = (invoice: Invoice) => {
    setEditingInvoice(invoice)
    setDraftNumber(invoice.number)
    setDraftIssueDate(invoice.issueDate.slice(0, 10))
    setDraftClientName(invoice.clientName)
    setDraftClientTaxId(invoice.clientTaxId || "")
    setDraftClientEmail(invoice.clientEmail || "")
    setDraftClientAddress(invoice.clientAddress || "")
    setDraftItems(
      invoice.items.length
        ? invoice.items.map((item) => ({
            id: item.id,
            description: item.description,
            quantity: String(item.quantity),
            unitPrice: item.unitPrice.toFixed(2),
            sourceId: item.sourceId,
            tax: item.tax,
          }))
        : [emptyDraftItem()],
    )
    setDraftTaxPercent(String(invoice.taxPercent))
    setDraftNotes(invoice.notes || "")
    setDraftError(null)
    setIsDialogOpen(true)
  }

  const updateDraftItem = (id: string, patch: Partial<DraftItem>) => {
    setDraftItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const addDraftItem = () => setDraftItems((prev) => [...prev, emptyDraftItem()])

  const removeDraftItem = (id: string) => {
    setDraftItems((prev) => (prev.length > 1 ? prev.filter((item) => item.id !== id) : prev))
  }

  const applySourceToItem = (itemId: string, sourceId: string) => {
    if (sourceId === NONE_VALUE) {
      updateDraftItem(itemId, { sourceId: null })
      return
    }
    const source = sourceOptions.find((s) => s.id === sourceId)
    if (!source) return
    if (taxMode) {
      updateDraftItem(itemId, {
        description: source.name,
        unitPrice: source.price > 0 ? source.price.toFixed(2) : "0",
        sourceId,
        tax: taxSpecFor(source, recipes, taxProfile, draftIssueDate),
      })
      return
    }
    // Sin perfil: precio SIN impuesto (docs/187), porque la factura lo suma encima. Si la tasa
    // está en 0 se llena con la de la receta: antes salía sin impuesto y por menos (docs/435).
    const spec = taxSpecFor(source, recipes, null, draftIssueDate)
    const net = applyTax(source.price, spec).net
    updateDraftItem(itemId, { description: source.name, unitPrice: net > 0 ? net.toFixed(2) : "0", sourceId })
    if (spec.parts.length === 1 && spec.parts[0].percent > 0 && !(Number.parseFloat(draftTaxPercent) > 0)) setDraftTaxPercent(String(spec.parts[0].percent))
  }

  // ── Impuesto por línea (docs/435) ──
  // Con perfil fiscal, cada línea lleva su categoría y el precio se escribe como en la carta.
  // Una factura ya emitida conserva la forma en que se hizo. Sin perfil: una tasa encima.
  const taxProfile = useTaxProfile(businessId)
  const taxMode = editingInvoice ? !!editingInvoice.taxBreakdown : !!taxProfile
  const savedItemIds = new Set(editingInvoice?.items.map((i) => i.id))
  const itemTax = (item: DraftItem): TaxSpec => {
    if (item.tax) return taxProfile && !savedItemIds.has(item.id) ? respecTax(item.tax, taxProfile, draftIssueDate) : item.tax
    return taxProfile ? taxSpecForCategory(taxProfile, null, draftIssueDate) : { parts: [] }
  }
  const taxedTotals = invoiceTotals(
    draftItems.map((item) => ({ amount: (Number.parseFloat(item.quantity) || 0) * (Number.parseFloat(item.unitPrice) || 0), tax: itemTax(item) })),
    editingInvoice?.discount ?? 0,
  )

  const draftTotals = useMemo(() => {
    const subtotal = draftItems.reduce((sum, item) => {
      const qty = Number.parseFloat(item.quantity)
      const price = Number.parseFloat(item.unitPrice)
      if (!Number.isFinite(qty) || !Number.isFinite(price)) return sum
      return sum + qty * price
    }, 0)
    const taxPercent = Number.parseFloat(draftTaxPercent) || 0
    const discount = Math.min(editingInvoice?.discount ?? 0, subtotal)
    const taxAmount = (subtotal - discount) * (taxPercent / 100)
    return { subtotal, discount, taxPercent, taxAmount, total: subtotal - discount + taxAmount }
  }, [draftItems, draftTaxPercent, editingInvoice])

  // Una factura ES una venta — pedido explícito del dueño del proyecto tras el
  // análisis de docs/123 (Fase 1): sin esto, facturar un catering quedaba invisible
  // para Estadísticas → Finanzas/Menu Engineering/food cost real vs. teórico, porque
  // esos paneles solo leen de sales_imports, nunca de invoices. id determinístico
  // ("invoice_" + id de la factura) para que editar/borrar la factura actualice/borre
  // la MISMA fila de venta en vez de ir acumulando duplicados. totalRevenue usa el
  // SUBTOTAL, nunca el total con impuesto — el impuesto es plata del cliente para el
  // fisco, no ingreso real del negocio, y mezclarlo infla el food cost % de mentira.
  const buildSalesImportFromInvoice = (invoice: Invoice): SalesImport => {
    const invoiceIsoDate = new Date(`${invoice.issueDate}T00:00:00`).toISOString()
    // Con impuesto por línea (docs/435), la venta es el neto y guarda su impuesto.
    const taxed = invoice.taxBreakdown ? invoiceTotals(invoice.items, invoice.discount) : null
    const lines: SalesImportLine[] = invoice.items.map((item, index) => {
      const recipeId = item.sourceId?.startsWith("recipe:") ? item.sourceId.slice("recipe:".length) : null
      const menuId = item.sourceId?.startsWith("menu:") ? item.sourceId.slice("menu:".length) : null
      const recipe = recipeId ? recipes.find((r) => r.id === recipeId) : undefined
      const menu = menuId ? menus.find((m) => m.id === menuId) : undefined
      const unitCost = recipe
        ? recipe.costPerServing || 0
        : menu
          ? getMenuUnitPriceAndCost(menu, recipes)?.cost || 0
          : 0
      return {
        id: item.id,
        rawDishName: item.description,
        recipeId,
        menuId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        revenue: taxed ? taxed.lines[index].net : item.amount,
        theoreticalCost: item.quantity * unitCost,
        date: invoiceIsoDate,
        ...(taxed ? { netOfTax: true, tax: taxed.lines[index].stored } : {}),
      }
    })
    const isoDate = invoiceIsoDate
    return {
      id: `invoice_${invoice.id}`,
      businessId,
      fileName: `${t("facturas_header_title")} #${invoice.number} — ${invoice.clientName}`,
      importedAt: invoice.metadata.createdAt,
      periodStart: isoDate,
      periodEnd: isoDate,
      totalRevenue: taxed ? taxed.net : invoice.subtotal,
      totalTheoreticalCost: lines.reduce((sum, l) => sum + l.theoreticalCost, 0),
      lineCount: lines.length,
      unmatchedDishNames: lines.filter((l) => !l.recipeId && !l.menuId).map((l) => l.rawDishName),
      lines,
      source: "invoice",
      invoiceId: invoice.id,
    }
  }

  const syncSalesImportForInvoice = async (invoice: Invoice, isNew: boolean) => {
    try {
      const salesImport = buildSalesImportFromInvoice(invoice)
      if (isNew) {
        await addSalesImport(salesImport, businessId)
      } else {
        await updateSalesImport(salesImport, businessId)
      }
    } catch (error) {
      // Best-effort: nunca debe deshacer o bloquear el guardado de la factura, que ya
      // se confirmó. Un miembro de equipo con "invoices" pero sin "stats_finance"
      // puede caer acá (RLS de sales_imports, ver 0011_team_write_access.sql) — la
      // factura igual queda guardada, solo no se refleja en Finanzas hasta que el
      // dueño la abra y la vuelva a guardar.
      console.error("[Facturas] Error sincronizando la venta en Estadísticas:", error)
    }
  }

  const handleSave = async () => {
    setDraftError(null)
    if (!draftClientName.trim()) {
      setDraftError(t("facturas_validation_client_name"))
      return
    }
    const items: InvoiceLineItem[] = draftItems
      .map((item): InvoiceLineItem | null => {
        const quantity = Number.parseFloat(item.quantity)
        const unitPrice = Number.parseFloat(item.unitPrice)
        if (!item.description.trim() || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
          return null
        }
        return {
          id: item.id,
          description: item.description.trim(),
          quantity,
          unitPrice,
          amount: quantity * unitPrice,
          sourceId: item.sourceId,
          ...(taxMode ? { tax: itemTax(item) } : {}),
        }
      })
      .filter((item): item is InvoiceLineItem => item !== null)

    if (items.length === 0) {
      setDraftError(t("facturas_validation_items"))
      return
    }

    const taxed = taxMode ? invoiceTotals(items, editingInvoice?.discount ?? 0) : null
    const subtotal = taxed ? taxed.subtotal : items.reduce((sum, item) => sum + item.amount, 0)
    const taxPercent = taxed ? 0 : Number.parseFloat(draftTaxPercent) || 0
    // Factura del cobro del POS (docs/302): conserva su descuento y su cuenta.
    const discount = Math.min(editingInvoice?.discount ?? 0, subtotal)
    const taxAmount = taxed ? taxed.taxAmount : (subtotal - discount) * (taxPercent / 100)

    const now = new Date().toISOString()
    const invoice: Invoice = {
      id: editingInvoice?.id || uuidv4(),
      businessId,
      number: draftNumber.trim() || getNextInvoiceNumber(businessId),
      status: editingInvoice?.status || "issued",
      issueDate: draftIssueDate,
      clientName: draftClientName.trim(),
      clientTaxId: draftClientTaxId.trim() || undefined,
      clientEmail: draftClientEmail.trim() || undefined,
      clientAddress: draftClientAddress.trim() || undefined,
      items,
      taxPercent,
      notes: draftNotes.trim() || undefined,
      subtotal,
      taxAmount,
      total: taxed ? taxed.total : subtotal - discount + taxAmount,
      ...(taxed ? { taxBreakdown: taxed.breakdown } : {}),
      ...(discount > 0 ? { discount } : {}),
      ...(editingInvoice?.posTicketId ? { posTicketId: editingInvoice.posTicketId } : {}),
      metadata: {
        createdAt: editingInvoice?.metadata.createdAt || now,
        updatedAt: now,
        version: (editingInvoice?.metadata.version || 0) + 1,
      },
    }

    setIsSaving(true)
    try {
      if (editingInvoice) {
        await updateInvoice(businessId, editingInvoice.id, invoice)
      } else {
        await addInvoice(businessId, invoice)
      }
      // La factura del POS no se vuelve a sumar como venta: ya quedó al cobrar (docs/302).
      if (!invoice.posTicketId) await syncSalesImportForInvoice(invoice, !editingInvoice)
      // Una factura cuenta como venta (docs/124): se registra como tal para que el correo de
      // "primera venta" (cron de activación) y los recordatorios la vean (docs/137).
      if (user && !editingInvoice) {
        logActivity({
          user,
          businessId: businessId && businessId !== "main" ? businessId : null,
          module: "estadisticas",
          action: "imported",
          metadata: { source: "invoice" },
        })
      }
      toast({ title: t("facturas_toast_saved_title"), description: t("facturas_toast_saved_desc") })
      setIsDialogOpen(false)
    } catch (error) {
      console.error("[Facturas] Error guardando factura:", error)
      toast({
        title: t("facturas_toast_error_title"),
        description: t("facturas_toast_error_desc"),
        variant: "destructive",
      })
    } finally {
      setIsSaving(false)
    }
  }

  const saveCredit = async (credit: Invoice) => {
    setIsSaving(true)
    try {
      await addInvoice(businessId, credit)
      try {
        await addSalesImport(creditSalesImport(credit, businessId, t("credit_title")), businessId)
      } catch (error) {
        console.error("[Facturas] Error restando la nota de crédito de las ventas:", error)
      }
      toast({ title: t("credit_done").replace("{n}", credit.number) })
      setInvoiceToCredit(null)
      setDetailInvoice(null)
    } catch (error) {
      console.error("[Facturas] Error guardando la nota de crédito:", error)
      toast({ title: t("facturas_toast_error_title"), description: t("facturas_toast_error_desc"), variant: "destructive" })
    } finally {
      setIsSaving(false)
    }
  }

  const saveFiscal = async (invoice: Invoice, fiscal: InvoiceFiscal) => {
    const prepared = prepareExternalReference(taxProfile?.country, fiscal, invoice.fiscal)
    if (!prepared) return
    fiscal = prepared
    setIsSaving(true)
    const updated: Invoice = { ...invoice, fiscal, metadata: { ...invoice.metadata, updatedAt: new Date().toISOString(), version: invoice.metadata.version + 1 } }
    try {
      await updateInvoice(businessId, invoice.id, updated)
      setDetailInvoice((current) => (current?.id === invoice.id ? updated : current))
      setInvoiceToFile(null)
      toast({ title: t("facturas_toast_saved_title") })
    } catch (error) {
      console.error("[Facturas] Error guardando la factura oficial:", error)
      toast({ title: t("facturas_toast_error_title"), description: t("facturas_toast_error_desc"), variant: "destructive" })
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!invoiceToDelete) return
    await deleteInvoice(businessId, invoiceToDelete.id)
    try {
      await deleteSalesImport(`invoice_${invoiceToDelete.id}`, businessId)
    } catch (error) {
      console.error("[Facturas] Error borrando la venta vinculada en Estadísticas:", error)
    }
    toast({ title: t("facturas_toast_deleted_title") })
    setInvoiceToDelete(null)
  }

  // Estado de cobro y anulación (docs/305). La venta se reconoce al emitir la factura; «Pagada»
  // solo dice que ya se cobró. Anular quita la venta espejo (y su consumo de inventario), salvo
  // en una factura del POS: ahí la venta es la cuenta cobrada, no la factura.
  const setInvoiceStatus = async (invoice: Invoice, status: Invoice["status"]) => {
    const updated: Invoice = {
      ...invoice,
      status,
      metadata: { ...invoice.metadata, updatedAt: new Date().toISOString(), version: invoice.metadata.version + 1 },
    }
    try {
      await updateInvoice(businessId, invoice.id, updated)
      if (status === "void" && !invoice.posTicketId) {
        try {
          await deleteSalesImport(`invoice_${invoice.id}`, businessId)
        } catch (error) {
          console.error("[Facturas] Error quitando la venta de la factura anulada:", error)
        }
      }
      setDetailInvoice((current) => (current?.id === invoice.id ? updated : current))
      toast({
        title:
          status === "void"
            ? t("facturas_toast_voided")
            : status === "paid"
              ? t("facturas_toast_paid")
              : t("facturas_toast_unpaid"),
      })
    } catch (error) {
      console.error("[Facturas] Error cambiando el estado:", error)
      toast({ title: t("facturas_toast_error_title"), description: t("facturas_toast_error_desc"), variant: "destructive" })
    }
  }

  const handleDownload = (invoice: Invoice) => {
    const business = getBusinessById(businessId)
    downloadInvoicePDF(invoice, { businessName: business?.name, businessLogo: business?.logo, businessId })
  }

  const country = fiscalCountry(taxProfile?.country)
  const exportCommercialRecords = () => {
    if (!canAccessInvoices || !canExportAccounting || filteredInvoices.length === 0) return
    const csv = commercialRecordsCsv(filteredInvoices, taxProfile?.country)
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `commercial-records-${todayIso()}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const detailLocked = !!detailInvoice && isLocked(detailInvoice, invoices)
  const credited = detailInvoice ? creditsOf(detailInvoice, invoices).reduce((s, c) => s + c.total, 0) : 0

  if (canAccessInvoices === null) {
    return null
  }

  if (!canAccessInvoices) {
    return getAccessBlockReason("invoices") === "admin" ? (
      <AdminRestrictedPage sectionName={t("facturas_header_title")} />
    ) : (
      <FeatureLockedPage feature="invoices" title={t("facturas_locked_title")} description={t("facturas_locked_desc")} />
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground max-w-lg">{t("facturas_header_subtitle")}</p>
        <Button className="gap-2 shrink-0" onClick={openNewDialog}>
          <Plus className="h-4 w-4" />
          {t("facturas_new_button")}
        </Button>
      </div>

      {/* Aviso legal real: este documento es un cobro al cliente, no una factura
          fiscal oficial de ningún país (sin CAI/CUFE/folio fiscal ni integración
          con ninguna autoridad tributaria) — pedido explícito del dueño del
          proyecto, para no generar una expectativa que el producto no cumple.
          Mismo aviso, más corto, se imprime en el propio PDF (ver
          lib/pdf/invoice-pdf-generator.ts). */}
      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
        <span>
          {t("facturas_not_fiscal_notice")}
          {country && <> {t(`fiscal_rule_${taxProfile?.country}` as TranslationKey)}</>}
        </span>
      </div>

      {/* Stats */}
      {/* Cifras en una franja (identidad «Oficio de cocina», docs/371). */}
      <StatStrip>
        <StatStripItem value={invoices.length} label={t("facturas_stat_total_label")} />
        <StatStripItem value={<StatAmount value={formatCurrency(totalInvoiced)} />} label={t("facturas_stat_amount_label")} />
      </StatStrip>

      {/* Search and explicit, scope-limited commercial interchange. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={t("facturas_search_placeholder")}
          className="pl-9"
        />
      </div>

      {canExportAccounting && <Button variant="outline" className="shrink-0" disabled={filteredInvoices.length === 0} onClick={exportCommercialRecords}>
        <Download className="h-4 w-4 mr-2" />{t("fiscal_export_csv")}
      </Button>}
      </div>
      {canExportAccounting && <p className="text-xs text-muted-foreground">{t("fiscal_export_csv_desc")}</p>}

      {/* Lista */}
      {filteredInvoices.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center space-y-4">
            <Receipt className="h-10 w-10 text-muted-foreground mx-auto" />
            <div>
              <h3 className="text-lg font-semibold text-foreground">{t("facturas_empty_title")}</h3>
              <p className="text-sm text-muted-foreground mt-1">{t("facturas_empty_desc")}</p>
            </div>
            <Button onClick={openNewDialog} className="gap-2">
              <Plus className="h-4 w-4" />
              {t("facturas_empty_cta")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("facturas_col_number")}</TableHead>
                  <TableHead>{t("facturas_col_client")}</TableHead>
                  <TableHead>{t("facturas_col_date")}</TableHead>
                  <TableHead>{t("facturas_col_status")}</TableHead>
                  <TableHead className="text-right">{t("facturas_col_total")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInvoices.map((invoice) => (
                  <TableRow
                    key={invoice.id}
                    data-invoice-row={invoice.id}
                    {...openOnActivate(() => setDetailInvoice(invoice))}
                    className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <TableCell className="font-medium">
                      {invoice.number}
                      {isCredit(invoice) && <span className="block text-xs font-normal text-muted-foreground">{t("credit_corrects").replace("{n}", invoice.correctsNumber ?? "")}</span>}
                    </TableCell>
                    <TableCell>{invoice.clientName}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {/* BUG REAL CORREGIDO: "new Date(issueDate)" sobre un string plano
                      "YYYY-MM-DD" lo parsea como medianoche UTC — en cualquier huso horario
                      detrás de UTC (todo el continente americano) mostraba un día antes del
                      real. "T00:00:00" fuerza medianoche LOCAL, mismo patrón usado en el
                      resto del proyecto (ver lib/pdf/invoice-pdf-generator.ts). */}
                      {formatDate(`${invoice.issueDate}T00:00:00`)}
                    </TableCell>
                    <TableCell>
                      <InvoiceStatusBadge status={invoice.status} />
                    </TableCell>
                    <TableCell
                      className={`text-right font-medium tabular-nums ${invoice.status === "void" ? "line-through text-muted-foreground" : ""}`}
                    >
                      {isCredit(invoice) ? "− " : ""}
                      {formatCurrency(invoice.total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Diálogo de alta/edición */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingInvoice ? t("facturas_dialog_title_edit") : t("facturas_dialog_title_new")}</DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>{t("facturas_field_number")}</Label>
                <Input value={draftNumber} onChange={(e) => setDraftNumber(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("facturas_field_issue_date")}</Label>
                <DateField
                  value={draftIssueDate}
                  onChange={(v) => setDraftIssueDate(v)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t("facturas_field_client_name")}</Label>
              <Input
                value={draftClientName}
                onChange={(e) => setDraftClientName(e.target.value)}
                placeholder={t("facturas_field_client_name_placeholder")}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>{country ? `${t("fiscal_client_id")} (${country.taxIdName})` : t("facturas_field_client_tax_id")}</Label>
                <Input value={draftClientTaxId} onChange={(e) => setDraftClientTaxId(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("facturas_field_client_email")}</Label>
                <Input type="email" value={draftClientEmail} onChange={(e) => setDraftClientEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("facturas_field_client_address")}</Label>
                <Input value={draftClientAddress} onChange={(e) => setDraftClientAddress(e.target.value)} />
              </div>
            </div>

            <div className="space-y-3">
              <Label>{t("facturas_items_title")}</Label>
              <div className="space-y-3">
                {draftItems.map((item) => (
                  <div key={item.id} className="border border-hairline rounded-lg p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <Select value={item.sourceId || NONE_VALUE} onValueChange={(value) => applySourceToItem(item.id, value)}>
                        <SelectTrigger className="h-9 flex-1">
                          <SelectValue placeholder={t("facturas_item_source_placeholder")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE_VALUE}>{t("facturas_item_source_placeholder")}</SelectItem>
                          {sourceOptions.map((source) => (
                            <SelectItem key={source.id} value={source.id}>
                              {source.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeDraftItem(item.id)}
                        disabled={draftItems.length <= 1}
                        className="text-muted-foreground hover:text-destructive shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <Input
                      value={item.description}
                      onChange={(e) => updateDraftItem(item.id, { description: e.target.value })}
                      placeholder={t("facturas_item_description_placeholder")}
                    />
                    <div className="grid grid-cols-3 gap-2 items-end">
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          {t("ficha_tecnica_col_quantity")}
                        </Label>
                        <NumericInput
                          value={Number.parseFloat(item.quantity) || 0}
                          onChange={(value) => updateDraftItem(item.id, { quantity: String(value) })}
                          decimalPlaces={2}
                          className="h-8"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          {t("landing_calc_unit_price_placeholder")}
                        </Label>
                        <NumericInput
                          value={Number.parseFloat(item.unitPrice) || 0}
                          onChange={(value) => updateDraftItem(item.id, { unitPrice: String(value) })}
                          decimalPlaces={2}
                          className="h-8"
                        />
                      </div>
                      <p className="text-sm font-medium text-right tabular-nums pb-1.5">
                        {formatCurrency((Number.parseFloat(item.quantity) || 0) * (Number.parseFloat(item.unitPrice) || 0))}
                      </p>
                    </div>
                    {taxMode && taxProfile?.chargesTax && (
                      <Select
                        value={itemTax(item).parts.length === 1 ? itemTax(item).parts[0].id ?? MIXED_TAX : MIXED_TAX}
                        onValueChange={(value) =>
                          value !== MIXED_TAX && updateDraftItem(item.id, { tax: taxSpecForCategory(taxProfile, value, draftIssueDate, !!itemTax(item).added) })
                        }
                      >
                        <SelectTrigger className="h-9 text-xs" aria-label={t("tax_category_label")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {!(itemTax(item).parts.length === 1 && taxProfile.categories.some((c) => c.id === itemTax(item).parts[0].id)) && (
                            <SelectItem value={itemTax(item).parts.length === 1 ? itemTax(item).parts[0].id ?? MIXED_TAX : MIXED_TAX}>
                              {itemTax(item).parts.map((p) => `${p.name ?? t("tax_label")} ${p.percent} %`).join(" + ")}
                            </SelectItem>
                          )}
                          {taxProfile.categories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name || t("tax_label")} · {taxSpecForCategory(taxProfile, c.id, draftIssueDate).parts[0].percent} %
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                ))}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={addDraftItem} className="gap-2">
                <Plus className="h-3.5 w-3.5" />
                {t("facturas_add_item")}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {!taxMode && (
                <div className="space-y-1.5">
                  <Label>{t("facturas_tax_label")}</Label>
                  <NumericInput
                    value={Number.parseFloat(draftTaxPercent) || 0}
                    onChange={(value) => setDraftTaxPercent(String(value))}
                    decimalPlaces={2}
                  />
                  {!taxProfile && <p className="text-xs text-muted-foreground">{t("tax_invoice_setup_hint")}</p>}
                </div>
              )}
              <div className="space-y-1.5">
                <Label>{t("inventario_register_notes_label")}</Label>
                <Input value={draftNotes} onChange={(e) => setDraftNotes(e.target.value)} />
              </div>
            </div>

            {taxMode ? (
              <div className="border-t border-hairline pt-4 space-y-1.5 max-w-xs ml-auto text-right">
                {taxedTotals.discount > 0 && (
                  <>
                    <TotalRow label={t("facturas_subtotal_label")} value={formatCurrency(taxedTotals.subtotal)} />
                    <TotalRow label={t("ventas_discount_label")} value={`− ${formatCurrency(taxedTotals.discount)}`} />
                  </>
                )}
                <TotalRow label={t("tax_net_label")} value={formatCurrency(taxedTotals.net)} />
                {taxedTotals.breakdown.map((b) => (
                  <TotalRow key={`${b.id}-${b.percent}`} label={`${b.name || t("tax_label")} ${b.percent} %`} value={formatCurrency(b.amount)} />
                ))}
                <div className="flex justify-between text-base font-semibold text-foreground">
                  <span className="inline-flex items-center">
                    {t("facturas_total_label")}
                    <CalcHelp
                      title={t("tax_calc_title")}
                      steps={[
                        ...taxedTotals.breakdown.map((b) => ({ label: `${b.name || t("tax_label")} ${b.percent} %`, formula: `${formatCurrency(b.net)} × ${b.percent} % = ${formatCurrency(b.amount)}` })),
                        { label: t("facturas_total_label"), formula: `${formatCurrency(taxedTotals.net)} + ${formatCurrency(taxedTotals.taxAmount)} = ${formatCurrency(taxedTotals.total)}`, note: t("tax_calc_note") },
                      ]}
                    />
                  </span>
                  <span className="tabular-nums">{formatCurrency(taxedTotals.total)}</span>
                </div>
              </div>
            ) : (
            <div className="border-t border-hairline pt-4 space-y-1.5 max-w-xs ml-auto text-right">
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>{t("facturas_subtotal_label")}</span>
                <span className="tabular-nums">{formatCurrency(draftTotals.subtotal)}</span>
              </div>
              {draftTotals.discount > 0 && (
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>{t("ventas_discount_label")}</span>
                  <span className="tabular-nums">− {formatCurrency(draftTotals.discount)}</span>
                </div>
              )}
              {draftTotals.taxPercent > 0 && (
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>
                    {t("facturas_tax_total_label").replace("{percent}", String(draftTotals.taxPercent))}
                  </span>
                  <span className="tabular-nums">{formatCurrency(draftTotals.taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold text-foreground">
                <span>{t("facturas_total_label")}</span>
                <span className="tabular-nums">{formatCurrency(draftTotals.total)}</span>
              </div>
            </div>
            )}

            {draftError && <p className="text-sm text-destructive text-center">{draftError}</p>}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
              {t("facturas_cancel_button")}
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {t("facturas_save_button")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmar borrado */}
      {/* Panel de acciones de la factura (docs/219), mismo diseño que el de una receta */}
      {detailInvoice && (
        <DetailPanel
          open={!!detailInvoice}
          onOpenChange={(open) => !open && setDetailInvoice(null)}
          title={`${detailInvoice.number} — ${detailInvoice.clientName}`}
          badges={[
            ...(isCredit(detailInvoice) ? [{ label: t("credit_corrects").replace("{n}", detailInvoice.correctsNumber ?? "") }] : []),
            { label: t(INVOICE_STATUS_LABEL[detailInvoice.status] ?? "facturas_status_issued") },
            ...(credited > 0 ? [{ label: t("credit_has").replace("{n}", formatCurrency(credited)) }] : []),
            ...(detailInvoice.fiscal && detailInvoice.fiscal.status !== "none"
              ? [{ label: `${t("fiscal_official")}: ${detailInvoice.fiscal.reference || t(FISCAL_STATUS_LABEL[detailInvoice.fiscal.status])}` }]
              : []),
            ...(detailInvoice.clientTaxId ? [{ label: detailInvoice.clientTaxId }] : []),
          ]}
          stats={[
            { label: t("facturas_col_date"), value: formatDate(`${detailInvoice.issueDate}T00:00:00`) },
            { label: t("facturas_total_label"), value: formatCurrency(detailInvoice.total) },
            ...(detailInvoice.taxBreakdown
              ? [
                  { label: t("tax_net_label"), value: formatCurrency(detailInvoice.total - detailInvoice.taxAmount) },
                  { label: t("tax_label"), value: formatCurrency(detailInvoice.taxAmount) },
                ]
              : [
                  { label: t("facturas_subtotal_label"), value: formatCurrency(detailInvoice.subtotal) },
                  { label: t("facturas_tax_total_label").replace("{percent}", String(detailInvoice.taxPercent)), value: formatCurrency(detailInvoice.taxAmount) },
                ]),
            { label: t("facturas_items_title"), value: detailInvoice.items.length },
          ]}
          actions={[
            ...(canDownloadPdf !== false
              ? [{ key: "pdf", label: t("facturas_download_pdf"), icon: Download, primary: true, onClick: () => handleDownload(detailInvoice) }]
              : []),
            // Una factura anulada ya no se edita ni se cobra (docs/305).
            ...(detailInvoice.status !== "void"
              ? [
                  // Ya corregida o ya declarada (docs/449): no se edita ni se anula, se corrige con una nota.
                  ...(detailLocked
                    ? []
                    : [{ key: "edit", label: t("facturas_edit_button"), icon: Pencil, primary: canDownloadPdf === false, onClick: () => openEditDialog(detailInvoice) }]),
                  ...(isCredit(detailInvoice)
                    ? []
                    : [
                        detailInvoice.status === "paid"
                          ? { key: "unpaid", label: t("facturas_mark_unpaid"), icon: Undo2, onClick: () => setInvoiceStatus(detailInvoice, "issued") }
                          : { key: "paid", label: t("facturas_mark_paid"), icon: CheckCircle2, onClick: () => setInvoiceStatus(detailInvoice, "paid") },
                      ]),
                  { key: "official", label: t("fiscal_official"), icon: Landmark, onClick: () => setInvoiceToFile(detailInvoice) },
                  ...(!isCredit(detailInvoice) && Object.values(creditableQuantities(detailInvoice, invoices)).some((q) => q > 0)
                    ? [{ key: "credit", label: t("credit_make"), icon: FileMinus2, onClick: () => setInvoiceToCredit(detailInvoice) }]
                    : []),
                  ...(!detailLocked || (isCredit(detailInvoice) && !hasOfficialInvoice(detailInvoice))
                    ? [{ key: "void", label: t("facturas_void_button"), icon: Ban, onClick: () => setInvoiceToVoid(detailInvoice) }]
                    : []),
                ]
              : []),
          ]}
          danger={detailLocked ? undefined : { key: "delete", label: t("facturas_delete_button"), icon: Trash2, onClick: () => setInvoiceToDelete(detailInvoice) }}
        />
      )}
      <ActionHint
        id="invoices-panel"
        when={!!detailInvoice}
        title={t("hint_invoices_panel_title")}
        description={t("hint_invoices_panel_desc")}
        selector='[data-tour="detail-panel-actions"]'
      />

      {invoiceToCredit && <CreditNoteDialog invoice={invoiceToCredit} invoices={invoices} saving={isSaving} onClose={() => setInvoiceToCredit(null)} onConfirm={saveCredit} />}
      {invoiceToFile && (
        <OfficialInvoiceDialog invoice={invoiceToFile} country={taxProfile?.country} saving={isSaving} onClose={() => setInvoiceToFile(null)} onConfirm={(fiscal) => saveFiscal(invoiceToFile, fiscal)} />
      )}

      <AlertDialog open={!!invoiceToVoid} onOpenChange={(open) => !open && setInvoiceToVoid(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("facturas_void_confirm_title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {invoiceToVoid?.posTicketId ? t("facturas_void_confirm_desc_pos") : t("facturas_void_confirm_desc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("facturas_cancel_button")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (invoiceToVoid) void setInvoiceStatus(invoiceToVoid, "void")
                setInvoiceToVoid(null)
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("facturas_void_button")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!invoiceToDelete} onOpenChange={(open) => !open && setInvoiceToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("facturas_delete_confirm_title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("facturas_delete_confirm_desc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("facturas_cancel_button")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {t("facturas_delete_button")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-sm text-muted-foreground">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

const INVOICE_STATUS_LABEL = {
  draft: "facturas_status_issued",
  issued: "facturas_status_issued",
  paid: "facturas_status_paid",
  void: "facturas_status_void",
} as const

function InvoiceStatusBadge({ status }: { status: Invoice["status"] }) {
  const { t } = useLanguage()
  const tone =
    status === "paid"
      ? "bg-success-soft text-success"
      : status === "void"
        ? "bg-destructive/10 text-destructive"
        : "bg-muted text-muted-foreground"
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>
      {t(INVOICE_STATUS_LABEL[status] ?? "facturas_status_issued")}
    </span>
  )
}
