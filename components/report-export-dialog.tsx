"use client"
import {markGuidanceFact} from "@/lib/contextual-guidance/client"

import { fetchServiceTimingCards } from "@/lib/storage/live-service"
import { fetchConfirmedReceiptsForReport } from "@/lib/storage/confirmed-receipts"
import { useEffect, useRef, useState } from "react"
import { Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DateField } from "@/components/ui/date-field"
import { useLanguage } from "@/contexts/language-context"
import { useAuth } from "@/contexts/auth-context"
import { useNotification } from "@/hooks/use-notification"
import { hasFeatureAccess, hasPart, hasPdfAccess, useFeatureAccess, usePart, usePdfAccess, useActiveMembership, hasActiveMembership } from "@/lib/plan-access"
import { allowedReportOptions, buildReportTables, presetReportRange, validReportRange, type ReportPreset, type ReportRange, type ReportSectionId } from "@/lib/report-export"
import type { SalesGranularity } from "@/lib/sales-analytics"
import { fetchRecipesForReport } from "@/lib/storage/recipes"
import { fetchIngredientsForReport } from "@/lib/storage/ingredients"
import { fetchInventoryForReport, fetchHistoryForReport } from "@/lib/storage/inventory"
import { fetchOrdersForReport } from "@/lib/storage/purchase-orders"
import { fetchImportsForReport } from "@/lib/storage/sales-imports"
import { fetchProductsForReport } from "@/lib/storage/products"
import { fetchMenusForReport } from "@/lib/menus"
import { withProducts } from "@/lib/products"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { getCurrentCurrencyCode } from "@/lib/currency"
import { getBusinessById } from "@/lib/storage/businesses"
import { fetchStaffScheduleForReport } from "@/lib/staff-schedule-store"
import { fetchStationsForReport } from "@/lib/storage/stations"
import { EMPTY_STATIONS } from "@/lib/stations"
import { EMPTY_SCHEDULE } from "@/lib/staff-schedule"
import { valuationMethodFor } from "@/lib/inventory-valuation-setting"
import { formatDate } from "@/lib/date-format"

function authorized() {
  return hasFeatureAccess("stats_panorama") && hasPart("info.costs") && hasPdfAccess("reports", "admin")
}

