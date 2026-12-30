"use client"

/** Formulario corto de la primera receta en la bienvenida (docs/453). Cálculo en lib/quick-recipe.ts. */

import { useState } from "react"
import { Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { UnitField, toNumber } from "@/components/tools/tool-fields"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency, getCurrentCurrencyCode } from "@/lib/currency"
import { QUICK_UNITS, buildQuickRecipe, quickLineCost, quickUseUnit, type QuickBuyUnit } from "@/lib/quick-recipe"
import { addIngredient } from "@/lib/storage/ingredients"
import { saveRecipe } from "@/lib/storage/recipes"
import { logActivity } from "@/lib/services/activity-log"
import { savedRecipeCreation } from "@/lib/recipe-import/provenance"
import { useAuth } from "@/contexts/auth-context"
import { unitAbbreviations } from "@/types/ingredient"

type Row = { id: number; name: string; bought: string; buyUnit: QuickBuyUnit; paid: string; used: string }
const emptyRow = (id: number): Row => ({ id, name: "", bought: "1", buyUnit: "kilogramos", paid: "", used: "" })
const MAX_ROWS = 8

export function QuickFirstRecipe({ onSaved, onBack, businessId }: { onSaved: () => void; onBack: () => void; businessId?: string | null }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [name, setName] = useState("")
  const [portions, setPortions] = useState("")
  const [rows, setRows] = useState<Row[]>([emptyRow(1), emptyRow(2), emptyRow(3)])
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  // Lo ya guardado si algo falla a mitad: al reintentar no se crea dos veces el mismo ingrediente.
  const [saved, setSaved] = useState<Record<string, string>>({})

  const change = (id: number, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const lines = rows.map((r) => ({ name: r.name, bought: toNumber(r.bought), buyUnit: r.buyUnit, paid: toNumber(r.paid), used: toNumber(r.used) }))
  const built = buildQuickRecipe({ name, portions: toNumber(portions), lines }, getCurrentCurrencyCode())

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!built || saving) return
    setSaving(true)
    setFailed(false)
    const done = { ...saved }
    try {
      for (const [i, ingredient] of built.ingredients.entries()) {
        const key = `${ingredient.name}|${ingredient.unit}|${ingredient.pricing.pricePerUnit}`
        if (!done[key]) {
          await addIngredient(ingredient, businessId ?? "main")
          done[key] = ingredient.id
        }
        built.recipe.ingredients[i].ingredientId = done[key]
      }
      const savedRecipe = await saveRecipe(built.recipe, businessId || "main")
      if (user) logActivity({ user, businessId: businessId && businessId !== "main" ? businessId : null, module: "recetas", entityLabel: savedRecipe.name, ...savedRecipeCreation(savedRecipe, false) })
      onSaved()
    } catch {
      setSaved(done)
      setFailed(true)
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-5" data-testid="quick-recipe">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{t("quick_recipe_title")}</h1>
        <p className="text-muted-foreground">{t("quick_recipe_desc")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
        <div className="space-y-1.5">
          <Label htmlFor="quick-name">{t("quick_recipe_name")}</Label>
          <Input id="quick-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quick-portions">{t("quick_recipe_portions")}</Label>
          <Input id="quick-portions" type="number" inputMode="numeric" min="1" step="1" value={portions} onChange={(e) => setPortions(e.target.value)} />
        </div>
      </div>

      <ol className="space-y-3">
        {rows.map((r, i) => {
          const cost = quickLineCost(lines[i])
          const id = (field: string) => `quick-${r.id}-${field}`
          return (
            <li key={r.id} className="space-y-3 rounded-lg border border-border p-3">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Label htmlFor={id("name")}>
                    {t("tool_scale_ingredient")} {i + 1}
                  </Label>
                  <Input id={id("name")} value={r.name} maxLength={120} onChange={(e) => change(r.id, { name: e.target.value })} />
                </div>
                {rows.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={t("tool_scale_remove")} onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor={id("bought")}>{t("quick_recipe_buy")}</Label>
                  <Input id={id("bought")} type="number" inputMode="decimal" min="0" step="any" value={r.bought} onChange={(e) => change(r.id, { bought: e.target.value })} />
                </div>
                <UnitField label={t("tool_scale_unit")} value={r.buyUnit} units={QUICK_UNITS.map((u) => u.buy)} onChange={(u) => change(r.id, { buyUnit: u as QuickBuyUnit })} />
                <div className="space-y-1.5">
                  <Label htmlFor={id("paid")}>{t("quick_recipe_pay")}</Label>
                  <Input id={id("paid")} type="number" inputMode="decimal" min="0" step="any" value={r.paid} onChange={(e) => change(r.id, { paid: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={id("used")}>{t("quick_recipe_use").replace("{unit}", unitAbbreviations[quickUseUnit(r.buyUnit)])}</Label>
                  <Input id={id("used")} type="number" inputMode="decimal" min="0" step="any" value={r.used} onChange={(e) => change(r.id, { used: e.target.value })} />
                </div>
              </div>
              {cost > 0 && <p className="text-sm text-muted-foreground">{t("quick_recipe_line_cost").replace("{amount}", formatCurrency(cost))}</p>}
            </li>
          )
        })}
      </ol>
      {rows.length < MAX_ROWS && (
        <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setRows((all) => [...all, emptyRow(Math.max(...all.map((x) => x.id)) + 1)])}>
          <Plus className="mr-1.5 h-4 w-4" /> {t("tool_scale_add")}
        </Button>
      )}

      <div className="rounded-lg border border-primary/20 bg-primary/5 p-4" aria-live="polite" data-testid="quick-result">
        {built ? (
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-sm text-muted-foreground">{t("tool_price_unit")}</dt>
              <dd className="text-xl font-semibold tabular-nums text-foreground">{formatCurrency(built.recipe.costPerServing ?? 0)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">{t("hp_demo_suggested")}</dt>
              <dd className="text-xl font-semibold tabular-nums text-foreground">{formatCurrency(built.recipe.unitPrice ?? 0)}</dd>
            </div>
            <dd className="col-span-2 text-xs text-muted-foreground">{t("quick_recipe_price_note")}</dd>
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">{t("quick_recipe_missing")}</p>
        )}
      </div>
      {failed && (
        <p className="text-sm text-destructive" role="alert">
          {t("quick_recipe_error")}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onBack} disabled={saving}>
          {t("welcome_back")}
        </Button>
        <Button type="submit" disabled={!built || saving}>
          {t("quick_recipe_save")}
        </Button>
      </div>
    </form>
  )
}
