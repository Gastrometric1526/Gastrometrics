"use client"

/**
 * Ajustes del POS (docs/268): el plano del salón (áreas y mesas que se arrastran) y los
 * extras con precio. Qué se vende sale de los menús creados y de Mis Recetas (docs/271).
 *
 * Plano base y cambios del día (docs/303, lib/pos-floor-base.ts): se edita la base o el plano
 * de hoy; «Volver al plano base» deshace lo del día y «Guardar hoy como base» lo vuelve fijo.
 * Quien solo tiene «plano del día» (Equipo) edita solo hoy y no ve los extras.
 */

import { useCanSeeCosts } from "@/components/cost-gate"
import { InfoHint } from "@/components/info-hint"
import { useState } from "react"
import { BookOpen, Copy, Plus, RotateCcw, Save, Trash2 } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { baseOf, differsFromBase, editBase, saveTodayAsBase } from "@/lib/pos-floor-base"
import { v4 as uuidv4 } from "uuid"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NumericInput } from "@/components/ui/numeric-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { useLanguage } from "@/contexts/language-context"
import { FloorMap } from "@/components/pos/floor-map"
import { nextTableLabel, shapeSize, snapTable } from "@/lib/pos"
import type { FloorArea, FloorPlan, FloorTable, PosConfig, PosExtra, TableShape } from "@/types/pos"
import type { Recipe } from "@/types/recipe"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import { currentUnitPrice } from "@/lib/recipe-pricing"
import { normalizeSearch } from "@/lib/manual-sales"
import { formatCurrency } from "@/lib/currency"
import { getClassificationLabel } from "@/lib/classification-labels"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const NONE = "__none__"