/** The selected business is the entire scope, including main (not a cross-business export). */
export function ReportExportDialog({ businessId }: { businessId: string }) {
  const { t, language } = useLanguage()
  const { user } = useAuth()
  const { showError } = useNotification()
  const canPdf = usePdfAccess("reports", "admin") === true
  const canCosts = usePart("info.costs") === true
  const finance = useFeatureAccess("stats_finance") === true
  const cash = useFeatureAccess("cash_up") === true
  const staff = usePdfAccess("schedule", "export") === true && businessId !== "main"
  const serviceAccess=useFeatureAccess("pos_pro")
  const membership=useActiveMembership()
  const serviceTiming=serviceAccess===true&&!membership.active
  const options = allowedReportOptions({ finance, cash, staff, serviceTiming })
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [preset, setPreset] = useState<ReportPreset>("month")
  const [range, setRange] = useState<ReportRange>(() => presetReportRange("month"))
  const [grouping, setGrouping] = useState<SalesGranularity>("day")
  const [mode, setMode] = useState<"custom" | "full">("custom")
  const [selected, setSelected] = useState<ReportSectionId[]>(["overview"])
  const allowedSelected = mode === "full" ? options.map((o) => o.id) : selected.filter((id) => options.some((o) => o.id === id))
  // Parent keys this component by business. Ignore an asynchronous result after unmount.
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const identity = useRef(user?.id)
  identity.current = user?.id
  const activeLocale = useRef(language)
  activeLocale.current = language
  const rangeValid = validReportRange(range)

  async function exportPdf() {
    if (busy || !rangeValid || !allowedSelected.length || !authorized()) return
    const chosen = [...allowedSelected]
    const dateRange = { ...range }
    const selectedGroup = grouping
    const full = mode === "full"
    setBusy(true)
    try {
      const ownerId = user?.id
      const cur = getCurrentCurrencyCode()
      if (!ownerId) throw new Error("no-session")
      const wants = (...ids: ReportSectionId[]) => chosen.some((id) => ids.includes(id))
      // Fresh reads, scoped to only the dependencies of the selected sections.
      // Avoid optimistic caches and the interactive view's retry/empty fallback.
      const [recipes, ingredients, menus, inventory, orders, products, inventoryHistory, sales, staffSchedule, stations, confirmedReceiptLedger, serviceTimingCards] = await Promise.all([
        wants("overview", "recipes", "sales", "dishes", "finance") ? fetchRecipesForReport(businessId) : [],
        wants("overview", "inventory", "stations", "suppliers", "priceHistory", "waste", "sales", "dishes", "finance") ? fetchIngredientsForReport(businessId) : [],
        wants("overview", "sales", "dishes", "finance") ? fetchMenusForReport(businessId) : [],
        wants("overview", "inventory", "stations", "finance") ? fetchInventoryForReport(businessId) : [],
        wants("overview", "purchases", "suppliers", "priceHistory", "waste", "finance") ? fetchOrdersForReport(businessId) : [],
        wants("sales", "dishes", "finance") ? fetchProductsForReport(businessId) : [],
        wants("finance", "suppliers", "priceHistory", "waste") ? fetchHistoryForReport(businessId) : [],
        wants("sales", "dishes", "finance", "forecast", "tickets", "cash") ? fetchImportsForReport(businessId) : [],
        wants("staff", "finance") ? fetchStaffScheduleForReport(businessId) : EMPTY_SCHEDULE,
        wants("stations") ? fetchStationsForReport(businessId) : EMPTY_STATIONS,
        wants("finance","purchases") ? fetchConfirmedReceiptsForReport(businessId,ownerId,dateRange.from,dateRange.to).catch(()=>null) : undefined,
        wants("serviceTiming") ? fetchServiceTimingCards({userId:ownerId,businessId,active:()=>alive.current&&identity.current===ownerId&&authorized()&&hasFeatureAccess("pos_pro")&&!hasActiveMembership()},dateRange) : undefined,
      ])
      // All scoped table readers now paginate to exhaustion and reject failed pages.
      // A completed collection of 1000+ rows is valid; errors still abort Promise.all.
      const { data: sessionData, error: sessionError } = await getSupabaseBrowserClient().auth.getUser()
      if (sessionError || sessionData.user?.id !== ownerId || identity.current !== ownerId || activeLocale.current !== language || getCurrentCurrencyCode() !== cur) throw new Error("report-context-changed")
      const currentOptions = allowedReportOptions({
        serviceTiming:hasFeatureAccess("pos_pro")&&!hasActiveMembership(),
        finance: hasFeatureAccess("stats_finance"),
        cash: hasFeatureAccess("cash_up"),
        staff: businessId !== "main" && hasPdfAccess("schedule", "export"),
      })
      // Do not export a stale selection after permission or business/session changes.
      if (!alive.current || !authorized() || chosen.some((id) => !currentOptions.some((v) => v.id === id))) return
      const business = getBusinessById(businessId)
      if (businessId !== "main" && !business) throw new Error("report-business-unavailable")
      const tables = buildReportTables({
        recipes,
        sellables: withProducts(recipes, products, ingredients),
        ingredients,
        menus,
        inventory,
        inventoryHistory,
        orders,
        confirmedReceipts:confirmedReceiptLedger===null?null:confirmedReceiptLedger?.receipts,
        confirmedReceiptReturns:confirmedReceiptLedger===null?null:confirmedReceiptLedger?.returns,
        currency:cur,
        sales,
        changes: [], // Device-local legacy notifications are not account-scoped.
        stations,
        serviceTimingCards,
        staff: staffSchedule,
        expenses: business?.expenses,
        valuationMethod: valuationMethodFor(businessId, user?.user_metadata as Record<string, unknown> | undefined),
      }, chosen, dateRange, selectedGroup, t, undefined, full)
      if (language === "zh") {
        const { ensureCjkPdfFont, isCjkPdfFontActive } = await import("@/lib/pdf/pdf-cjk-font")
        await ensureCjkPdfFont()
        if (!isCjkPdfFontActive()) throw new Error("pdf-font-unavailable")
      }
      const { downloadReportPDF } = await import("@/lib/pdf/report-pdf-generator")
      if (!alive.current || identity.current !== ownerId || activeLocale.current !== language || getCurrentCurrencyCode() !== cur || !authorized() || chosen.some((id) => !allowedReportOptions({
        serviceTiming:hasFeatureAccess("pos_pro")&&!hasActiveMembership(),
        finance: hasFeatureAccess("stats_finance"), cash: hasFeatureAccess("cash_up"), staff: businessId !== "main" && hasPdfAccess("schedule", "export"),
      }).some((o) => o.id === id))) return
      downloadReportPDF(tables, {
        businessId,
        currency: t("settings_currency") + ": " + cur,
        selectionLabel: t("report_export_sections"),
        businessName: business?.name,
        businessLogo: business?.logo,
        title: t(full ? "report_export_full" : "report_export_title"),
        full,
        rangeLabel: formatDate(dateRange.from) + " – " + formatDate(dateRange.to),
        emptyLabel: t("report_export_empty"),
      })
      markGuidanceFact(ownerId,businessId,"report-pdf-generated")
      markGuidanceFact(ownerId,businessId,full?"report-full-generated":"report-custom-generated")
      setOpen(false)
    } catch (error) {
      console.error("[reports] Error exporting PDF:", error)
      if (alive.current) showError(t("report_export_error"), t("estadisticas_toast_load_error_desc"))
    } finally { if (alive.current) setBusy(false) }
  }
  if (!canPdf || !canCosts) return null
  return <>
    <Button variant="outline" className="gap-2 w-full sm:w-auto" data-tour="stats-export" data-testid="report-export-button" onClick={() => setOpen(true)}>
      <Download className="h-4 w-4" />{t("report_export_button")}
    </Button>
    <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next) }}>
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] flex flex-col overflow-y-auto" data-testid="report-export-dialog">
        <DialogHeader>
          <DialogTitle>{t("report_export_title")}</DialogTitle>
          <DialogDescription>{t("report_export_description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label={t("report_export_sections")}>
            <Button className="h-auto min-h-12 whitespace-normal" variant={mode === "full" ? "default" : "outline"} aria-pressed={mode === "full"} disabled={busy} onClick={() => {
              setMode("full")
              setSelected(options.map((o) => o.id))
              if (preset === "month") setGrouping("week")
            }}>{t("report_export_full")}</Button>
            <Button className="h-auto min-h-12 whitespace-normal" variant={mode === "custom" ? "default" : "outline"} aria-pressed={mode === "custom"} disabled={busy} onClick={() => {
              setSelected(allowedSelected); setMode("custom")
            }}>{t("report_export_title")}</Button>
          </div>
          {mode === "full" && <p className="text-sm text-muted-foreground">{t("report_export_full_hint").replace("{count}", String(options.length))}</p>}

          <div className="space-y-2">
            <Label>{t("sales_history_range_label")}</Label>
            <Select value={preset} disabled={busy} onValueChange={(v: ReportPreset) => {
              setPreset(v)
              if (v !== "custom") {
                setRange(presetReportRange(v))
                setGrouping(v === "week" ? "day" : v === "month" ? (mode === "full" ? "week" : "day") : "month")
              }
            }}>
              <SelectTrigger data-testid="report-export-preset"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="week">{t("report_export_week")}</SelectItem>
                <SelectItem value="month">{t("report_export_month")}</SelectItem>
                <SelectItem value="year">{t("report_export_year")}</SelectItem>
                <SelectItem value="custom">{t("sales_history_range_custom")}</SelectItem>
              </SelectContent>
            </Select>
            {preset === "custom" ? <div className="grid gap-2 sm:grid-cols-2">
              <div><Label htmlFor="report-from">{t("sales_history_from_label")}</Label><DateField id="report-from" value={range.from} disabled={busy} onChange={(from) => setRange((r) => ({ ...r, from }))} /></div>
              <div><Label htmlFor="report-to">{t("sales_history_to_label")}</Label><DateField id="report-to" value={range.to} disabled={busy} onChange={(to) => setRange((r) => ({ ...r, to }))} /></div>
            </div> : <p className="text-sm text-muted-foreground">{formatDate(range.from)} – {formatDate(range.to)}</p>}
            {!rangeValid && <p role="alert" className="text-sm text-destructive">{t("report_export_invalid_range")}</p>}
          </div>
          {allowedSelected.includes("sales") && <div className="space-y-2">
            <Label>{t("sales_history_granularity_label")}</Label>
            <Select value={grouping} disabled={busy} onValueChange={(v: SalesGranularity) => setGrouping(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{(["day", "week", "month", "year"] as const).map((g) => <SelectItem key={g} value={g}>{t("sales_history_gran_" + g as "sales_history_gran_day")}</SelectItem>)}</SelectContent>
            </Select>
          </div>}
          <div className="flex items-center justify-between flex-wrap gap-2">
            <Label>{t("report_export_sections")}</Label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { setSelected(options.map((o) => o.id)); setMode("custom") }}>{t("report_export_all")}</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setSelected([]); setMode("custom") }}>{t("report_export_clear")}</Button>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {options.map((section) => <label key={section.id} className="flex gap-2 p-3 border rounded-md cursor-pointer items-start">
              <Checkbox checked={allowedSelected.includes(section.id)} disabled={busy} onCheckedChange={(checked) => { setSelected(checked === true ? [...new Set([...allowedSelected, section.id])] : allowedSelected.filter((v) => v !== section.id)); setMode("custom") }} />
              <span className="text-sm min-w-0">
                <span className="block font-medium break-words">{t(section.label)}</span>
                <span className="block text-xs text-muted-foreground">{t(section.current ? "report_export_current" : "report_export_period")}</span>
              </span>
            </label>)}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>{t("common_cancel")}</Button>
          <Button disabled={busy || !rangeValid || !allowedSelected.length} onClick={exportPdf} className="gap-2"><Download className="h-4 w-4" />{busy ? t("report_export_generating") : t("report_export_button")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}
