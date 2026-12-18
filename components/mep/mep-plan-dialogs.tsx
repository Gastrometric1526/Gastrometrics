"use client"

/**
 * Ventanas para organizar la Mise en Place (docs/431, pedido del dueño):
 * - `MepDayDialog`: qué preparaciones se hacen un día y cuánto de cada una.
 * - `MepMoveDialog`: pasar una preparación a otra estación, aunque no sea la de su clasificación.
 * - `MepAddDialog`: agregar a una estación cualquier receta, esté o no en el menú.
 * El reparto vive en lib/mep-plan.ts.
 */

import { useEffect, useMemo, useState } from "react"
import { ArrowLeft, Check, ChevronRight, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NumericInput } from "@/components/ui/numeric-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { formatDate } from "@/lib/date-format"
import { formatMepAmount, type MepEntry } from "@/lib/mep"
import { scheduledAmount, type MenuMepPlan } from "@/lib/mep-plan"
import { amountWithUnit, shortUnit } from "@/lib/share-text"
import { cn } from "@/lib/utils"
import type { Recipe } from "@/types/recipe"

export interface AreaOption {
  value: string
  label: string
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useLanguage()
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={t("mep_plan_search")} aria-label={t("mep_plan_search")} className="pl-9" />
    </div>
  )
}

/** Lo que falta repartir de una preparación; si ya está todo repartido, el total. */
const suggestedFor = (entry: MepEntry, plan: MenuMepPlan, day: string) => {
  const left = Math.round((entry.amount - scheduledAmount(plan, entry.key, day)) * 1000) / 1000
  return left > 0 ? left : entry.amount
}

