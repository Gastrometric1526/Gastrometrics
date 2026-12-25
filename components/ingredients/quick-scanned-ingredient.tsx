"use client"
import {markGuidanceFact} from "@/lib/contextual-guidance/client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NumericInput } from "@/components/ui/numeric-input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { useLanguage } from "@/contexts/language-context"
import { Camera, Search } from "lucide-react"
import type { PendingIngredientCode } from "./pending-barcode-link"
import type { Ingredient, Unit, Presentation, Category } from "@/types/ingredient"
import { units, presentations, categories } from "@/types/ingredient"
import { getUnitLabel, getPresentationLabel, getCategoryLabel } from "@/lib/ingredient-labels"
import { buildQuickIngredient, quickIngredientLink, quickIngredientValid, type QuickIngredientInput } from "@/lib/barcode/quick-ingredient"
import { publicLookupCode, PUBLIC_PRODUCT_LICENSE, PUBLIC_PRODUCT_SOURCE, type ProductHintResult } from "@/lib/barcode/public-product-hint"
import { barcodeCatalog } from "@/lib/storage/barcode-catalog"
import { hasFeatureAccess } from "@/lib/plan-access"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { labelHints, type LabelQuantityHint } from "@/lib/barcode/label-hints"
import { OCR_LANG } from "@/lib/recipe-import/ocr-constants"

type Stage = "editing" | "saving" | "linking" | "retrySave" | "retryLink"

/** One confirmed form for a new scanned item. It keeps the original complete
 * wizard available, never writes unconfirmed public/OCR hints, and freezes the
 * ingredient ID + catalog operation ID across uncertain retries. */
