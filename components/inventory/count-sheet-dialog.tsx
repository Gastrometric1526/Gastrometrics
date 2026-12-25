"use client"

import { markGuidanceFact } from "@/lib/contextual-guidance/client"

import { v4 as uuid } from "uuid"
import { createCountManifestRows, COUNT_SHEET_PREFIX } from "@/lib/inventory-count-manifest"
import { saveCountSheetManifest } from "@/lib/storage/count-sheet-manifest"
import { useEffect, useMemo, useRef, useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { getCategoryLabel } from "@/lib/ingredient-labels"
import { countSheetProducts, countSheetRows, downloadInventoryCountSheet } from "@/lib/pdf/inventory-count-sheet"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { countSheetSessionMatches, loadCountSheetScope } from "@/lib/pdf/count-sheet-scope"
import { hasFeatureAccess, hasPdfAccess } from "@/lib/plan-access"
import { useToast } from "@/hooks/use-toast"
import type { Ingredient } from "@/types/ingredient"
import type { Station } from "@/lib/stations"
const EMPTY_INGREDIENTS: Ingredient[] = []
const EMPTY_STATIONS: Station[] = []

interface Props {
  businessId: string | null
  userId: string
  initialStation: string
  initialCategory: string
  initialMenuId?: string
  onClose: () => void
}

// Mount only while open, with the current filters. All matching rows selected by default.
export function CountSheetDialog({ businessId, userId, initialStation, initialCategory, initialMenuId = "", onClose }: Props) {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [station, setStation] = useState(initialStation)
  const [menuId, setMenuId] = useState(initialMenuId)
  const [category, setCategory] = useState(initialCategory)
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [mode, setMode] = useState<"base" | "pack">("base")
  const [busy, setBusy] = useState(false)
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof loadCountSheetScope>> | null>(null)
  const [loadError, setLoadError] = useState(false)
  const ingredients = snapshot?.ingredients ?? EMPTY_INGREDIENTS
  const stations = snapshot?.stations ?? EMPTY_STATIONS
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    // AuthContext can wait for profile/plan; discard this dialog's data immediately on session switch.
    const { data: { subscription } } = getSupabaseBrowserClient().auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== userId) {
        live.current = false
        setSnapshot(null)
        onClose()
      }
    })
    return () => { live.current = false; subscription.unsubscribe() }
  }, [userId])
  const scopeRef = useRef({ businessId, userId })
  scopeRef.current = { businessId, userId }
  const stillCurrent = () => live.current && scopeRef.current.businessId === businessId && scopeRef.current.userId === userId
  useEffect(() => {
    let alive = true
    loadCountSheetScope(userId, businessId).then(data => {
      if (!alive || !stillCurrent()) return
      setSnapshot(data)
      setStation(current => current === "none" || data.stations.some(s => s.id === current) ? current : "")
      setCategory(current => data.ingredients.some(i => i.category === current) ? current : "")
    }).catch(() => { if (alive && stillCurrent()) setLoadError(true) })
    return () => { alive = false }
  }, [businessId, userId])
  const categories = useMemo(() => [...new Set(ingredients.map(i => i.category))].sort(), [ingredients])
  const menuScope = snapshot?.menuOptions?.find(m => m.id === menuId)
  const rows = useMemo(() => countSheetProducts(ingredients, stations, station, category).filter(i => !menuId || (menuScope?.complete && menuScope.ids.has(i.id))), [ingredients, stations, station, category, menuId, menuScope])
  const selected = rows.filter(row => !excluded.has(row.id))
  const close = () => { live.current = false; onClose() }
  const exportSheet = async () => {
    if (!snapshot || busy || !selected.length || !hasFeatureAccess("inventory") || !hasPdfAccess("inventory", "export")) return
    setBusy(true)
    try {
      const allowed = () => stillCurrent() && hasFeatureAccess("inventory") && hasPdfAccess("inventory", "export")
      const fresh = await loadCountSheetScope(userId, businessId)
      const wanted = new Set(selected.map(row => row.id))
      const freshMenu = fresh.menuOptions.find(m => m.id === menuId)
      const freshRows = countSheetProducts(fresh.ingredients, fresh.stations, station, category).filter(row => wanted.has(row.id) && (!menuId || (freshMenu?.complete && freshMenu.ids.has(row.id))))
      const currentRows = countSheetRows(selected, language, mode)
      const projected = countSheetRows(freshRows, language, mode)
      if (!allowed() || JSON.stringify(currentRows) !== JSON.stringify(projected)) throw new Error("Count sheet scope changed")
      const freshScope = [freshMenu?.name, station === "none" ? t("stations_filter_none") : fresh.stations.find(s => s.id === station)?.name || t("stations_filter_all"), category ? getCategoryLabel(category, language) : t("inventario_filter_all_categories")].filter(Boolean).join(" / ")
      const id = uuid()
      const { toDataURL } = await import("qrcode")
      const qrDataUrl = await toDataURL(COUNT_SHEET_PREFIX + id, { errorCorrectionLevel: "M", margin: 2, width: 300 })
      if (!allowed() || !await countSheetSessionMatches(userId)) throw new Error("Count sheet scope changed")
      await saveCountSheetManifest(userId, businessId, id, createCountManifestRows(freshRows, mode))
      await downloadInventoryCountSheet({ rows: projected, language, businessId, businessName: fresh.businessName, businessLogo: fresh.businessLogo, scope: freshScope, id, qrDataUrl },
        async () => allowed() && await countSheetSessionMatches(userId) && allowed())
      if (stillCurrent() && await countSheetSessionMatches(userId) && stillCurrent()) { markGuidanceFact(userId,businessId,"count-sheet-exported");close() }
    } catch (error) {
      console.error("Count sheet export failed", error)
      if (stillCurrent() && await countSheetSessionMatches(userId).catch(() => false) && stillCurrent()) toast({ title: t(error instanceof Error && error.message === "count-sheet-limit" ? "inventory_manifest_limit" : "inventario_toast_pdf_error_desc"), variant: "destructive" })
    } finally { if (stillCurrent()) setBusy(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open) close() }}>
    <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-xl max-h-[90dvh] flex flex-col overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{t("count_sheet_title")}</DialogTitle>
        <DialogDescription>{t("count_sheet_instruction")}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="count-sheet-station">{t("stations_column")}</Label>
          <select id="count-sheet-station" disabled={busy} className="w-full min-h-11 rounded-md border bg-background px-2" value={station} onChange={e => { setStation(e.target.value); setExcluded(new Set()) }}>
            <option value="">{t("stations_filter_all")}</option>
            {stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="none">{t("stations_filter_none")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="count-sheet-category">{t("inventario_table_category")}</Label>
          <select id="count-sheet-category" disabled={busy} className="w-full min-h-11 rounded-md border bg-background px-2" value={category} onChange={e => { setCategory(e.target.value); setExcluded(new Set()) }}>
            <option value="">{t("inventario_filter_all_categories")}</option>
            {categories.map(c => <option key={c} value={c}>{getCategoryLabel(c, language)}</option>)}
          </select>
        </div>
      </div>
      {(snapshot?.menuOptions?.length || menuId) && <div className="space-y-1">
        <Label htmlFor="count-sheet-menu">{t("inventory_menu_filter")}</Label>
        <select id="count-sheet-menu" disabled={busy} className="min-h-11 w-full rounded-md border bg-background px-2" value={menuId} onChange={e => { setMenuId(e.target.value); setExcluded(new Set()) }}>
          <option value="">{t("inventory_menu_all")}</option>
          {snapshot?.menuOptions?.map(m => <option key={m.id} value={m.id} disabled={!m.complete}>{m.name}</option>)}
        </select>
        {menuId && !menuScope?.complete && <p role="status" className="text-sm text-warning">{t("inventory_menu_incomplete")}</p>}
      </div>}
      <div className="space-y-1">
        <Label htmlFor="count-sheet-mode">{t("count_sheet_count_unit")}</Label>
        <select id="count-sheet-mode" disabled={busy} className="min-h-11 w-full rounded-md border bg-background px-2" value={mode} onChange={e => setMode(e.target.value === "pack" ? "pack" : "base")}>
          <option value="base">{t("count_sheet_base_unit")}</option>
          <option value="pack">{t("count_sheet_presentation_mode")}</option>
        </select>
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span aria-live="polite">{t("count_sheet_selected").replace("{n}", String(selected.length))}</span>
        <Button type="button" variant="outline" disabled={busy || !rows.length} onClick={() => setExcluded(selected.length === rows.length ? new Set(rows.map(r => r.id)) : new Set())}>{selected.length === rows.length ? t("count_sheet_none") : t("count_sheet_all")}</Button>
      </div>
      <div className="max-h-[34dvh] overflow-y-auto rounded-md border p-2">
        {!snapshot ? <p role="status" className="p-2 text-sm text-muted-foreground">{loadError ? t("inventario_toast_pdf_error_desc") : "…"}</p> : rows.length ? rows.map(row => <label key={row.id} className="flex gap-3 items-center min-h-11 px-2 py-1 border-b last:border-b-0 cursor-pointer">
          <Checkbox checked={!excluded.has(row.id)} disabled={busy} onCheckedChange={checked => setExcluded(prev => { const next = new Set(prev); if (checked) next.delete(row.id); else next.add(row.id); return next })} />
          <span className="min-w-0 flex-1 break-words">{row.name} <span className="text-xs text-muted-foreground">{countSheetRows([row], language, mode)[0].countUnit}</span></span>
        </label>) : <p className="p-2 text-sm text-muted-foreground">{t("count_sheet_empty")}</p>}
      </div>
      <DialogFooter>
        <Button type="button" onClick={exportSheet} disabled={!snapshot || busy || !selected.length} data-testid="count-sheet-download" className="min-h-11">{t("count_sheet_download")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
