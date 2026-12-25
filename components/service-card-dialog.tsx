"use client"
import {markGuidanceFact} from "@/lib/contextual-guidance/client"

import { useId, useLayoutEffect, useRef, useState } from "react"
import { ArrowDown, ArrowUp, FileDown, Plus, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { DateField } from "@/components/ui/date-field"
import { Checkbox } from "@/components/ui/checkbox"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import {
  createServiceCardDraft, moveServiceCardRow, newServiceCardRow, SERVICE_CARD_FORMATS, SERVICE_CARD_LIMITS,
  SERVICE_CARD_TEMPLATES, updateServiceCardRow, validateServiceCard, withServiceCardPax,
  type ServiceCardDraft, type ServiceCardFormat, type ServiceCardTemplate,
} from "@/lib/service-card"
import { hasFeatureAccess, hasPart, hasPdfAccess, useFeatureAccess, usePdfAccess } from "@/lib/plan-access"
import { getBusinessById } from "@/lib/storage/businesses"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { isMenuExportScopeCurrent } from "@/lib/menu-export-scope"
import { safeFilePart } from "@/lib/pdf/pdf-filename"
import { recordPdfExport } from "@/lib/pdf/track-export"

interface ServiceCardDialogProps {
  businessId: string
  userId: string
  entry: "menus" | "salon"
  initialMenu?: Menu | null
  initialDraft?: ServiceCardDraft
  menus?: readonly Menu[]
  recipes: readonly Pick<Recipe, "id" | "name">[]
  onClose: () => void
}

const selectClass = "h-11 w-full min-w-0 rounded-lg border-[1.5px] border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

function permitsServiceCard(entry: ServiceCardDialogProps["entry"]): boolean {
  if (!hasFeatureAccess("menus") || !hasPdfAccess("menu", "export")) return false
  return entry === "menus" || (hasFeatureAccess("pos") && (hasPart("pos.orders") || (hasFeatureAccess("pos_pro") && hasPart("pos.kitchen"))))
}

/** Printable working copy only: edits and checkmarks are local to this dialog.
 * Nothing is written to the menu, guest records, kitchen queue or sales. */
export function ServiceCardDialog({ businessId, userId, entry, initialMenu = null, initialDraft, menus = [], recipes, onClose }: ServiceCardDialogProps) {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const id = useId()
  const scopeMenu = initialMenu?.businessId === businessId ? initialMenu : null
  const allowedMenus = menus.filter((menu) => menu.businessId === businessId)
  const [selectedMenuId, setSelectedMenuId] = useState(scopeMenu?.id ?? "")
  const [draft, setDraft] = useState(() => initialDraft || createServiceCardDraft(scopeMenu, recipes, language))
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const mounted = useRef(false)
  const rowCounter = useRef(0)
  const languageRef = useRef(language)
  languageRef.current = language
  const canMenus = useFeatureAccess("menus")
  const canPdf = usePdfAccess("menu", "export")
  const allowed = canMenus === true && canPdf === true
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const setField = <K extends keyof ServiceCardDraft>(key: K, value: ServiceCardDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))

  function selectMenu(menuId: string) {
    const menu = allowedMenus.find((item) => item.id === menuId) ?? null
    if (menuId && !menu) return
    setSelectedMenuId(menuId)
    setDraft((current) => {
      const next = createServiceCardDraft(menu, recipes, language)
      const prefilled = withServiceCardPax(next, next.pax || current.pax)
      return { ...current, menuName: prefilled.menuName, serviceName: prefilled.serviceName || current.serviceName,
        date: menu?.serviceDate || current.date, pax: prefilled.pax, rows: prefilled.rows }
    })
  }
  function changeRow(rowId: string, change: Parameters<typeof updateServiceCardRow>[2]) {
    setDraft((current) => updateServiceCardRow(current, rowId, change))
  }

  const active = () => mounted.current && languageRef.current === language
    && (new URLSearchParams(window.location.search).get("business") || "main") === businessId
  const scopeCurrent = () => isMenuExportScopeCurrent(userId, businessId, businessId, active, async () => {
    const { data, error } = await getSupabaseBrowserClient().auth.getSession()
    return error ? null : data.session?.user.id ?? null
  })

  async function download(print = false) {
    if (running.current || validateServiceCard(draft) || !active() || !permitsServiceCard(entry)) return
    // Open synchronously to avoid popup blockers; only fill it after scope validation.
    const printWindow = print ? window.open("about:blank", "_blank") : null
    if (printWindow) printWindow.opener = null
    let opened = false
    running.current = true
    setBusy(true)
    try {
      const { generateServiceCardPDF } = await import("@/lib/pdf/service-card-pdf-generator")
      // The existing Chinese PDF font is needed even on the first print.
      if (language === "zh") {
        const cjk = await import("@/lib/pdf/pdf-cjk-font")
        cjk.setPdfCjkMode(true)
        await cjk.ensureCjkPdfFont()
        if (!cjk.isCjkPdfFontActive()) throw new Error("service_card_font_unavailable")
      }
      if (!(await scopeCurrent()) || !permitsServiceCard(entry)) return
      const business = getBusinessById(businessId)
      const doc = generateServiceCardPDF(draft, {
        businessId,
        businessName: business?.name,
        businessLogo: business?.logo,
        labels: {
          title:t("service_card_title"), table:t("service_card_table"), event:t("service_card_event"),
          pax:t("service_card_pax"), arrival:t("service_card_arrival"), seated:t("service_card_seated"),
          exit:t("service_card_exit"), menu:t("service_card_menu"), attention:t("service_card_attention"),
          dish:t("service_card_dish"), quantity:t("service_card_quantity_short"), called:t("service_card_called"),
          sent:t("service_card_sent"), time:t("service_card_dispatch_time_short"), notes:t("service_card_notes"),
          verify:t("service_card_verify"), choice:t("service_card_choice_short"),
        },
      })
      // Generation and save are synchronous after confirming the active scope.
      if (printWindow && !printWindow.closed) {
        const url = doc.output("bloburl")
        printWindow.location.href = String(url)
        opened = true
        // The user prints via the PDF viewer and the system printer dialog.
        setTimeout(() => URL.revokeObjectURL(String(url)), 600_000)
      } else doc.save(safeFilePart(t("service_card_title"), "service-card") + "-" + safeFilePart(draft.date || "", "service") + ".pdf")
      // No table, guest, menu name, medical/dietary notes or actual checkmarks in telemetry.
      markGuidanceFact(userId,businessId,"service-card-generated")
      recordPdfExport("service_card", businessId, { variant: "service_card" })
      toast({ title:t("menus_toast_pdf_generated_title") })
    } catch (error) {
      if (!(await scopeCurrent())) return
      console.error("Service card export failed:", error)
      toast({ title:t("menus_toast_pdf_export_error_title"), description:t("service_card_print_error"), variant:"destructive" })
    } finally {
      if (printWindow && !opened && !printWindow.closed) printWindow.close()
      running.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const error = validateServiceCard(draft)
  const fieldLabel = (label: string, inputId: string) => <Label htmlFor={inputId}>{label}</Label>
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !running.current) onClose() }}>
      <DialogContent className="max-w-3xl" data-testid="service-card-dialog">
        <DialogHeader>
          <DialogTitle>{t("service_card_title")}</DialogTitle>
          <DialogDescription>{t("service_card_description")}</DialogDescription>
        </DialogHeader>
        {!allowed ? <p role="status" className="text-sm text-muted-foreground">{t("pdf_not_allowed_title")}</p> : (
        <fieldset disabled={busy} className="space-y-4 min-w-0">
          {entry === "salon" && (
            <div className="space-y-1">
              {fieldLabel(t("service_card_prefill"), id+"-prefill")}
              <select id={id+"-prefill"} className={selectClass} value={selectedMenuId} onChange={(e) => selectMenu(e.target.value)}>
                <option value="">{t("service_card_manual")}</option>
                {allowedMenus.map((menu) => <option key={menu.id} value={menu.id}>{menu.name}</option>)}
              </select>
              <p className="text-xs text-muted-foreground">{t("service_card_prefill_hint")}</p>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 min-w-0">
              {fieldLabel(t("service_card_template"), id+"-template")}
              <select id={id+"-template"} className={selectClass} value={draft.template} onChange={(e) => setField("template", e.target.value as ServiceCardTemplate)}>
                {SERVICE_CARD_TEMPLATES.map((template) => <option key={template} value={template}>{t(`service_card_template_${template}`)}</option>)}
              </select>
            </div>
            <div className="space-y-1 min-w-0">
              {fieldLabel(t("service_card_format"), id+"-format")}
              <select id={id+"-format"} className={selectClass} value={draft.format} onChange={(e) => setField("format", e.target.value as ServiceCardFormat)}>
                {SERVICE_CARD_FORMATS.map((format) => <option key={format} value={format}>{t(format === "a4-four" ? "service_card_a4" : format === "a5" ? "service_card_a5" : "service_card_a6")}</option>)}
              </select>
            </div>
            <div className="space-y-1 min-w-0">
              {fieldLabel(t(draft.template === "restaurant" ? "service_card_table" : "service_card_event"),id+"-table")}
              <Input id={id+"-table"} value={draft.tableOrEvent} maxLength={SERVICE_CARD_LIMITS.table} onChange={(e)=>setField("tableOrEvent",e.target.value)} />
            </div>
            <div className="space-y-1 min-w-0">
              {fieldLabel(t("service_card_pax"),id+"-pax")}
              <Input id={id+"-pax"} value={draft.pax} type="text" inputMode="numeric" maxLength={4} onChange={(e)=>setDraft((d)=>withServiceCardPax(d,e.target.value))} />
            </div>
            <div className="space-y-1 min-w-0">
              {fieldLabel(t("service_card_service"),id+"-service")}
              <Input id={id+"-service"} value={draft.serviceName} maxLength={SERVICE_CARD_LIMITS.service} onChange={(e)=>setField("serviceName",e.target.value)} />
            </div>
            <div className="space-y-1 min-w-0">
              {fieldLabel(t("service_card_date"),id+"-date")}
              <DateField id={id+"-date"} value={draft.date} onChange={(date)=>setField("date",date)} disabled={busy}/>
            </div>
            <div className="space-y-1 min-w-0 sm:col-span-2">
              {fieldLabel(t("service_card_menu"),id+"-menu")}
              <Input id={id+"-menu"} value={draft.menuName} maxLength={SERVICE_CARD_LIMITS.menu} onChange={(e)=>setField("menuName",e.target.value)} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["arrival","seated","exit"] as const).map((field) => <div key={field} className="space-y-1 min-w-0">
              {fieldLabel(t(`service_card_${field}`),id+"-"+field)}
              <Input type="time" id={id+"-"+field} value={draft[field]} onChange={(e)=>setField(field,e.target.value)} />
            </div>)}
          </div>
          <div className="space-y-1 rounded-lg bg-muted/50 border border-border p-3">
            {fieldLabel(t("service_card_attention"),id+"-restrictions")}
            <Textarea id={id+"-restrictions"} className="min-h-16" value={draft.restrictions} maxLength={SERVICE_CARD_LIMITS.restrictions} onChange={(e)=>setField("restrictions",e.target.value)} />
            <p className="text-xs text-muted-foreground">{t("service_card_verify")} {t("service_card_privacy_hint")}</p>
          </div>
          <div className="space-y-2">
            <h3 className="font-semibold">{t("service_card_rows")}</h3>
            {draft.rows.some((row) => row.choice) && <p className="text-xs text-muted-foreground">{t("service_card_choice_hint")}</p>}
            {draft.rows.map((row,index)=>{
              const rowId = id+"-"+row.id
              const number=String(index+1)
              const named=(key: "service_card_move_up" | "service_card_move_down" | "service_card_remove" | "service_card_row_label")=>t(key).replace("{n}",number)
              return <div key={row.id} className="space-y-2 rounded-lg border border-border p-3" data-service-card-row>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs tabular-nums text-muted-foreground">{number.padStart(2,"0")}</span>
                  <div className="flex shrink-0 gap-1">
                    <Button type="button" variant="ghost" size="icon" disabled={index===0||busy} aria-label={named("service_card_move_up")} onClick={()=>setDraft((current)=>moveServiceCardRow(current,index,-1))}><ArrowUp className="h-4 w-4"/></Button>
                    <Button type="button" variant="ghost" size="icon" disabled={index===draft.rows.length-1||busy} aria-label={named("service_card_move_down")} onClick={()=>setDraft((current)=>moveServiceCardRow(current,index,1))}><ArrowDown className="h-4 w-4"/></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={named("service_card_remove")} onClick={()=>setDraft((current)=>({...current,rows:current.rows.filter((item)=>item.id!==row.id)}))}><Trash2 className="h-4 w-4"/></Button>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_100px]">
                  <div className="space-y-1 min-w-0">
                    {fieldLabel(named("service_card_row_label"),rowId+"-label")}
                    <Input id={rowId+"-label"} value={row.label} maxLength={SERVICE_CARD_LIMITS.row} onChange={(e)=>changeRow(row.id,{label:e.target.value})}/>
                  </div>
                  <div className="space-y-1 min-w-0">
                    {fieldLabel(t("service_card_quantity"),rowId+"-qty")}
                    <Input id={rowId+"-qty"} value={row.quantity} inputMode="decimal" maxLength={7} onChange={(e)=>changeRow(row.id,{quantity:e.target.value})}/>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 items-center">
                  {(["choice","called","sent"] as const).map((key)=><div className="flex items-center gap-1.5" key={key}>
                    <Checkbox id={rowId+"-"+key} checked={row[key]} onCheckedChange={(checked)=>changeRow(row.id,{[key]:checked===true})}/>
                    <Label htmlFor={rowId+"-"+key} className="text-xs">{t(key==="choice"?"service_card_choice_short":key==="called"?"service_card_called":"service_card_sent")}</Label>
                  </div>)}
                  <div className="flex items-center gap-2">
                    {fieldLabel(t("service_card_dispatch_time_short"),rowId+"-time")}
                    <Input type="time" id={rowId+"-time"} value={row.dispatchTime} onChange={(e)=>changeRow(row.id,{dispatchTime:e.target.value})} className="w-auto max-w-full"/>
                  </div>
                </div>
              </div>
            })}
            <Button type="button" variant="outline" className="w-full" disabled={draft.rows.length>=SERVICE_CARD_LIMITS.rows||busy} onClick={()=>{const rowId="new-"+rowCounter.current++; setDraft((current)=>({...current,rows:[...current.rows,newServiceCardRow(rowId,current.pax)]}))}}><Plus className="h-4 w-4"/>{t("service_card_add_row")}</Button>
          </div>
          <div className="space-y-1">
            {fieldLabel(t("service_card_notes"),id+"-notes")}
            <Textarea id={id+"-notes"} value={draft.notes} maxLength={SERVICE_CARD_LIMITS.notes} onChange={(e)=>setField("notes",e.target.value)}/>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{t(error==="rows"?"service_card_invalid_rows":"service_card_invalid_fields")}</p>}
        </fieldset>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t("common_close")}</Button>
          {allowed && <Button variant="outline" onClick={()=>void download(true)} disabled={busy || !!error}>{t("live_service_print_browser")}</Button>}
          {allowed && <Button onClick={()=>void download()} disabled={busy || !!error}><FileDown className="h-4 w-4"/>{t(busy?"pdfexport_generating":"dish_labels_download")}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