export function QuickScannedIngredient({ pending, userId, businessId, ingredients, onSave, onAdvanced, onClose, onDone }: {
  pending: PendingIngredientCode; userId: string; businessId: string | null; ingredients: readonly Ingredient[]
  onSave: (ingredient: Ingredient) => Promise<void>
  onAdvanced: (value: QuickIngredientInput) => void; onClose: () => void; onDone: (next: boolean) => void
}) {
  const { t, language } = useLanguage()
  const [form, setForm] = useState<QuickIngredientInput>({ name: "", category: "OTROS", unit: "", presentation: "Paquete", content: 0,
    price: 0, missingPrice: false, supplier: pending.provider?.name ?? "" })
  const [stage, setStage] = useState<Stage>("editing")
  const [hint, setHint] = useState<ProductHintResult | null>(null)
  const [looking, setLooking] = useState(false)
  const [hintCollapsed, setHintCollapsed] = useState(false)
  const [reading, setReading] = useState(false)
  const [ocrText, setOcrText] = useState("")
  const [ocrNames,setOcrNames]=useState<string[]>([]),[ocrQuantities,setOcrQuantities]=useState<LabelQuantityHint[]>([])
  const [ocrFailed, setOcrFailed] = useState(false)
  const live = useRef(true), writing = useRef(false), confirmedSave = useRef(false)
  const operationId = useRef(crypto.randomUUID()), ingredientId = useRef(crypto.randomUUID())
  const frozen = useRef<{ ingredient: Ingredient; next: boolean } | null>(null)
  const lookupInFlight=useRef(false)
  const lookupAbort = useRef<AbortController | null>(null), ocrAbort = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const editing = stage === "editing"
  const busy = stage === "saving" || stage === "linking"
  const eligible = pending.identity.kind === "gtin" && !pending.identity.requiresQuantity && !!publicLookupCode(pending.identity.canonical)
  const valid = quickIngredientValid(form) && (pending.identity.kind !== "private" || form.supplier.trim() === pending.provider?.name.trim())
  const patch = <K extends keyof QuickIngredientInput>(key: K, value: QuickIngredientInput[K]) => setForm(prev => ({ ...prev, [key]: value }))
  useEffect(() => {
    live.current = true
    const { data: { subscription } } = getSupabaseBrowserClient().auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== userId) { live.current = false; lookupAbort.current?.abort(); ocrAbort.current?.abort(); onClose() }
    })
    return () => { live.current = false; lookupAbort.current?.abort(); ocrAbort.current?.abort(); subscription.unsubscribe() }
  }, [userId, onClose])

  const lookup = async () => {
    if (!eligible || !editing || lookupInFlight.current || !live.current) return
    lookupInFlight.current=true
    lookupAbort.current?.abort()
    const controller = new AbortController(); lookupAbort.current = controller
    setLooking(true)
    try {
      const res = await fetch("/api/barcode/product-hint", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        signal: controller.signal, body: JSON.stringify({ expectedUserId: userId, businessId, canonical: pending.identity.canonical }) })
      const data = await res.json()
      if (live.current && !controller.signal.aborted) setHint(res.ok && data && (data.status !== "found" || data.hint?.source === "open-food-facts" && data.hint.code === pending.identity.canonical) ? data as ProductHintResult : { status: "unavailable" })
    } catch { if (live.current && !controller.signal.aborted) setHint({ status: "unavailable" }) }
    finally { if (live.current && !controller.signal.aborted) setLooking(false);lookupInFlight.current=false }
  }
  useEffect(()=>{if(!eligible)return;const timer=setTimeout(()=>void lookup(),0);return()=>clearTimeout(timer)},[eligible])
  // Creating a new ingredient explicitly opens the fast entry form; public
  // lookup is optional, named, and sends only the canonical product code.
  const applyHint = () => {
    if (!editing || hint?.status !== "found") return
    const product = hint.hint
    // User explicitly confirms against the label. Fill missing fields only.
    // No provider/price/allergen/recipe/stock comes from this suggestion.
    setForm(prev => ({ ...prev, name: prev.name || [product.name, product.brand && !product.name?.toLocaleLowerCase().includes(product.brand.toLocaleLowerCase()) ? product.brand : null].filter(Boolean).join(" · ").slice(0,200),
      ...(prev.content === 0 && product.content && (!prev.unit || prev.unit === product.content.unit) ? { content: product.content.amount, unit: product.content.unit } : {}) }))
    setHintCollapsed(true)
  }
  const readLabel = async (file: File) => {
    if (!editing || reading || !live.current || file.size > 15 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/.test(file.type)) { setOcrFailed(true); return }
    ocrAbort.current?.abort()
    const controller = new AbortController(); ocrAbort.current = controller
    setReading(true); setOcrFailed(false); setOcrText("");setOcrNames([]);setOcrQuantities([])
    try {
      const { recognizeRecipeImage } = await import("@/lib/recipe-import/ocr")
      const result = await recognizeRecipeImage(file, OCR_LANG[language] || "spa", undefined, { signal: controller.signal })
      if (live.current && !controller.signal.aborted) {const hints=labelHints(result.lines);setOcrText(result.text.trim().slice(0,2000));setOcrNames(hints.names);setOcrQuantities(hints.quantities)}
    } catch { if (live.current && !controller.signal.aborted) setOcrFailed(true) }
    finally { if (live.current && !controller.signal.aborted) setReading(false) }
  }

  const allowed = async () => live.current && hasFeatureAccess("ingredients") &&
    (await getSupabaseBrowserClient().auth.getUser()).data.user?.id === userId && live.current

  const submit = async (next: boolean) => {
    if (writing.current || !live.current) return
    if (!frozen.current) {
      const ingredient = buildQuickIngredient(form, ingredientId.current, new Date().toISOString())
      if (!ingredient || !valid || !quickIngredientLink(pending.identity, ingredient, pending.provider)) return
      frozen.current = { ingredient, next }
    }
    const saved = frozen.current
    writing.current = true
    lookupAbort.current?.abort(); ocrAbort.current?.abort()
    try {
      if (!await allowed()) throw Error("session")
      if (!confirmedSave.current) {
        setStage("saving")
        // Re-check the exact binding before a new row is created. If another
        // device already mapped it, don't create or replace a competing item.
        const existing = await barcodeCatalog({ context:"ingredients", businessId, expectedUserId:userId, op:"resolve", identity:quickIngredientLink(pending.identity, saved.ingredient, pending.provider)!.identity })
        if (!await allowed()) throw Error("session")
        if (!("status" in existing) || existing.status !== "unknown") throw Error("conflict")
        await onSave(saved.ingredient)
        confirmedSave.current = true
      }
      if (!await allowed()) throw Error("session")
      setStage("linking")
      const line = quickIngredientLink(pending.identity, saved.ingredient, pending.provider)
      if (!line) throw Error("invalid")
      const linked = await barcodeCatalog({ context:"ingredients", businessId, expectedUserId:userId, op:"linkBatch", operationId:operationId.current, lines:[line] })
      if (!await allowed()) throw Error("session")
      if (!("status" in linked) || linked.status !== "confirmed" || linked.count !== 1) throw Error("unconfirmed")
      markGuidanceFact(userId,businessId,"barcode-linked")
      if(line.createPresentation)markGuidanceFact(userId,businessId,"barcode-count-eligible")
      onDone(saved.next)
    } catch {
      if (live.current) setStage(confirmedSave.current ? "retryLink" : "retrySave")
    } finally { writing.current = false }
  }
  const exactNames = form.name.trim() ? ingredients.filter(i => i.name.trim().toLowerCase() === form.name.trim().toLowerCase()) : []
  const publicStatus = hint && hint.status !== "found" ? t(hint.status === "not_found" ? "quick_scan_not_found" : hint.status === "already_linked" ? "quick_scan_already_linked" : hint.status === "disabled" ? "quick_scan_disabled" : hint.status === "limited" ? "quick_scan_limited" : "quick_scan_unavailable") : null

  const closeByChoice=()=>{
    // Only an explicit dismissal of a verified unknown-code form before a write.
    // Auth loss and uncertain save/link retries never count as a new unknown product.
    if(live.current&&editing&&!frozen.current&&!confirmedSave.current)markGuidanceFact(userId,businessId,"unknown-scan-dismissed")
    onClose()
  }
  return <Dialog open onOpenChange={v => { if (!v && !busy) closeByChoice() }}>
    <DialogContent className="sm:max-w-lg max-h-[90dvh] flex flex-col gap-3 overflow-hidden gm-scanner-workspace" data-scanner-screen="review" data-testid="quick-scanned-ingredient" onInteractOutside={e=>e.preventDefault()}>
      <DialogHeader className="shrink-0"><DialogTitle>{t("quick_scan_title")}</DialogTitle><DialogDescription>{t("quick_scan_description")}</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-3 pr-1" data-testid="quick-scan-body">
      <code className="text-xs break-all text-muted-foreground" data-testid="quick-scan-code">{pending.identity.canonical}</code>
      {eligible && editing && <div className="space-y-2 border-b pb-3">
        {hint?.status !== "found" && <Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal" disabled={looking} onClick={lookup}><Search className="mr-2 h-4 w-4 shrink-0" />{t(looking ? "scanner_working" : "quick_scan_lookup")}</Button>}
        {hint?.status === "found" && hintCollapsed && <Button type="button" variant="ghost" className="min-h-9 w-full justify-start whitespace-normal" onClick={()=>setHintCollapsed(false)} data-testid="quick-scan-review-hint">{t("quick_scan_review_hint")}</Button>}
        <p className="text-xs text-muted-foreground">{t("quick_scan_lookup_help")} <a href={PUBLIC_PRODUCT_SOURCE} target="_blank" rel="noreferrer" className="underline">Open Food Facts</a> · <a href={PUBLIC_PRODUCT_LICENSE} target="_blank" rel="noreferrer" className="underline">ODbL</a></p>
        {hint?.status === "found" && !hintCollapsed && <div className="space-y-2 rounded-lg border p-3" data-testid="quick-scan-public-hint">
          <p className="font-medium break-words">{hint.hint.name || hint.hint.brand || t("quick_scan_partial")}</p>
          {hint.hint.brand && hint.hint.name && <p className="text-sm break-words">{hint.hint.brand}</p>}
          {hint.hint.quantityLabel && <p className="text-sm break-words">{hint.hint.quantityLabel}</p>}
          <p className="text-xs text-muted-foreground">{t("quick_scan_verify_label")}</p>
          <Button type="button" variant="outline" className="w-full min-h-11 whitespace-normal" onClick={applyHint} data-testid="quick-scan-use-hint">{t("quick_scan_use_verified")}</Button>
        </div>}
        {publicStatus && <p role="status" className="text-sm text-muted-foreground">{publicStatus}</p>}
      </div>}
      <div className="grid gap-3">
        <label className="grid gap-1 text-sm font-medium">{t("ingredientes_field_name_label")}
          <Input id="quick-scan-name" value={form.name} maxLength={200} disabled={!editing} onChange={e => patch("name", e.target.value)} />
        </label>
        {exactNames.length > 0 && <p className="text-sm text-warning">{t("ingredient_name_exists").replace("{name}", exactNames[0].name).replace("{suppliers}", exactNames.map(i => i.supplier || "—").join(", "))}</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm font-medium min-w-0">{t("ingredientes_field_net_content_label")}
            <NumericInput id="quick-scan-content" value={form.content} decimalPlaces={6} disabled={!editing} onChange={v => patch("content",v)} />
          </label>
          <label className="grid gap-1 text-sm font-medium min-w-0">{t("ingredientes_field_unit_label")}
            <select id="quick-scan-unit" value={form.unit} disabled={!editing} onChange={e => patch("unit",e.target.value as Unit)} className="min-h-11 w-full min-w-0 rounded-md border bg-background px-2">
              <option value="">{t("ingredientes_select_placeholder")}</option>
              {units.map(u => <option value={u} key={u}>{getUnitLabel(u, language)}</option>)}
            </select>
          </label>
        </div>
        <label className="grid gap-1 text-sm font-medium">{t("ingredientes_field_purchase_price_label")}
          <NumericInput id="quick-scan-price" value={form.price} decimalPlaces={2} disabled={!editing || form.missingPrice} onChange={v => patch("price",v)} />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.missingPrice} disabled={!editing} onChange={e => setForm(prev => ({ ...prev, missingPrice:e.target.checked, ...(e.target.checked ? {price:0} : {}) }))} />{t("quick_scan_price_later")}</label>
        <label className="grid gap-1 text-sm font-medium">{t("ingredientes_field_supplier_label")}
          <Input id="quick-scan-supplier" value={form.supplier} maxLength={200} disabled={!editing || pending.identity.kind === "private"} onChange={e => patch("supplier",e.target.value)} />
        </label>
        <details className="rounded-md border p-2"><summary className="cursor-pointer min-h-9 flex items-center text-sm font-medium">{t("quick_scan_details")}</summary>
          <div className="grid gap-2 py-2">
            <label className="grid gap-1 text-sm">{t("ingredientes_field_category_label")}<select className="min-h-11 rounded-md border bg-background w-full px-2" value={form.category} disabled={!editing} onChange={e=>patch("category",e.target.value as Category)}>{categories.filter(c=>c!=="Sub Receta / produccion (Mise en place)").map(c=><option key={c} value={c}>{getCategoryLabel(c,language)}</option>)}</select></label>
            <label className="grid gap-1 text-sm">{t("ingredientes_field_presentation_label")}<select className="min-h-11 rounded-md border bg-background w-full px-2" value={form.presentation} disabled={!editing} onChange={e=>patch("presentation",e.target.value as Presentation)}>{presentations.map(p=><option key={p} value={p}>{getPresentationLabel(p,language)}</option>)}</select></label>
            <Button type="button" variant="outline" disabled={!editing} data-testid="quick-scan-full-form" onClick={()=>onAdvanced(form)}>{t("quick_scan_full_form")}</Button>
          </div>
        </details>
        {editing && <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={e=>{ const file=e.target.files?.[0];e.target.value="";if(file)void readLabel(file) }} />
          <Button type="button" variant="ghost" className="min-h-11 w-full whitespace-normal" disabled={reading} onClick={()=>fileRef.current?.click()}><Camera className="mr-2 h-4 w-4" />{t(reading?"scanner_working":"quick_scan_ocr")}</Button>
          {ocrFailed && <p role="alert" className="text-sm">{t("quick_scan_ocr_failed")}</p>}
          {ocrText && <details open className="rounded-md border p-2"><summary className="cursor-pointer text-sm">{t("quick_scan_ocr_review")}</summary>
            {ocrNames.length>0&&<div className="grid gap-1 pt-2"><p className="text-xs text-muted-foreground">{t("quick_scan_ocr_name")}</p>{ocrNames.map(name=><Button key={name} type="button" variant="outline" className="min-h-11 whitespace-normal break-words" onClick={()=>patch("name",name)}>{name}</Button>)}</div>}
            {ocrQuantities.length>0&&<div className="grid gap-1 pt-2"><p className="text-xs text-muted-foreground">{t("quick_scan_ocr_content")}</p>{ocrQuantities.map(q=><Button key={q.amount+q.unit} type="button" variant="outline" className="min-h-11 whitespace-normal" onClick={()=>setForm(prev=>({...prev,content:q.amount,unit:q.unit}))}>{q.label} · {q.amount} {getUnitLabel(q.unit,language)}</Button>)}</div>}
            <pre className="mt-2 whitespace-pre-wrap break-words text-xs font-sans max-h-40 overflow-auto">{ocrText}</pre></details>}
        </div>}
        <p className="text-xs text-muted-foreground" data-testid="quick-scan-confirm-help">{t(pending.identity.requiresQuantity?"quick_scan_confirm_variable":"quick_scan_confirm_pack")}</p>
        {!editing && <p role="status" className="text-sm">{t(stage==="saving"||stage==="linking"?"scanner_working":stage==="retryLink"?"quick_scan_link_retry":"quick_scan_save_retry")}</p>}
      </div>
      </div>
      <DialogFooter className="shrink-0 grid grid-cols-2 gap-2 border-t bg-card pt-3 sm:grid-cols-3">
        <Button type="button" variant="outline" className="min-h-11 col-span-2 sm:col-span-1" disabled={busy} onClick={closeByChoice}>{t(stage==="retryLink"||stage==="retrySave"?"quick_scan_exit":"common_cancel")}</Button>
        {editing ? <><Button type="button" variant="outline" disabled={!valid} className="whitespace-normal min-h-11" onClick={()=>submit(false)}>{t("quick_scan_save")}</Button><Button type="button" disabled={!valid} className="whitespace-normal min-h-11" onClick={()=>submit(true)} data-testid="quick-scan-save-next">{t("quick_scan_save_next")}</Button></> :
          <Button type="button" className="min-h-11 col-span-2" disabled={busy} onClick={()=>submit(frozen.current?.next??false)}>{t("barcode_catalog_retry")}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
