"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { replacementCandidate } from "@/lib/ingredient-replacement"
import { referencedIngredientIds } from "@/lib/ingredient-recipe-usage"
import { loadReplacementScope, createReplacementPlan, commitReplacement, type ReplacementScope } from "@/lib/storage/ingredient-replacement"
import { formatCurrency } from "@/lib/currency"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"

export function ReplaceIngredientDialog({ userId, businessId, sourceId, onClose }: { userId: string; businessId: string | null; sourceId: string; onClose: () => void }) {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [snapshot, setSnapshot] = useState<ReplacementScope | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [targetId, setTargetId] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    const { data: { subscription } } = getSupabaseBrowserClient().auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== userId) { live.current = false; onClose() }
    })
    loadReplacementScope(userId, businessId).then(s => { if (live.current) {
      setSnapshot(s)
      setSelected(new Set(s.recipes.filter(r => referencedIngredientIds(r).has(sourceId)).map(r => r.id)))
    } }).catch(() => { if (live.current) setError(true) })
    return () => { live.current = false; subscription.unsubscribe() }
  }, [userId, businessId, sourceId])
  const source = snapshot?.ingredients.find(i => i.id === sourceId)
  const candidates = useMemo(() => source ? snapshot!.ingredients.filter(i => replacementCandidate(source, i)).sort((a,b)=>a.name.localeCompare(b.name)) : [], [source, snapshot])
  const direct = useMemo(() => snapshot?.recipes.filter(r => referencedIngredientIds(r).has(sourceId)) ?? [], [snapshot, sourceId])
  const { plan, invalid } = useMemo(() => {
    if (!snapshot || !targetId || !selected.size) return { plan: null, invalid: false }
    try { return { plan: createReplacementPlan(snapshot, sourceId, targetId, selected), invalid: false } }
    catch { return { plan: null, invalid: true } }
  }, [snapshot, sourceId, targetId, selected])
  const save = async () => {
    if (!plan || !snapshot || busy) return
    setBusy(true)
    try {
      await commitReplacement(userId, snapshot, plan)
      if (live.current) { toast({ title: t("ingredient_replace_success") }); onClose() }
    } catch { if (live.current) { setError(true); toast({ title: t("ingredient_replace_error"), variant: "destructive" }) } }
    finally { if (live.current) setBusy(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{t("ingredient_replace_title")}</DialogTitle><DialogDescription>{t("ingredient_replace_description")}</DialogDescription></DialogHeader>
      {error ? <p role="alert" className="text-sm text-destructive">{t("ingredient_replace_error")}</p> : !snapshot ? <p role="status">…</p> : <>
        <label className="grid gap-1 text-sm">{t("ingredient_replace_target")}
          <select className="min-h-11 rounded-md border bg-background px-2" value={targetId} onChange={e => setTargetId(e.target.value)} disabled={busy}>
            <option value="">{t("ingredient_replace_target")}</option>{candidates.map(i => <option key={i.id} value={i.id}>{i.name} · {i.unit}</option>)}
          </select>
        </label>
        {!candidates.length && <p className="text-sm text-muted-foreground">{t("ingredient_replace_invalid")}</p>}
        <div className="flex items-center justify-between"><span className="text-sm">{t("ingredient_replace_selected").replace("{n}", String(selected.size))}</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setSelected(selected.size === direct.length ? new Set() : new Set(direct.map(r => r.id)))}>{selected.size === direct.length ? t("count_sheet_none") : t("count_sheet_all")}</Button></div>
        <div className="max-h-[28dvh] overflow-y-auto border rounded-md">{direct.map(r => <label key={r.id} className="flex gap-3 items-center p-2 min-h-11 border-b last:border-b-0"><Checkbox checked={selected.has(r.id)} disabled={busy} onCheckedChange={v => setSelected(prev => { const next = new Set(prev); if (v) next.add(r.id); else next.delete(r.id); return next })}/><span className="break-words min-w-0">{r.name}</span></label>)}</div>
        {invalid && <p role="alert" className="text-sm text-warning">{t("ingredient_replace_invalid")}</p>}
        {plan && <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-2"><p>{t("ingredient_replace_preview").replace("{n}", String(plan.recipes.length))}</p><ul className="list-disc pl-5">{plan.result.affectedRecipes.map(r => <li key={r.recipeId}>{r.recipeName}: {formatCurrency(r.oldCost)} → {formatCurrency(r.newCost)}</li>)}{plan.result.priceChanges.filter(r=>r.kind==="raised").map(r=>r.kind==="raised"&& <li key={`price-${r.recipeId}`}>{r.recipeName}: {formatCurrency(r.oldPrice)} → {formatCurrency(r.newPrice)} ({t("ingredient_replace_price")})</li>)}</ul><p>{t("ingredient_replace_review_diet")}</p></div>}
      </>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>{t("common_cancel")}</Button><Button disabled={busy || error || !plan} onClick={save}>{t("ingredient_replace_confirm")}</Button></DialogFooter>
    </DialogContent>
  </Dialog>
}