export function MepDayDialog({
  open,
  onOpenChange,
  day,
  groups,
  plan,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  day: string
  /** Todo lo que se puede elegir, por estación. */
  groups: { label: string; entries: MepEntry[] }[]
  plan: MenuMepPlan
  onSave: (items: Record<string, number>) => void
}) {
  const { t, language } = useLanguage()
  const [items, setItems] = useState<Record<string, number>>({})
  const [query, setQuery] = useState("")
  useEffect(() => {
    if (!open) return
    setItems({ ...(plan.days[day] ?? {}) })
    setQuery("")
    // Solo al abrir: lo que se va eligiendo no se pisa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, day])

  const shown = useMemo(
    () => groups.map((g) => ({ ...g, entries: g.entries.filter((e) => fold(e.name).includes(fold(query.trim()))) })).filter((g) => g.entries.length),
    [groups, query],
  )
  const visible = shown.flatMap((g) => g.entries)
  const allPicked = visible.length > 0 && visible.every((e) => e.key in items)
  const toggle = (list: MepEntry[], on: boolean) =>
    setItems((prev) => {
      const next = { ...prev }
      for (const e of list) {
        if (!on) delete next[e.key]
        else if (!(e.key in next)) next[e.key] = suggestedFor(e, plan, day)
      }
      return next
    })
  const count = groups.flatMap((g) => g.entries).filter((e) => items[e.key] > 0).length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("mep_day_dialog_title").replace("{date}", formatDate(day))}</DialogTitle>
          <DialogDescription>{t("mep_day_dialog_desc")}</DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-3">
          <SearchBox value={query} onChange={setQuery} />
          <div className="max-h-[40vh] overflow-y-auto rounded-md border border-border sm:max-h-[48vh]" data-testid="mep-day-list">
            {shown.length === 0 && <p className="p-4 text-sm text-muted-foreground">{t("mep_plan_no_results")}</p>}
            {shown.map((g) => (
              <div key={g.label}>
                <p className="sticky top-0 z-10 border-b border-border bg-muted px-3 py-1.5 text-xs font-semibold text-foreground">{g.label}</p>
                <ul className="divide-y divide-border border-b border-border">
                  {g.entries.map((e) => {
                    const picked = e.key in items
                    const elsewhere = scheduledAmount(plan, e.key, day)
                    return (
                      <li key={e.key} className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:gap-3" data-mep-day-row={e.key}>
                        <label className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-3">
                          <Checkbox checked={picked} onCheckedChange={(v) => toggle([e], v === true)} className="h-5 w-5 shrink-0" />
                          <span className="min-w-0">
                            <span className="block break-words text-sm font-medium leading-snug">{e.name}</span>
                            <span className="block text-xs text-muted-foreground">
                              {t("mep_day_total").replace("{amount}", amountWithUnit(e.amount, e.yieldUnit, language, formatMepAmount))}
                              {elsewhere > 0 && ` · ${t("mep_day_elsewhere").replace("{amount}", amountWithUnit(elsewhere, e.yieldUnit, language, formatMepAmount))}`}
                            </span>
                          </span>
                        </label>
                        {picked && (
                          <span className="flex shrink-0 items-center gap-1.5 pb-1 pl-8 sm:pb-0 sm:pl-0">
                            <NumericInput
                              value={items[e.key]}
                              onChange={(n) => setItems((prev) => ({ ...prev, [e.key]: n }))}
                              decimalPlaces={3}
                              aria-label={t("mep_day_amount_of").replace("{name}", e.name)}
                              className="h-10 w-28 text-right tabular-nums sm:w-20"
                            />
                            <span className="w-14 break-words text-xs text-muted-foreground">{shortUnit(e.yieldUnit, language, items[e.key])}</span>
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
          {visible.length > 0 && (
            <Button variant="ghost" size="sm" className="h-9" onClick={() => toggle(visible, !allPicked)}>
              {allPicked ? t("mep_day_pick_none") : t("mep_day_pick_all")}
            </Button>
          )}
        </div>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common_cancel")}
          </Button>
          <Button onClick={() => onSave(items)} data-testid="mep-day-save">
            {t("mep_day_save").replace("{n}", String(count))}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function MepMoveDialog({
  entry,
  onClose,
  areas,
  moved,
  onMove,
}: {
  entry: MepEntry | null
  onClose: () => void
  areas: AreaOption[]
  /** Ya está en una estación elegida a mano: se puede devolver a la suya. */
  moved: boolean
  /** `null` = volver a la de su clasificación. */
  onMove: (area: string | null) => void
}) {
  const { t } = useLanguage()
  return (
    <Dialog open={!!entry} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("mep_move_title").replace("{name}", entry?.name ?? "")}</DialogTitle>
          <DialogDescription>{entry?.extra ? t("mep_move_desc_extra") : t("mep_move_desc")}</DialogDescription>
        </DialogHeader>
        <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-md border border-border" data-testid="mep-move-list">
          {areas.map((a) => {
            const current = entry?.classification === a.value
            return (
              <li key={a.value}>
                <button
                  type="button"
                  disabled={current}
                  onClick={() => onMove(a.value)}
                  className={cn("flex min-h-[48px] w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm", current ? "bg-secondary font-semibold" : "hover:bg-muted")}
                >
                  <span className="min-w-0 break-words">{a.label}</span>
                  {current && <Check className="h-4 w-4 shrink-0 text-primary" aria-label={t("mep_move_current")} />}
                </button>
              </li>
            )
          })}
        </ul>
        {moved && (
          <Button variant="outline" onClick={() => onMove(null)}>
            {t("mep_move_back")}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function MepAddDialog({
  open,
  onOpenChange,
  recipes,
  inMep,
  areas,
  defaultArea,
  onAdd,
  onMoveHere,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  recipes: Recipe[]
  /** Lo que ya está en la MEP: receta → su estación actual. */
  inMep: Map<string, MepEntry>
  areas: AreaOption[]
  defaultArea: string
  onAdd: (recipe: Recipe, amount: number, area: string) => void
  onMoveHere: (entry: MepEntry, area: string) => void
}) {
  const { t, language } = useLanguage()
  const [query, setQuery] = useState("")
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [amount, setAmount] = useState(0)
  const [area, setArea] = useState("")
  useEffect(() => {
    if (!open) return
    setQuery("")
    setRecipe(null)
  }, [open])

  const areaLabel = (value: string) => areas.find((a) => a.value === value)?.label ?? t("mep_no_area")
  const list = useMemo(
    () => recipes.filter((r) => fold(r.name).includes(fold(query.trim()))).sort((a, b) => a.name.localeCompare(b.name)),
    [recipes, query],
  )
  const already = recipe ? inMep.get(recipe.id) : undefined
  const pick = (r: Recipe) => {
    setRecipe(r)
    setAmount(r.yieldAmount > 0 ? r.yieldAmount : 1)
    const first = [defaultArea, inMep.get(r.id)?.classification, r.classification].find((v) => v && areas.some((a) => a.value === v))
    setArea(first ?? "")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{recipe ? recipe.name : t("mep_add_title")}</DialogTitle>
          <DialogDescription>
            {!recipe ? t("mep_add_desc") : already ? t("mep_add_already").replace("{area}", areaLabel(already.classification)) : t("mep_add_amount_desc")}
          </DialogDescription>
        </DialogHeader>
        {!recipe ? (
          <div className="min-w-0 space-y-3">
            <SearchBox value={query} onChange={setQuery} />
            <ul className="max-h-[48vh] divide-y divide-border overflow-y-auto rounded-md border border-border" data-testid="mep-add-list">
              {list.length === 0 && <li className="p-4 text-sm text-muted-foreground">{t("mep_plan_no_results")}</li>}
              {list.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => pick(r)} className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted">
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-medium">{r.name}</span>
                      {inMep.has(r.id) && <span className="block text-xs text-muted-foreground">{t("mep_add_in_area").replace("{area}", areaLabel(inMep.get(r.id)!.classification))}</span>}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-4">
            {!already && (
              <div className="space-y-1.5">
                <Label htmlFor="mep-add-amount">{t("mep_add_amount")}</Label>
                <div className="flex items-center gap-2">
                  <NumericInput id="mep-add-amount" value={amount} onChange={setAmount} decimalPlaces={3} className="h-11 w-32 text-right tabular-nums" />
                  <span className="text-sm text-muted-foreground">{shortUnit(recipe.yieldUnit || "porciones", language, amount)}</span>
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label id="mep-add-area-label">{t("mep_add_area")}</Label>
              <Select value={area} onValueChange={setArea}>
                <SelectTrigger className="h-11 w-full" data-testid="mep-add-area" aria-labelledby="mep-add-area-label">
                  <SelectValue placeholder={t("mep_add_area_placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  {areas.map((a) => (
                    <SelectItem key={a.value} value={a.value}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        {recipe && (
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" className="gap-2" onClick={() => setRecipe(null)}>
              <ArrowLeft className="h-4 w-4" aria-hidden />
              {t("common_back")}
            </Button>
            <Button
              data-testid="mep-add-confirm"
              disabled={!area || (already ? already.classification === area : !(amount > 0))}
              onClick={() => (already ? onMoveHere(already, area) : onAdd(recipe, amount, area))}
            >
              {already ? t("mep_add_move_here") : t("mep_add_confirm")}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
