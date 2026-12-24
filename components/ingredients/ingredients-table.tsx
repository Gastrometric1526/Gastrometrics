"use client"

import { useCanSeeCosts } from "@/components/cost-gate"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Edit, Trash2, Lock, CircleHelp, Info, Wine } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import type { Ingredient, Presentation, Unit } from "@/types/ingredient"
import { units, presentations, unitAbbreviations } from "@/types/ingredient"
import { convertIngredientUnit, crossesMassVolume, unitFactor } from "@/lib/unit-change"
import { persistUnitChangeSideEffects } from "@/lib/storage/unit-change"
import { useToast } from "@/hooks/use-toast"
import { formatCurrency } from "@/lib/currency"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { getCategoryMermaPercentage } from "@/lib/merma-categories"
import { getPriceChangeHistory } from "@/lib/recalculate"
import { priceTrends90d } from "@/lib/ingredient-price-trends"
import { useLanguage } from "@/contexts/language-context"
import { getCategoryLabel, getUnitLabel, getUnitLabelFor, getPresentationLabel } from "@/lib/ingredient-labels"
import { openOnActivate } from "@/components/detail-panel"
import { isBeverageCategory } from "@/lib/beverage"
import { SellByServingDialog } from "@/components/beverage/sell-by-serving-dialog"
import { formatUnitPrice } from "@/lib/currency"
import { formatDate } from "@/lib/date-format"
import { DietIcon } from "@/components/icons/diet-icon"
import { allergenLabelKey, type AllergenKey } from "@/lib/allergens"

// Tendencia de precio a 90 días (docs/04 del paquete de diseño: "el cambio de precio
// a 90 días se muestra como barra fina, no como número suelto"). Usa el historial real
// de cambios de precio que ya registra updateIngredientPriceAndRecalculate() (ver
// lib/recalculate.ts) — no es un dato inventado, es el mismo historial que ya se
// muestra como gráfica en /estadisticas, solo acotado a los últimos 90 días y resumido
// en un porcentaje por ingrediente en vez de una gráfica completa.
type Props = {
  // Items to display (already filtered/sorted in the parent)
  items: Ingredient[]
  // Full source array for persistence updates
  allItems: Ingredient[]
  /** Full filtered selection scope, not only the currently visible page. */
  selectionScope?: readonly string[]
  businessId?: string | null
  onEdit: (ingredient: Ingredient) => void
  onDelete: (ingredient: Ingredient) => void
  onChange?: (updated: Ingredient[]) => void
  // Se dispara solo cuando el usuario cambia la unidad de un ingrediente individual desde
  // esta tabla — a diferencia de onChange, que cubre cualquier edición. El padre lo usa para
  // devolver el switch métrico/imperial a su posición neutral (ya no todos los ingredientes
  // comparten el mismo sistema de unidades).
  onUnitChange?: () => void
  mermaSystemEnabled?: boolean
  /** Clic o toque en la fila: abre el panel de acciones del ingrediente (docs/219). */
  onOpenDetails?: (ingredient: Ingredient) => void
  /** Selección múltiple (docs/345): con esto, la fila se elige en vez de abrir el panel. */
  selection?: { ids: Set<string>; toggle: (id: string) => void; setAll: (ids: string[]) => void; clear: () => void }
}