export function PosSettings({
  plan,
  config,
  recipes,
  areaId,
  onArea,
  onPlan,
  onConfig,
  mainFloor = null,
  mainExtras = [],
  canSettings = true,
  busyTableIds = [],
  onRestoreBase,
}: {
  plan: FloorPlan
  config: PosConfig
  recipes: Recipe[]
  areaId: string
  onArea: (id: string) => void
  onPlan: (plan: FloorPlan) => void
  onConfig: (config: PosConfig) => void
  /** Plano y extras del POS del espacio principal (de antes de docs/276), para traerlos aquí. */
  mainFloor?: FloorPlan | null
  mainExtras?: PosExtra[]
  /** Ajustes completos (base y extras); sin esto, solo el plano de hoy (docs/303). */
  canSettings?: boolean
  /** Mesas con cuenta abierta: no se pueden borrar. */
  busyTableIds?: string[]
  onRestoreBase?: () => void
}) {
  const { t, language } = useLanguage()
  const [confirm, confirmDialog] = useConfirmDialog()
  const seeCosts = useCanSeeCosts() // docs/304
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const now = () => new Date().toISOString()
  // Qué se edita: la base o el plano de hoy (docs/303).
  const changedToday = differsFromBase(plan)
  const [modeChoice, setMode] = useState<"base" | "today" | null>(null)
  const mode: "base" | "today" = !canSettings ? "today" : modeChoice ?? (changedToday ? "today" : "base")
  const cur: { areas: FloorArea[]; tables: FloorTable[] } = mode === "base" ? baseOf(plan) : { areas: plan.areas, tables: plan.tables }
  const put = (areas: FloorArea[], tables: FloorTable[]) => {
    if (mode === "base") return onPlan(editBase(plan, { areas, tables }))
    // El primer cambio del día guarda antes la base (planos de antes de docs/303 no la tienen).
    const withBase = plan.base ? plan : saveTodayAsBase(plan)
    onPlan({ ...withBase, areas, tables, updatedAt: now() })
  }
  const busy = new Set(busyTableIds)
  const area = cur.areas.find((a) => a.id === areaId) ?? cur.areas[0]
  const tables = cur.tables.filter((tb) => tb.areaId === area?.id)
  const selected = cur.tables.find((tb) => tb.id === selectedId) ?? null
  const asPlan = { ...plan, areas: cur.areas, tables: cur.tables }
  const classifications = [...new Set(recipes.map((r) => r.classification).filter(Boolean))].sort()

  const putTable = (table: FloorTable) => put(cur.areas, cur.tables.map((tb) => (tb.id === table.id ? snapTable(table) : tb)))
  const addTable = (shape: TableShape) => {
    const size = shapeSize(shape, 4)
    const table = snapTable({ id: uuidv4(), areaId: area.id, label: nextTableLabel(asPlan), shape, seats: 4, x: 40, y: 40, ...size })
    put(cur.areas, [...cur.tables, table])
    setSelectedId(table.id)
  }
  const duplicate = (table: FloorTable) => {
    const copy = snapTable({ ...table, id: uuidv4(), label: nextTableLabel(asPlan), x: table.x + 40, y: table.y + 40 })
    put(cur.areas, [...cur.tables, copy])
    setSelectedId(copy.id)
  }
  const removeTable = async (table: FloorTable) => {
    if (busy.has(table.id)) return
    if (!(await confirm(t("pos_table_delete_confirm").replace("{label}", table.label)))) return
    put(cur.areas, cur.tables.filter((tb) => tb.id !== table.id))
    setSelectedId(null)
  }
  const addArea = () => {
    const id = uuidv4()
    put([...cur.areas, { id, name: t("pos_area_new_name").replace("{n}", String(cur.areas.length + 1)) }], cur.tables)
    onArea(id)
  }
  const renameArea = (name: string) => put(cur.areas.map((a) => (a.id === area.id ? { ...a, name } : a)), cur.tables)
  const areaBusy = !!area && cur.tables.some((tb) => tb.areaId === area.id && busy.has(tb.id))
  const removeArea = async () => {
    if (cur.areas.length <= 1 || areaBusy) return
    if (!(await confirm(t("pos_area_delete_confirm").replace("{name}", area.name)))) return
    const rest = cur.areas.filter((a) => a.id !== area.id)
    put(rest, cur.tables.filter((tb) => tb.areaId !== area.id))
    onArea(rest[0].id)
  }
  const saveAsBase = async () => {
    if (!(await confirm(t("pos_floor_save_base_confirm")))) return
    onPlan(saveTodayAsBase(plan))
    setMode("base")
  }

  // docs/276: traer el plano del espacio principal a este negocio. Los extras que no existan se
  // agregan; su receta se conserva solo si existe en este negocio (los ids son por negocio).
  const importMain = async () => {
    if (!mainFloor) return
    if (!(await confirm(t("pos_import_main_confirm")))) return
    onPlan({ ...mainFloor, updatedAt: now() })
    const known = new Set(config.extras.map((e) => e.name.trim().toLowerCase()))
    const recipeIds = new Set(recipes.map((r) => r.id))
    const added = mainExtras
      .filter((e) => e.name.trim() && !known.has(e.name.trim().toLowerCase()))
      .map((e) => ({ ...e, id: uuidv4(), recipeId: e.recipeId && recipeIds.has(e.recipeId) ? e.recipeId : null }))
    if (added.length) onConfig({ ...config, extras: [...config.extras, ...added], updatedAt: now() })
    if (mainFloor.areas[0]) onArea(mainFloor.areas[0].id)
  }
  const putExtra = (extra: PosExtra) => onConfig({ ...config, extras: config.extras.map((e) => (e.id === extra.id ? extra : e)), updatedAt: now() })
  const addExtra = () => onConfig({ ...config, extras: [...config.extras, { id: uuidv4(), name: "", price: 0, recipeId: null, classifications: [] }], updatedAt: now() })
  // Extra desde una receta (docs/274): nombre y precio de la receta, y su costo cuenta solo.
  const [recipePickerOpen, setRecipePickerOpen] = useState(false)
  const [recipeQuery, setRecipeQuery] = useState("")
  const addExtraFromRecipe = (r: Recipe) => {
    onConfig({ ...config, extras: [...config.extras, { id: uuidv4(), name: r.name, price: currentUnitPrice(r), recipeId: r.id, classifications: [] }], updatedAt: now() })
    setRecipePickerOpen(false)
    setRecipeQuery("")
  }
  const pickable = recipes
    .filter((r) => !recipeQuery.trim() || normalizeSearch(r.name).includes(normalizeSearch(recipeQuery)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const removeExtra = async (extra: PosExtra) => {
    if (!(await confirm(t("pos_extra_delete_confirm").replace("{name}", extra.name || t("pos_extras_title"))))) return
    onConfig({ ...config, extras: config.extras.filter((e) => e.id !== extra.id), updatedAt: now() })
  }

  return (
    <div className="space-y-6">
      {confirmDialog}
      <Dialog open={recipePickerOpen} onOpenChange={setRecipePickerOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>{t("pos_extra_pick_title")}</DialogTitle>
            <DialogDescription>{t("pos_extra_pick_desc")}</DialogDescription>
          </DialogHeader>
          <Input value={recipeQuery} onChange={(e) => setRecipeQuery(e.target.value)} placeholder={t("ventas_search_placeholder")} autoFocus />
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
            {pickable.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("ventas_search_empty")}</p>
            ) : (
              pickable.map((r) => {
                const used = config.extras.some((x) => x.recipeId === r.id)
                const price = currentUnitPrice(r)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => addExtraFromRecipe(r)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition hover:border-primary"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{r.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {r.classification === SUBRECIPE_CLASSIFICATION ? t("pos_extra_subrecipe") : getClassificationLabel(r.classification as never, language)}
                        {used ? ` · ${t("pos_extra_already")}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                      {seeCosts && <span className="block">{t("pos_extra_cost_short").replace("{amount}", formatCurrency(r.costPerServing || 0))}</span>}
                      {price > 0 && <span className="block">{t("pos_extra_price_short").replace("{amount}", formatCurrency(price))}</span>}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("pos_settings_floor_title")} {" "}<InfoHint about={t("pos_settings_floor_title")}>{t("pos_settings_floor_desc")}</InfoHint></CardTitle>
          {/* Plano base y cambios del día (docs/303). */}
          <div className="space-y-3 pt-2" data-tour="salon-floor-base">
            {canSettings && (
              <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label={t("pos_floor_mode_label")}>
                <Button size="sm" variant={mode === "base" ? "secondary" : "ghost"} className="h-9" onClick={() => setMode("base")} aria-pressed={mode === "base"}>
                  {t("pos_floor_mode_base")}
                </Button>
                <Button size="sm" variant={mode === "today" ? "secondary" : "ghost"} className="h-9" onClick={() => setMode("today")} aria-pressed={mode === "today"}>
                  {t("pos_floor_mode_today")}
                </Button>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              {mode === "base"
                ? changedToday
                  ? t("pos_floor_editing_base_changed")
                  : t("pos_floor_editing_base")
                : changedToday
                  ? t("pos_floor_editing_today_changed")
                  : t("pos_floor_editing_today")}
            </p>
            {(changedToday || canSettings) && (
              <div className="flex flex-wrap gap-2">
                {changedToday && onRestoreBase && (
                  <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={onRestoreBase}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t("pos_floor_restore")}
                  </Button>
                )}
                {changedToday && canSettings && (
                  <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={saveAsBase}>
                    <Save className="h-3.5 w-3.5" />
                    {t("pos_floor_save_base")}
                  </Button>
                )}
              </div>
            )}
            {canSettings && (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={!!plan.resetDaily} onCheckedChange={(v) => onPlan({ ...plan, resetDaily: v === true, updatedAt: now() })} className="mt-0.5" />
                <span>
                  <span className="block font-medium">{t("pos_floor_reset_daily")}</span>
                  <span className="block text-xs text-muted-foreground">{t("pos_floor_reset_daily_desc")}</span>
                </span>
              </label>
            )}
          </div>
          {mainFloor && canSettings && (
            <div className="pt-2">
              <Button size="sm" variant="outline" onClick={importMain}>
                {t("pos_import_main_button")}
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {cur.areas.map((a) => (
              <Button key={a.id} size="sm" variant={a.id === area?.id ? "selected" : "outline"} onClick={() => onArea(a.id)}>
                {a.name}
              </Button>
            ))}
            <Button size="sm" variant="outline" className="gap-1.5" onClick={addArea}>
              <Plus className="h-3.5 w-3.5" />
              {t("pos_area_add")}
            </Button>
          </div>
          {area && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("pos_area_name")}</span>
                <Input value={area.name} maxLength={30} onChange={(e) => renameArea(e.target.value)} className="w-56" />
              </label>
              {cur.areas.length > 1 && (
                <Button size="sm" variant="outline" className="gap-1.5" onClick={removeArea} disabled={areaBusy} title={areaBusy ? t("pos_floor_busy_area") : undefined}>
                  <Trash2 className="h-3.5 w-3.5" />
                  {t("pos_area_delete")}
                </Button>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {(["square", "round", "rect"] as TableShape[]).map((s) => (
              <Button key={s} size="sm" variant="outline" className="gap-1.5" onClick={() => addTable(s)}>
                <Plus className="h-3.5 w-3.5" />
                {t(`pos_add_table_${s}` as "pos_add_table_square")}
              </Button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
            <FloorMap tables={tables} orders={new Map()} mode="edit" selectedId={selectedId} onSelect={setSelectedId} onMove={putTable} />
            <div className="rounded-lg border border-border p-4 space-y-3 h-fit">
              {!selected ? (
                <p className="text-sm text-muted-foreground">{t("pos_settings_pick_table")}</p>
              ) : (
                <>
                  <p className="text-sm font-semibold">{t("pos_table_title").replace("{label}", selected.label)}</p>
                  <label className="space-y-1 block">
                    <span className="text-xs text-muted-foreground">{t("pos_table_label")}</span>
                    <Input value={selected.label} onChange={(e) => putTable({ ...selected, label: e.target.value.slice(0, 12) })} />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs text-muted-foreground">{t("pos_table_shape")}</span>
                    <Select value={selected.shape} onValueChange={(v) => putTable({ ...selected, shape: v as TableShape, ...shapeSize(v as TableShape, selected.seats) })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["square", "round", "rect"] as TableShape[]).map((s) => (
                          <SelectItem key={s} value={s}>
                            {t(`pos_shape_${s}` as "pos_shape_square")}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs text-muted-foreground">{t("pos_table_seats")}</span>
                    <Input type="number" min={1} max={20} value={selected.seats} onChange={(e) => putTable({ ...selected, seats: Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 1))) })} />
                  </label>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => duplicate(selected)}>
                      <Copy className="h-3.5 w-3.5" />
                      {t("pos_table_duplicate")}
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => removeTable(selected)} disabled={busy.has(selected.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                      {t("pos_table_delete")}
                    </Button>
                  </div>
                  {busy.has(selected.id) && <p className="text-xs text-muted-foreground">{t("pos_floor_busy_table")}</p>}
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {canSettings && (
      <Card data-tour="salon-extras">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">{t("pos_extras_title")} {" "}<InfoHint about={t("pos_extras_title")}>{t("pos_settings_extras_desc")}</InfoHint></CardTitle>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            <Button size="sm" className="gap-1.5" onClick={() => setRecipePickerOpen(true)} disabled={recipes.length === 0}>
              <BookOpen className="h-3.5 w-3.5" />
              {t("pos_extra_add_recipe")}
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={addExtra}>
              <Plus className="h-3.5 w-3.5" />
              {t("pos_extra_add_custom")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {config.extras.length === 0 && <p className="text-sm text-muted-foreground">{t("pos_settings_extras_empty")}</p>}
          {config.extras.map((e) => (
            <div key={e.id} className="rounded-lg border border-border p-3 space-y-2">
              <div className="grid gap-2 sm:grid-cols-[1fr_120px_1fr_auto] items-end">
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">{t("pos_extra_name")}</span>
                  <Input value={e.name} maxLength={40} onChange={(ev) => putExtra({ ...e, name: ev.target.value })} placeholder={t("pos_extra_name_placeholder")} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">{t("pos_extra_price")}</span>
                  <NumericInput value={e.price || ""} onChange={(v) => putExtra({ ...e, price: Math.max(0, v) })} placeholder="0" />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">{t("pos_extra_recipe")}</span>
                  <Select
                    value={e.recipeId ?? NONE}
                    onValueChange={(v) => {
                      const r = recipes.find((x) => x.id === v)
                      // Al unir una receta a un extra sin nombre ni precio, se llenan con los de la receta.
                      putExtra({ ...e, recipeId: v === NONE ? null : v, name: e.name || r?.name || "", price: e.price || (r ? currentUnitPrice(r) : 0) })
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>{t("pos_extra_recipe_none")}</SelectItem>
                      {recipes.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <Button size="icon" variant="outline" onClick={() => removeExtra(e)} aria-label={t("pos_extra_delete")}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("pos_extra_where")}</span>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant={e.classifications.length === 0 ? "selected" : "outline"} className="h-7" onClick={() => putExtra({ ...e, classifications: [] })}>
                    {t("pos_extra_where_all")}
                  </Button>
                  {classifications.map((c) => {
                    const on = e.classifications.includes(c)
                    return (
                      <Button
                        key={c}
                        size="sm"
                        variant={on ? "selected" : "outline"}
                        className="h-7"
                        onClick={() => putExtra({ ...e, classifications: on ? e.classifications.filter((x) => x !== c) : [...e.classifications, c] })}
                      >
                        {getClassificationLabel(c as never, language)}
                      </Button>
                    )
                  })}
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
      )}
    </div>
  )
}