export function IngredientsTable({
  items,
  allItems,
  selectionScope,
  businessId,
  onEdit,
  onDelete,
  onChange,
  onUnitChange,
  mermaSystemEnabled,
  onOpenDetails,
  selection,
}: Props) {
  const { t, language } = useLanguage()
  // Precios de compra y por unidad solo para quien puede ver costos (docs/304).
  const seeCosts = useCanSeeCosts()
  const { toast } = useToast()
  const [wacInfoIngredientId, setWacInfoIngredientId] = useState<string | null>(null)
  // "Vender por copa / botella" (docs/136) — solo en ingredientes con categoría de barra.
  const [sellIngredient, setSellIngredient] = useState<Ingredient | null>(null)
  const [historyTick, setHistoryTick] = useState(0)
  useEffect(() => {
    const refresh = () => setHistoryTick((n) => n + 1)
    window.addEventListener("priceRecalculated", refresh)
    window.addEventListener("storage", refresh)
    return () => { window.removeEventListener("priceRecalculated", refresh); window.removeEventListener("storage", refresh) }
  }, [])
  const minute = Math.floor(Date.now()/60_000)
  const trends = useMemo(() => seeCosts ? priceTrends90d(getPriceChangeHistory(businessId || "main")) : new Map(), [businessId, allItems, seeCosts, historyTick, minute])
  const scopeIds = useMemo(() => selectionScope ?? items.map((i) => i.id), [selectionScope, items])
  const wacInfoIngredient = wacInfoIngredientId ? allItems.find((i) => i.id === wacInfoIngredientId) || null : null
  const persist = useCallback(
    (updated: Ingredient[]) => {
      // Notify other views
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("ingredientsUpdated", {
            detail: {
              businessId: businessId || "main",
              action: "update",
            },
          }),
        )
      }
      onChange?.(updated)
    },
    [businessId, onChange],
  )

  const updateById = useCallback(
    (id: string, updater: (ing: Ingredient) => Ingredient) => {
      const updated = allItems.map((ing) => (ing.id === id ? updater(ing) : ing))
      persist(updated)
    },
    [allItems, persist],
  )

  const handleUnitChange = useCallback(
    (ingredient: Ingredient, newUnit: Unit) => {
      if (ingredient.unit === newUnit) return
      // De/hacia «unidad» no hay conversión posible: se conserva el número (como antes).
      // Entre masas y volúmenes se convierte el ingrediente, sus líneas de receta, el
      // inventario y su historial, sin cambiar ningún costo (docs/187). Antes las recetas
      // quedaban con la cantidad vieja leída en la unidad nueva.
      const factor = unitFactor(ingredient.unit, newUnit) ?? 1
      updateById(ingredient.id, (ing) => convertIngredientUnit(ing, newUnit, factor))
      if (factor !== 1) {
        // Recetas, inventario e historial: si no se guardan, se avisa (docs/204; antes el error quedaba sin manejar).
        persistUnitChangeSideEffects([{ ingredientId: ingredient.id, newUnit, factor }], businessId).catch((error) => {
          console.error("[ingredients-table] No se pudo guardar el cambio de unidad:", error)
          toast({ title: t("ingredientes_toast_unit_change_error"), variant: "destructive" })
        })
      }
      // Peso ⇄ volumen con 1 L = 1 kg (docs/305): exacto solo para el agua; se avisa.
      if (crossesMassVolume(ingredient.unit, newUnit)) {
        toast({ title: t("ingredientes_toast_density_title"), description: t("ingredientes_toast_density_desc") })
      }
      onUnitChange?.()
    },
    [updateById, onUnitChange, businessId, toast, t],
  )

  const handlePresentationChange = useCallback(
    (ingredient: Ingredient, newPresentation: Presentation) => {
      updateById(ingredient.id, (ing) => ({
        ...ing,
        presentation: newPresentation,
        metadata: {
          ...ing.metadata,
          updatedAt: new Date().toISOString(),
          version: (ing.metadata?.version || 0) + 1,
        },
      }))
    },
    [updateById],
  )

  const getMermaStatus = (ingredient: Ingredient) => {
    if (!mermaSystemEnabled) return null

    const mermaData = ingredient.merma

    // Si tiene merma habilitada explícitamente
    if (mermaData?.enabled) {
      return mermaData.useGlobal ? "global" : "custom"
    }

    // Si no tiene merma habilitada, verificar si la categoría tiene merma por defecto
    const categoryPercentage = getCategoryMermaPercentage(ingredient.category)
    if (categoryPercentage > 0) {
      return "global" // La categoría tiene merma global por defecto
    }

    // No tiene merma
    return null
  }

  const renderMermaIndicator = (ingredient: Ingredient) => {
    const status = getMermaStatus(ingredient)
    if (!status) return null

    const globalPercentage = getCategoryMermaPercentage(ingredient.category)

    switch (status) {
      case "global":
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-sm border border-border text-xs font-semibold text-muted-foreground">
                G
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>
                {t("ingredientes_tooltip_merma_global")}: {ingredient.merma?.globalPercentage || globalPercentage}%
              </p>
            </TooltipContent>
          </Tooltip>
        )
      case "custom":
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-sm border border-foreground text-xs font-semibold text-foreground">
                P
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>
                {t("ingredientes_tooltip_merma_custom")}:{" "}
                {ingredient.merma?.customPercentage || ingredient.merma?.customValue || 0}
                {ingredient.merma?.customType === "percentage" ? "%" : ` ${t("ingredientes_units_suffix")}`}
              </p>
            </TooltipContent>
          </Tooltip>
        )
      default:
        return null
    }
  }

  return (
    <TooltipProvider>
      <div className="max-w-full overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" role="region" aria-label={t("ingredientes_page_title")} tabIndex={0}>
        {mermaSystemEnabled && (
          // Una línea discreta (docs/371): el estado ya se ve arriba; aquí solo qué significan G y P.
          <p className="px-4 pb-2 pt-3 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{t("ingredientes_merma_banner_active_title")}</span>
            {" · "}
            {t("ingredientes_table_merma_banner_desc")}
          </p>
        )}

        {selection && (
          <label className="flex items-center gap-3 p-3 border-b border-border md:hidden">
            <Checkbox className="h-5 w-5" aria-label={t("bulk_select_all")} checked={scopeIds.length>0&&scopeIds.every((id)=>selection.ids.has(id))} onCheckedChange={(v)=>v===true?selection.setAll([...scopeIds]):selection.clear()} />
            <span className="text-sm">{t("bulk_select_all")}</span>
          </label>
        )}
        <table className={`block md:table w-full ${seeCosts ? "md:min-w-[1200px]" : "md:min-w-[940px]"}`}>
          <thead className="hidden md:table-header-group border-b border-border">
            <tr>
              {selection && (
                <th className="w-14 pl-4 pr-2 py-2 text-center">
                  <Checkbox
                    className="h-5 w-5"
                    aria-label={t("bulk_select_all")}
                    checked={scopeIds.length > 0 && scopeIds.every((id) => selection.ids.has(id))}
                    onCheckedChange={(v) => (v === true ? selection.setAll([...scopeIds]) : selection.clear())}
                  />
                </th>
              )}
              <th className="h-10 whitespace-nowrap px-4 py-2 text-left text-xs font-medium text-muted-foreground w-[14%]">
                {t("ingredientes_col_category")}
              </th>
              <th className="h-10 whitespace-nowrap px-4 py-2 text-left text-xs font-medium text-muted-foreground w-[18%]">
                {t("ingredientes_col_name")}
              </th>
              <th className="h-10 whitespace-nowrap px-4 py-2 text-center text-xs font-medium text-muted-foreground w-[10%]">
                {t("ingredientes_field_presentation_label")}
              </th>
              <th className="h-10 whitespace-nowrap px-4 py-2 text-center text-xs font-medium text-muted-foreground w-[8%]">
                {t("ingredientes_col_unit")}
              </th>
              {seeCosts && (
              <th className="h-10 whitespace-nowrap px-4 py-2 text-center text-xs font-medium text-muted-foreground w-[12%]">
                {t("ingredientes_col_purchase_price")}
              </th>
              )}
              <th className="h-10 whitespace-nowrap px-4 py-2 text-center text-xs font-medium text-muted-foreground w-[10%]">
                {t("ingredientes_col_net_content")}
              </th>
              {seeCosts && (
              <th className="h-10 whitespace-nowrap px-4 py-2 text-center text-xs font-medium text-muted-foreground w-[12%]">
                {t("ingredientes_col_price_per_unit")}
              </th>
              )}
              <th className="h-10 whitespace-nowrap px-4 py-2 text-center text-xs font-medium text-muted-foreground w-[10%]">
                {t("ingredientes_col_supplier")}
              </th>
              <th className="h-10 whitespace-nowrap px-4 py-2 text-center text-xs font-medium text-muted-foreground w-[6%]">
                {t("ingredientes_col_actions")}
              </th>
            </tr>
          </thead>
          <tbody className="block divide-y divide-border md:table-row-group">
            {items.map((ingredient) => {
              const purchasePrice = ingredient.pricing?.purchasePrice || 0
              const netContent = ingredient.pricing?.netContent || 0
              const pricePerUnit = ingredient.pricing?.pricePerUnit || (netContent > 0 ? purchasePrice / netContent : 0)
              const weightedAverageCost = ingredient.pricing?.weightedAverageCost

              // Check if unit is"unidad"(should be locked)
              const isUnitLocked = ingredient.unit === "unidad"

              // Check if presentation is already selected (should be locked)
              const isPresentationLocked = Boolean(ingredient.presentation)

              return (
                <tr
                  key={ingredient.id}
                  data-ingredient-row={ingredient.id}
                  {...(selection
                    ? openOnActivate(() => selection.toggle(ingredient.id))
                    : onOpenDetails
                      ? openOnActivate(() => onOpenDetails(ingredient))
                      : {})}
                  aria-selected={selection ? selection.ids.has(ingredient.id) : undefined}
                  className={`grid grid-cols-2 gap-2 min-w-0 p-3 md:table-row md:p-0 transition-colors hover:bg-accent/60 ${onOpenDetails || selection ? "cursor-pointer" : ""} ${
                    selection?.ids.has(ingredient.id) ? "bg-primary-soft" : ""
                  }`}
                >
                  {selection && (
                    <td className="min-w-0 py-1 text-left md:w-14 md:pl-4 md:pr-2 md:py-3 md:text-center" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        className="h-5 w-5"
                        aria-label={t("bulk_select_item").replace("{name}", ingredient.name)}
                        checked={selection.ids.has(ingredient.id)}
                        onCheckedChange={() => selection.toggle(ingredient.id)}
                      />
                    </td>
                  )}
                  {/* Categoría */}
                  <td className="min-w-0 px-1 py-1 md:px-4 md:py-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`min-w-0 break-words text-sm ${
                          ingredient.category === "Sub Receta / produccion (Mise en place)" ? "font-semibold text-foreground" : "text-muted-foreground"
                        }`}
                      >
                        {getCategoryLabel(ingredient.category, language)}
                      </span>
                      {renderMermaIndicator(ingredient)}
                    </div>
                  </td>

                  <td className="col-span-2 min-w-0 px-1 py-1 md:px-4 md:py-3">
                    <span className="font-medium text-foreground text-sm leading-tight break-words">{ingredient.name}</span>
                    {/* Alérgenos marcados (docs/421): se ven en la lista, con su nombre al pasar el mouse. */}
                    {(ingredient.allergens?.length ?? 0) > 0 && (
                      <span className="mt-1 flex flex-wrap items-center gap-1" data-testid="ingredient-row-allergens">
                        {(ingredient.allergens as AllergenKey[]).map((k) => (
                          <span key={k} title={t(allergenLabelKey(k))} className="inline-flex items-center gap-0.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                            <DietIcon k={k} className="h-3.5 w-3.5 text-primary" />
                            <span className="sr-only">{t(allergenLabelKey(k))}</span>
                          </span>
                        ))}
                      </span>
                    )}
                  </td>

                  {/* Presentación (dropdown con bloqueo) */}
                  <td className="min-w-0 px-1 py-1 text-left md:px-4 md:py-3 md:text-center">
                    <span className="mb-1 block text-xs text-muted-foreground md:hidden">{t("ingredientes_field_presentation_label")}</span>
                    {isPresentationLocked ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 rounded-md border border-border w-full min-w-0 md:w-[120px] justify-center mx-auto cursor-help">
                            <Lock className="h-3 w-3 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 break-words [overflow-wrap:anywhere] text-sm font-medium text-foreground">
                              {getPresentationLabel(ingredient.presentation || "", language)}
                            </span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent>
                          <div className="text-center">
                            <p className="font-medium">🔒 {t("ingredientes_tooltip_presentation_locked_title")}</p>
                            <p className="text-xs">{t("ingredientes_tooltip_edit_to_change")}</p>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <Select
                        value={ingredient.presentation || ""}
                        onValueChange={(val) => handlePresentationChange(ingredient, val as Presentation)}
                      >
                        <SelectTrigger className="w-full min-w-0 md:w-auto md:min-w-[120px] mx-auto min-h-11 sm:min-h-9 whitespace-normal gap-1 px-2 sm:px-3 [&>span]:min-w-0 [&>span]:line-clamp-none [&>span]:[overflow-wrap:anywhere] [&>svg]:shrink-0">
                          <SelectValue placeholder={t("ingredientes_select_placeholder")} />
                        </SelectTrigger>
                        <SelectContent>
                          {presentations.map((p) => (
                            <SelectItem key={p} value={p}>
                              {getPresentationLabel(p, language)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </td>

                  {/* Unidad (dropdown con bloqueo especial para"unidad") */}
                  <td className="min-w-0 px-1 py-1 text-left md:px-4 md:py-3 md:text-center">
                    <span className="mb-1 block text-xs text-muted-foreground md:hidden">{t("ingredientes_col_unit")}</span>
                    {isUnitLocked ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 rounded-md border border-border w-full min-w-0 md:w-[100px] justify-center mx-auto cursor-help">
                            <Lock className="h-3 w-3 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 break-words [overflow-wrap:anywhere] text-sm font-medium text-foreground">{getUnitLabel(ingredient.unit, language)}</span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent>
                          <div className="text-center">
                            <p className="font-medium text-destructive">
                              ⚠️ {t("ingredientes_tooltip_unit_locked_title").replace("{unit}", "unidad")}
                            </p>
                            <p className="text-xs">{t("ingredientes_tooltip_unit_locked_desc")}</p>
                            <p className="text-xs">{t("ingredientes_tooltip_edit_to_change")}</p>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <Select
                        value={ingredient.unit}
                        onValueChange={(val) => handleUnitChange(ingredient, val as Unit)}
                      >
                        <SelectTrigger className="w-full min-w-0 md:w-auto md:min-w-[140px] mx-auto min-h-11 sm:min-h-9 whitespace-normal gap-1 px-2 sm:px-3 [&>span]:min-w-0 [&>span]:line-clamp-none [&>span]:[overflow-wrap:anywhere] [&>svg]:shrink-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {units.map((u) => (
                            <SelectItem key={u} value={u}>
                              {getUnitLabel(u, language)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </td>

                  {seeCosts && <td className="min-w-0 px-1 py-1 text-left md:px-4 md:py-3 md:text-center">
                    <span className="mb-1 block text-xs text-muted-foreground md:hidden">{t("ingredientes_col_purchase_price")}</span>
                    <div className="flex flex-col items-start md:items-center">
                      {seeCosts && (
                        <span className="font-semibold text-foreground text-sm">
                          {formatCurrency(Number(purchasePrice.toFixed(2)))}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {ingredient.presentation
                          ? getPresentationLabel(ingredient.presentation, language)
                          : t("ingredientes_no_presentation_label")}
                      </span>
                    </div>
                  </td>}

                  <td className="min-w-0 px-1 py-1 text-left md:px-4 md:py-3 md:text-center">
                    <span className="mb-1 block text-xs text-muted-foreground md:hidden">{t("ingredientes_col_net_content")}</span>
                    <div className="flex flex-col items-start md:items-center">
                      <span className="font-medium text-sm text-foreground">
                        {ingredient.unit === "unidad"
                          ? Math.round(netContent)
                          : // BUG REAL encontrado en vivo (ver docs de sesión): Number(netContent.toFixed(2))
                            // convierte "0.00" de vuelta a texto vía el renderizado de React — un
                            // ingrediente con contenido neto real pero menor a 0,005 (ej. una especia
                            // premium vendida en paquetes de gramos, con el contenido convertido a la
                            // unidad base) se mostraba literalmente como "0", indistinguible de un
                            // ingrediente sin contenido neto configurado. El caso común (valores que sí
                            // redondean a algo distinto de cero) se muestra igual que antes.
                            netContent > 0 && Number(netContent.toFixed(2)) === 0
                            ? netContent.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")
                            : Number(netContent.toFixed(2))}
                      </span>
                      <span className="text-xs text-muted-foreground break-words">{getUnitLabelFor(ingredient.unit, language, netContent)}</span>
                    </div>
                  </td>

                  {seeCosts && (
                  <td className="min-w-0 px-1 py-1 text-left md:px-4 md:py-3 md:text-center">
                    <span className="mb-1 block text-xs text-muted-foreground md:hidden">{t("ingredientes_col_price_per_unit")}</span>
                    <div className="flex flex-col items-start md:items-center">
                      <span className="font-bold text-foreground text-sm break-words">
                        {formatUnitPrice(pricePerUnit)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {t("ingredientes_per_prefix")} {unitAbbreviations[ingredient.unit] || ingredient.unit}
                      </span>
                      {typeof weightedAverageCost === "number" && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => setWacInfoIngredientId(ingredient.id)}
                              className="inline-flex max-w-full flex-wrap items-center gap-1 text-left break-words text-xs text-warning font-medium cursor-pointer mt-0.5 hover:underline"
                            >
                              {t("ingredientes_weighted_avg_label")}:{" "}
                              {formatCurrency(Number(weightedAverageCost.toFixed(2)))}
                              <CircleHelp className="h-3 w-3" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>{t("ingredientes_weighted_avg_tooltip")}</p>
                          </TooltipContent>
                        </Tooltip>
                      )}
                      {(() => {
                        const trend = trends.get(ingredient.id)
                        if (!trend) return null
                        const isUp = trend.pct > 0
                        const barWidth = Math.min(100, Math.abs(trend.pct) * 2)
                        return (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="flex items-center gap-1.5 w-[72px] mt-1 cursor-help">
                                <div className="relative h-1 flex-1 rounded-full bg-secondary overflow-hidden">
                                  <div
                                    className={`absolute inset-y-0 left-0 rounded-full ${isUp ? "bg-destructive" : "bg-success"}`}
                                    style={{ width: `${barWidth}%` }}
                                  />
                                </div>
                                <span
                                  className={`text-xs font-medium tabular-nums shrink-0 ${isUp ? "text-destructive" : "text-success"}`}
                                >
                                  {isUp ? "+" : ""}
                                  {trend.pct.toFixed(0)}%
                                </span>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>{t("ingredientes_price_trend_90d_tooltip").replace("{count}", String(trend.count))}</p>
                            </TooltipContent>
                          </Tooltip>
                        )
                      })()}
                    </div>
                  </td>
                  )}

                  {/* Proveedor */}
                  <td className="min-w-0 px-1 py-1 text-left md:px-4 md:py-3 md:text-center">
                    <span className="mb-1 block text-xs text-muted-foreground md:hidden">{t("ingredientes_col_supplier")}</span>
                    <div className="flex flex-col items-start md:items-center">
                      <span className="min-w-0 break-words text-sm text-foreground font-medium">
                        {ingredient.supplier || t("ingredientes_no_supplier")}
                      </span>
                      {ingredient.metadata?.updatedAt && (
                        <span className="text-xs text-muted-foreground">
                          {t("ingredientes_updated_on_label")}:{" "}
                          {formatDate(ingredient.metadata.updatedAt)}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Acciones - TODOS LOS INGREDIENTES PUEDEN SER ELIMINADOS */}
                  <td className="col-span-2 min-w-0 px-1 py-1 md:px-4 md:py-3">
                    <div className="flex flex-wrap items-center justify-end gap-1 md:justify-center">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onEdit(ingredient)}
                            aria-label={t("ingredientes_tooltip_edit_ingredient")}
                            className="h-11 w-11 sm:h-8 sm:w-8 p-0 hover:bg-info-soft/70 hover:text-info"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>{t("ingredientes_tooltip_edit_ingredient")}</p>
                          {(isUnitLocked || isPresentationLocked) && (
                            <p className="text-xs text-warning">
                              {t("ingredientes_tooltip_edit_unlocks_fields")}
                            </p>
                          )}
                        </TooltipContent>
                      </Tooltip>

                      {isBeverageCategory(ingredient.category) && (ingredient.pricing?.netContent || 0) > 0 && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSellIngredient(ingredient)}
                              aria-label={t("bebidas_sell_button_tooltip")}
                              className="h-11 w-11 sm:h-8 sm:w-8 p-0"
                            >
                              <Wine className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>{t("bebidas_sell_button_tooltip")}</p>
                          </TooltipContent>
                        </Tooltip>
                      )}

                      {/* BOTÓN ELIMINAR PARA TODOS LOS INGREDIENTES - SIN RESTRICCIONES */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onDelete(ingredient)}
                            aria-label={t("ingredientes_tooltip_delete_ingredient")}
                            className="h-11 w-11 sm:h-8 sm:w-8 p-0 hover:bg-danger-soft hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>{t("ingredientes_tooltip_delete_ingredient")}</p>
                          {ingredient.category === "Sub Receta / produccion (Mise en place)" && (
                            <p className="text-xs text-warning">
                              ⚠️ {t("ingredientes_tooltip_delete_subrecipe_warning")}
                            </p>
                          )}
                        </TooltipContent>
                      </Tooltip>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={wacInfoIngredient !== null} onOpenChange={(open) => !open && setWacInfoIngredientId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Info className="h-5 w-5 text-primary" />
              {t("ingredientes_weighted_avg_info_title")}
            </DialogTitle>
          </DialogHeader>
          {wacInfoIngredient && (
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">{t("ingredientes_weighted_avg_info_desc")}</p>
              <div className="p-3 bg-muted/50 rounded border font-mono text-xs">
                {t("ingredientes_weighted_avg_info_formula")}
              </div>
              <div className="p-3 bg-warning-soft rounded-lg border border-warning/30 text-warning">
                {t("ingredientes_weighted_avg_info_current_label")}
                {""}
                <span className="font-bold">
                  {formatCurrency(Number((wacInfoIngredient.pricing?.weightedAverageCost || 0).toFixed(2)))}
                </span>
                {""}
                {t("ingredientes_per_prefix")} {unitAbbreviations[wacInfoIngredient.unit] || wacInfoIngredient.unit}
                {typeof wacInfoIngredient.pricing?.weightedAverageQuantity === "number" && (
                  <>
                    {""}({wacInfoIngredient.pricing.weightedAverageQuantity}{" "}
                    {unitAbbreviations[wacInfoIngredient.unit] || wacInfoIngredient.unit})
                  </>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <SellByServingDialog
        ingredient={sellIngredient}
        businessId={businessId}
        onOpenChange={(open) => {
          if (!open) setSellIngredient(null)
        }}
      />
    </TooltipProvider>
  )
}
