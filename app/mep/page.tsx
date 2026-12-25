"use client"

/**
 * MEP — Mise en place (docs/202). Pedido del dueño: un documento alineado con el menú que
 * diga qué producir. Arriba se elige el menú; abajo, por paso del menú, cada plato con sus
 * subrecetas debajo como checklist (docs/207: la cantidad es la de ese plato y cada una se abre
 * con su receta completa), y al final el total por subreceta, plegado, para prepararlas juntas. Cada fila
 * muestra solo el nombre y para cuánto; al tocarla se abre con sus ingredientes y cantidades
 * ya escalados, el procedimiento y las observaciones. Se marcan «Listo» (se recuerda en este
 * aparato) y se mandan o descargan como PDF (página 1: la MEP; después, una receta por página).
 * El cálculo vive en lib/mep.ts. Organizar (docs/431): por día se elige qué preparaciones tocan y
 * cuánto; cualquiera puede pasar a otra estación o agregarse sin estar en el menú (lib/mep-plan.ts).
 */

import { AdviceSignal,hasGuidanceFact,markGuidanceFact } from "@/lib/contextual-guidance/client"
import { isExampleRecipeName } from "@/lib/example-seed"
import { NextStepCard } from "@/components/next-step-card"
import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  CalendarDays,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  ExternalLink,
  ListChecks,
  Plus,
  RotateCcw,
  ShoppingCart,
  Trash2,
  UtensilsCrossed,
} from "lucide-react"
import { GmMep } from "@/components/icons/gm-icons" // ícono propio del módulo (docs/307)
import { InfoHint } from "@/components/info-hint"
import { Sidebar } from "@/components/sidebar"
import { AuthGuard } from "@/components/auth-guard"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { ShareDocumentMenu } from "@/components/share-document-menu"
import { MepTour } from "@/components/page-tours"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useFeatureAccess, getAccessBlockReason, hasFeatureAccess } from "@/lib/plan-access"
import { hasPdfAccess, usePdfAccess } from "@/lib/plan-access" // PDF por tipo (docs/303)
import { useMenus, ensureMenusLoaded,useMenusLoaded } from "@/lib/menus"
import { useRecipes, ensureRecipesLoaded,useRecipesLoaded } from "@/lib/storage/recipes"
import { useIngredients, ensureIngredientsLoaded,useIngredientsLoaded } from "@/lib/storage/ingredients"
import { getBusinessById } from "@/lib/storage/businesses"
import { buildMep, flattenDish, formatMepAmount, groupByArea, groupDishesByStep, prepsWithKitchenArea, type MepEntry } from "@/lib/mep"
import { getClassificationLabel } from "@/lib/classification-labels"
import { classifications, SUBRECIPE_CLASSIFICATION, type Classification } from "@/types/recipe"
import { amountWithUnit, mepShareText, shortUnit } from "@/lib/share-text"
import { generateMepPDF, mepPdfFilename } from "@/lib/pdf/mep-pdf-generator"
import { getRecipeStepLabel } from "@/lib/recipe-step-labels"
import { formatDate, formatDayMonth, formatWeekdayDate, toIsoDate } from "@/lib/date-format"
import type { Menu } from "@/lib/types/menus"
import { useStations } from "@/lib/storage/stations"
import { STATION_AREA_PREFIX } from "@/lib/stations"
import { useMepPlan } from "@/lib/storage/mep-plan"
import { applyAreas, copyDay, dayEntries, daysWithWork, extraKey, extrasFrom, menuPlanOf, moveToArea, putExtra, removeExtra, saveDay, type MepDoc } from "@/lib/mep-plan"
import { MepAddDialog, MepDayDialog, MepMoveDialog, type AreaOption } from "@/components/mep/mep-plan-dialogs"
import { DateField } from "@/components/ui/date-field"
import { useBookings } from "@/components/bookings/use-bookings"
import { bookingMenus, isBookingMenu } from "@/lib/booking-production"
import { mepPurchaseTarget, menuEditHref } from "@/lib/mep-navigation"
import { useToast } from "@/hooks/use-toast"

function readDone(key: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || "[]") as string[])
  } catch {
    return new Set()
  }
}

function writeDone(key: string, done: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(done)))
  } catch {
    /* sin almacenamiento: se marca solo en esta sesión */
  }
}

/** Menús con fecha de hoy en adelante primero (el más cercano arriba); luego el resto, recientes primero. */
function sortMenus(menus: Menu[]): Menu[] {
  const today = toIsoDate(new Date())
  return [...menus].sort((a, b) => {
    const au = a.serviceDate && a.serviceDate >= today
    const bu = b.serviceDate && b.serviceDate >= today
    if (au && bu) return (a.serviceDate as string).localeCompare(b.serviceDate as string)
    if (au) return -1
    if (bu) return 1
    return (b.updatedAt || "").localeCompare(a.updatedAt || "")
  })
}

function MepRow({
  entry,
  done,
  open,
  onToggleDone,
  onToggleOpen,
  businessId,
  tag,
  note,
  onMove,
  onRemove,
  level = 0,
}: {
  entry: MepEntry
  done: boolean
  open: boolean
  onToggleDone: () => void
  onToggleOpen: () => void
  businessId: string
  /** Agrupado por área: «Preparación base» o el paso del menú. */
  tag?: string | null
  /** En qué días está repartida (docs/431). */
  note?: string | null
  onMove?: () => void
  /** Solo las agregadas a mano: quitarla de la MEP. */
  onRemove?: () => void
  /** 0 = plato o total; 1+ = subreceta dentro de un plato (más compacta). */
  level?: number
}) {
  const { t, language } = useLanguage()
  const amount = amountWithUnit(entry.amount, entry.yieldUnit, language, formatMepAmount)
  const scaled = Math.abs(entry.multiplier - 1) > 0.0005
  const isSub = level > 0
  return (
    <div className={`rounded-lg border bg-card transition-colors ${done ? "border-primary/30 bg-primary/[0.03]" : "border-border"}`}>
      <div className={`flex items-center gap-3 ${isSub ? "px-3 py-2" : "p-3 sm:p-4"}`}>
        <Checkbox
          checked={done}
          onCheckedChange={onToggleDone}
          aria-label={t("mep_mark_done")}
          data-mep-check={entry.key}
          className={`${isSub ? "h-5 w-5" : "h-6 w-6"} rounded-md shrink-0`}
        />
        <button type="button" onClick={onToggleOpen} className="flex-1 min-w-0 text-left" aria-expanded={open} data-mep-toggle={entry.key}>
          <p className={`${isSub ? "text-sm font-medium" : "font-semibold"} text-foreground leading-snug line-clamp-2 break-words ${done ? "line-through text-muted-foreground" : ""}`}>{entry.name}</p>
          {tag && <p className="text-xs font-semibold text-primary/80 line-clamp-2">{tag}</p>}
          {note && <p className="text-xs text-muted-foreground line-clamp-2">{note}</p>}
          {entry.kind === "prep" && entry.usedBy.length > 0 && (
            <p className="text-xs text-muted-foreground truncate">
              {t("mep_used_in")}: {entry.usedBy.join(", ")}
            </p>
          )}
          {entry.kind === "sub" && entry.usedBy.length > 0 && (
            <p className="text-xs text-muted-foreground line-clamp-2">{t("mep_also_in").replace("{dishes}", entry.usedBy.join(", "))}</p>
          )}
          {entry.kind === "dish" && !tag && (entry.subs?.length ?? 0) > 0 && (
            <p className="text-xs text-muted-foreground truncate">{entry.subs?.length === 1 ? t("mep_subs_count_one") : t("mep_subs_count").replace("{count}", String(entry.subs?.length ?? 0))}</p>
          )}
        </button>
        <Badge variant="secondary" className={`shrink-0 tabular-nums font-semibold ${isSub ? "text-xs px-2 py-0.5" : "text-xs sm:text-sm px-2 sm:px-2.5 py-1"}`}>
          {amount}
        </Badge>
        {onMove && (
          <button
            type="button"
            onClick={onMove}
            className="hidden sm:flex shrink-0 h-9 w-9 -mr-2 rounded-lg items-center justify-center text-muted-foreground hover:bg-muted"
            aria-label={`${t("mep_move_action")}: ${entry.name}`}
            title={t("mep_move_action")}
          >
            <ArrowRightLeft className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleOpen}
          className="shrink-0 h-9 w-9 -mr-1 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted"
          aria-label={entry.name}
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {open && (
        <div className="border-t border-border px-3 sm:px-4 py-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {scaled
                ? t("mep_times_recipe")
                    .replace("{factor}", formatMepAmount(entry.multiplier))
                    .replace("{yield}", amountWithUnit(entry.baseYield, entry.yieldUnit, language, formatMepAmount))
                : t("mep_same_as_recipe")}
            </span>
            <Link
              href={`/ficha-tecnica/${entry.recipeId}?business=${encodeURIComponent(businessId)}&mode=view`}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              {t("mep_open_recipe")} <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
          {(onMove || onRemove) && (
            <div className="flex flex-wrap gap-2">
              {onMove && (
                <Button variant="outline" size="sm" className="h-9 gap-2" onClick={onMove} data-mep-move={entry.key}>
                  <ArrowRightLeft className="h-4 w-4" />
                  {t("mep_move_action")}
                </Button>
              )}
              {onRemove && (
                <Button variant="outline" size="sm" className="h-9 gap-2" onClick={onRemove} data-mep-remove={entry.key}>
                  <Trash2 className="h-4 w-4" />
                  {t("mep_extra_remove")}
                </Button>
              )}
            </div>
          )}
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-2">{t("mep_ingredients")}</p>
              {entry.lines.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("mep_no_ingredients")}</p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {entry.lines.map((l) => (
                    <li key={l.id} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="text-foreground">{l.name}</span>
                        {l.notes ? <span className="block text-xs text-muted-foreground">{l.notes}</span> : null}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-foreground">
                        {formatMepAmount(l.quantity)} {shortUnit(l.unit, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">{t("mep_procedure")}</p>
                {entry.procedure.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("mep_no_procedure")}</p>
                ) : (
                  <ol className="space-y-2">
                    {entry.procedure.map((p, i) => (
                      <li key={i} className="flex gap-3 text-sm text-foreground">
                        <span className="shrink-0 h-6 w-6 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center">{i + 1}</span>
                        <span className="pt-0.5 leading-relaxed">{p}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
              {entry.observations.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">{t("mep_observations")}</p>
                  <ul className="space-y-1.5 text-sm text-foreground list-disc pl-5">
                    {entry.observations.map((o, i) => (
                      <li key={i}>{o}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Un plato y, debajo, sus subrecetas como checklist (en árbol), cada una con su receta completa al abrirla. */
function MepDishTree({
  dish,
  done,
  openKeys,
  onToggleDone,
  onToggleOpen,
  businessId,
  noteFor,
  onMove,
}: {
  dish: MepEntry
  done: Set<string>
  openKeys: Set<string>
  onToggleDone: (key: string) => void
  onToggleOpen: (key: string) => void
  businessId: string
  noteFor: (entry: MepEntry) => string | null
  onMove: (entry: MepEntry) => void
}) {
  const renderSubs = (list: MepEntry[] | undefined, level: number) =>
    list && list.length > 0 ? (
      <div className="ml-4 sm:ml-7 space-y-1.5 border-l-2 border-border pl-3 pt-1.5">
        {list.map((sub) => (
          <div key={sub.key} className="space-y-1.5">
            <MepRow
              entry={sub}
              level={level}
              done={done.has(sub.key)}
              open={openKeys.has(sub.key)}
              onToggleDone={() => onToggleDone(sub.key)}
              onToggleOpen={() => onToggleOpen(sub.key)}
              businessId={businessId}
            />
            {renderSubs(sub.subs, level + 1)}
          </div>
        ))}
      </div>
    ) : null
  return (
    <div>
      <MepRow
        entry={dish}
        done={done.has(dish.key)}
        open={openKeys.has(dish.key)}
        onToggleDone={() => onToggleDone(dish.key)}
        onToggleOpen={() => onToggleOpen(dish.key)}
        businessId={businessId}
        note={noteFor(dish)}
        onMove={() => onMove(dish)}
      />
      {renderSubs(dish.subs, 1)}
    </div>
  )
}

function MepContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business") || "main"
  const { isLoggedIn,user } = useAuth()
  const { t, language } = useLanguage()
  // Permiso propio desde docs/216 (antes lo daba Menús); el plan lo desbloquea con Menús.
  const canAccessMenus = useFeatureAccess("mep")
  const canEditMenus = useFeatureAccess("menus")

  const savedMenus = useMenus(businessId)
  const menusReady=useMenusLoaded(businessId),recipesReady=useRecipesLoaded(businessId),ingredientsReady=useIngredientsLoaded(businessId)
  // Los encargos por preparar entran como un menú por día de entrega (docs/448).
  const { bookings } = useBookings(businessId, useFeatureAccess("pos") === true)
  const recipes = useRecipes(businessId)
  const ingredients = useIngredients(businessId)
  const menus = useMemo(() => [...savedMenus, ...bookingMenus(bookings, savedMenus, recipes, businessId, t("bk_tab"))], [savedMenus, bookings, recipes, businessId, t])
  const [loaded, setLoaded] = useState(false)
  const [pdfAllowed, setPdfAllowed] = useState(true)

  useEffect(() => {
    let cancelled = false
    Promise.all([ensureMenusLoaded(businessId), ensureRecipesLoaded(businessId), ensureIngredientsLoaded(businessId)])
      .catch((error) => console.error("[mep] Error cargando datos:", error))
      .finally(() => !cancelled && setLoaded(true))
    setPdfAllowed(hasPdfAccess("mep", "export"))
    return () => {
      cancelled = true
    }
  }, [businessId])

  const sortedMenus = useMemo(() => sortMenus(menus), [menus])
  const requestedMenu = searchParams.get("menu")
  const menu = sortedMenus.find((m) => m.id === requestedMenu) || sortedMenus[0] || null
  const purchaseTarget = menu && (!isBookingMenu(menu.id) || menu.serviceDate)
    ? mepPurchaseTarget(businessId, menu.id, isBookingMenu(menu.id) ? menu.serviceDate! : null)
    : null

  // Plan de la MEP (docs/431): días, estaciones elegidas y preparaciones agregadas.
  const { toast } = useToast()
  const { doc: planDoc, update: updatePlan,loadedFor } = useMepPlan(businessId)
  const plan = useMemo(() => menuPlanOf(planDoc, menu?.id ?? ""), [planDoc, menu?.id])
  const [day, setDay] = useState("")
  const [dayDialog, setDayDialog] = useState(false)
  const [moving, setMoving] = useState<MepEntry | null>(null)
  const [adding, setAdding] = useState<{ area: string } | null>(null)
  useEffect(() => setDay(""), [menu?.id])
  const savePlan = async (change: (doc: MepDoc) => MepDoc) => {
    if (!(await updatePlan(change))) toast({ title: t("mep_plan_save_error_title"), description: t("mep_plan_save_error_desc"), variant: "destructive" })
  }

  const mep = useMemo(() => (menu ? buildMep(menu, recipes, ingredients, plan.extras) : null), [menu, recipes, ingredients, plan])
  // Estaciones de trabajo (docs/424): si una sección de la cocina está en una estación, la vista
  // por sección agrupa por esa estación (las mismas de Inventario). Sin estaciones, como antes.
  const { stations } = useStations(businessId)
  const stationRank = useCallback(
    (key: string) => {
      const i = stations.stations.findIndex((s) => `${STATION_AREA_PREFIX}${s.id}` === key)
      return i >= 0 ? i - 1000 : undefined
    },
    [stations],
  )
  const requestedStation = searchParams.get("estacion")
  // docs/353: «Subreceta» no cuenta como sección; cada preparación va a la sección de sus platos.
  // Después manda la estación que la persona haya elegido (docs/431).
  const whole = useMemo(() => {
    const place = (list: MepEntry[]) => applyAreas(list, planDoc, stations)
    return {
      preps: place(mep ? prepsWithKitchenArea(mep.preps, mep.dishes) : []),
      extras: place(extrasFrom(planDoc, menu?.id ?? "", recipes)),
      dishes: place(mep?.dishes ?? []),
    }
  }, [mep, planDoc, stations, menu?.id, recipes])
  // Con un día elegido, solo lo que se hace ese día y cuánto.
  const current = useMemo(() => {
    if (!day) return whole
    const pick = (list: MepEntry[]) => dayEntries(list, plan, day, recipes)
    return { preps: pick(whole.preps), extras: pick(whole.extras), dishes: pick(whole.dishes) }
  }, [whole, day, plan, recipes])
  const all = useMemo(() => [...current.preps, ...current.extras, ...current.dishes], [current])

  // Agrupar por paso del menú o por área de la cocina (clasificación de la Ficha Técnica), y
  // filtrar un área para imprimir solo su hoja. La agrupación se recuerda en este aparato.
  const [chosenGroup, setGroupBy] = useState<"step" | "area">("step")
  // Un día se ve siempre por estación: es la lista de trabajo de cada una.
  const groupBy = day ? "area" : chosenGroup
  const [area, setArea] = useState<string>("all")
  useEffect(() => {
    try {
      if (localStorage.getItem("gm_mep_group") === "area") setGroupBy("area")
    } catch {
      /* sin almacenamiento */
    }
  }, [])
  const changeGroupBy = (value: "step" | "area") => {
    if(user?.id)markGuidanceFact(user.id,businessId,"mep-group-used")
    setGroupBy(value)
    try {
      localStorage.setItem("gm_mep_group", value)
    } catch {
      /* sin almacenamiento */
    }
  }
  const areas = useMemo(() => groupByArea(all, stationRank), [all, stationRank])
  // «Mise en Place» desde una estación de Inventario (?estacion=): abre por sección, en esa estación.
  useEffect(() => {
    const key = requestedStation ? `${STATION_AREA_PREFIX}${requestedStation}` : null
    if (key && stations.stations.some((s) => s.id === requestedStation)) {
      setGroupBy("area")
      setArea(key)
    } else setArea("all")
  }, [menu?.id, requestedStation, stations])
  // Si la sección elegida se queda sin nada (otro día, o se movió lo último), se ven todas.
  const shownArea = area === "all" || areas.some((g) => g.area === area) ? area : "all"
  const inArea = useCallback((e: MepEntry) => shownArea === "all" || e.classification === shownArea, [shownArea])
  const visiblePreps = useMemo(() => current.preps.filter(inArea), [current, inArea])
  const visibleExtras = useMemo(() => current.extras.filter(inArea), [current, inArea])
  const visibleDishes = useMemo(() => current.dishes.filter(inArea), [current, inArea])
  const areaEntries = useMemo(() => [...visiblePreps, ...visibleExtras, ...visibleDishes], [visiblePreps, visibleExtras, visibleDishes])
  const visibleAreas = useMemo(() => groupByArea(areaEntries, stationRank), [areaEntries, stationRank])
  // Lo que cuenta en el progreso: por área, totales y platos; por paso, cada plato con sus subrecetas (docs/207).
  const visible = useMemo(
    () => (groupBy === "area" ? areaEntries : [...visibleDishes.flatMap((d) => flattenDish(d).map((x) => x.entry)), ...visibleExtras]),
    [groupBy, areaEntries, visibleDishes, visibleExtras],
  )
  const [showTotals, setShowTotals] = useState(false)

  const storageKey = menu ? `gm_mep_done:${businessId}:${menu.id}${day ? `:${day}` : ""}` : ""
  const [done, setDone] = useState<Set<string>>(new Set())
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set())
  useEffect(() => {
    setDone(storageKey ? readDone(storageKey) : new Set())
    setOpenKeys(new Set())
  }, [storageKey])

  const toggleDone = (key: string) => {
    setDone((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      writeDone(storageKey, next)
      return next
    })
  }
  const toggleOpen = (key: string) =>
    setOpenKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const resetDone = () => {
    setDone(new Set())
    writeDone(storageKey, new Set())
  }

  const selectMenu = (id: string) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("menu", id)
    router.replace(`/mep?${params.toString()}`)
  }

  if (!isLoggedIn || canAccessMenus === null) return null
  if (!canAccessMenus) {
    return getAccessBlockReason("mep") === "admin" ? (
      <AdminRestrictedPage sectionName={t("mep_page_title")} />
    ) : (
      <FeatureLockedPage feature="mep" title={t("mep_locked_title")} description={t("mep_locked_desc")} />
    )
  }

  const doneCount = visible.filter((e) => done.has(e.key)).length
  const percent = visible.length ? Math.round((doneCount / visible.length) * 100) : 0
  const allOpen = visible.length > 0 && visible.every((e) => openKeys.has(e.key))
  const stepLabel = (name: string) => getRecipeStepLabel(name, language)
  const areaLabel = (c: string) =>
    c.startsWith(STATION_AREA_PREFIX)
      ? stations.stations.find((s) => `${STATION_AREA_PREFIX}${s.id}` === c)?.name ?? t("mep_no_area")
      : c
        ? getClassificationLabel(c as Classification, language)
        : t("mep_no_area")
  const areaShort = (c: string) => areaLabel(c).split(" (")[0]
  const business = getBusinessById(businessId)
  const dateLabel = menu?.serviceDate ? formatDate(menu.serviceDate) : null

  // ===== Organizar (docs/431) =====
  const today = toIsoDate(new Date())
  const tomorrowDate = new Date()
  tomorrowDate.setDate(tomorrowDate.getDate() + 1)
  const tomorrow = toIsoDate(tomorrowDate)
  const planned = daysWithWork(plan)
  const dayChips = [...new Set([...planned.filter((d) => d < today).slice(-3), today, tomorrow, ...planned.filter((d) => d > today), ...(day ? [day] : [])])].sort()
  const dayLabel = (d: string) =>
    d === today ? t("mep_day_today") : d === tomorrow ? t("mep_day_tomorrow") : formatWeekdayDate(d, language, { short: true }).replace(/\/\d{4}$/, "")
  const lastPlanned = day ? planned.filter((d) => d < day).pop() : undefined
  const stationSections = new Set(stations.stations.flatMap((s) => s.classifications))
  const wholeList = [...whole.preps, ...whole.extras, ...whole.dishes]
  // Estaciones primero; después las secciones sin estación y las que ya aparecen en esta MEP.
  const areaOptions: AreaOption[] = [
    ...new Set([
      ...stations.stations.map((s) => `${STATION_AREA_PREFIX}${s.id}`),
      ...classifications.filter((c) => c !== SUBRECIPE_CLASSIFICATION && !stationSections.has(c)),
      ...wholeList.map((e) => e.classification).filter(Boolean),
    ]),
  ].map((value) => ({ value, label: areaShort(value) }))
  const inMep = new Map(wholeList.map((e) => [e.recipeId, e]))
  const move = (entry: MepEntry, to: string | null) => {
    setMoving(null)
    if (!menu) return
    const extra = entry.extra ? plan.extras.find((x) => x.recipeId === entry.recipeId) : undefined
    void savePlan((d) => (extra ? putExtra(d, menu.id, { ...extra, area: to ?? "" }) : moveToArea(d, entry.recipeId, to)))
  }
  /** «Repartida: 500 g (18/12) · 700 g (19/12)», solo en la vista de todo el menú. */
  const noteFor = (entry: MepEntry) => {
    if (day) return null
    const parts = planned
      .filter((d) => plan.days[d][entry.key])
      .map((d) => `${amountWithUnit(plan.days[d][entry.key], entry.yieldUnit, language, formatMepAmount)} (${formatDayMonth(d)})`)
    return parts.length ? t("mep_day_note").replace("{list}", parts.join(" · ")) : null
  }
  const tagFor = (entry: MepEntry) => {
    const base = entry.extra ? t("mep_extra_tag") : entry.kind === "prep" ? t("mep_prep_tag") : entry.stepName ? stepLabel(entry.stepName) : null
    return !entry.extra && planDoc.areas[entry.recipeId] ? [base, t("mep_moved_tag")].filter(Boolean).join(" · ") : base
  }
  const rowActions = (entry: MepEntry) => ({
    note: noteFor(entry),
    onMove: () => setMoving(entry),
    onRemove: entry.extra && menu ? () => void savePlan((d) => removeExtra(d, menu.id, entry.recipeId)) : undefined,
  })

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex-1 overflow-hidden">
        <div className="h-full overflow-y-auto">
          <div className="max-w-5xl mx-auto p-4 md:p-6 lg:p-8 pb-28 md:pb-8 space-y-6">
            <MepTour />
            <AdviceSignal id="menus-05" when={canAccessMenus===true&&menusReady&&recipesReady&&ingredientsReady&&!!user?.id&&loadedFor?.userId===user.id&&loadedFor.key===businessId&&!!menu&&!isBookingMenu(menu.id)&&menu.items.some(i=>i.enabled&&recipes.some(r=>r.id===i.recipeId&&!isExampleRecipeName(r.name)))&&all.length>0&&!Object.keys(plan.days).length&&!day} selector='[data-tour="mep-days"]'/>
            <AdviceSignal id="menus-06" when={canAccessMenus===true&&menusReady&&recipesReady&&ingredientsReady&&!!user?.id&&loadedFor?.userId===user.id&&loadedFor.key===businessId&&!!menu&&!isBookingMenu(menu.id)&&menu.items.some(i=>i.enabled&&recipes.some(r=>r.id===i.recipeId&&!isExampleRecipeName(r.name)))&&all.length>0&&stations.stations.length>0&&areas.length>1&&!day&&chosenGroup==="step"&&!hasGuidanceFact(user.id,businessId,"mep-group-used")} selector='[data-tour="mep-areas"]'/>
            {/* Encabezado */}
            <div className="flex items-center gap-2 md:gap-4 pr-12 md:pr-0" data-tour="mep-header">
              <Link href={businessId !== "main" ? `/business/${businessId}` : "/dashboard"}>
                <Button variant="ghost" size="sm" className="gap-2">
                  <ArrowLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">{t("mi_plan_back_to_dashboard")}</span>
                  <span className="sm:hidden">{t("common_back")}</span>
                </Button>
              </Link>
              <div className="flex items-center gap-3 min-w-0">
                <GmMep className="hidden sm:block h-8 w-8 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground leading-tight">{t("mep_page_title")}</h1>
                    <InfoHint about={t("mep_page_title")}>{t("mep_page_subtitle")}</InfoHint>
                  </div>
                </div>
              </div>
            </div>

            {loaded && menu && <NextStepCard place="mep" businessId={businessId} />}

            {!loaded ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-16 rounded-lg bg-muted/50 animate-pulse" />
                ))}
              </div>
            ) : !menu ? (
              <Card className="border-dashed">
                <CardContent className="py-12 text-center space-y-4">
                  <UtensilsCrossed className="h-10 w-10 text-muted-foreground mx-auto" />
                  <div className="space-y-1">
                    <p className="text-lg font-semibold text-foreground">{t("mep_no_menus_title")}</p>
                    <p className="text-sm text-muted-foreground max-w-md mx-auto">{t("mep_no_menus_desc")}</p>
                  </div>
                  <Link href={businessId !== "main" ? `/menus?business=${businessId}` : "/menus"}>
                    <Button className="gap-2">
                      <UtensilsCrossed className="h-4 w-4" />
                      {t("mep_no_menus_cta")}
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Menú, datos y acciones */}
                <Card>
                  <CardContent className="p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-end gap-3">
                      <div className="flex-1 space-y-1.5" data-tour="mep-menu">
                        <p className="text-xs font-semibold text-muted-foreground">{t("mep_select_menu")}</p>
                        <Select value={menu.id} onValueChange={selectMenu}>
                          <SelectTrigger className="h-11 text-base">
                            <SelectValue placeholder={t("mep_select_placeholder")} />
                          </SelectTrigger>
                          <SelectContent>
                            {sortedMenus.map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.name}
                                {m.serviceDate ? ` · ${formatDate(m.serviceDate)}` : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex flex-wrap gap-2" data-tour="mep-share">
                        <ShareDocumentMenu
                          track={{ kind: "mep", businessId }}
                          size="default"
                          className="flex-1 sm:flex-none"
                          pdfAllowed={pdfAllowed}
                          disabled={visible.length === 0}
                          filename={mepPdfFilename(shownArea === "all" ? menu.name : `${menu.name} ${areaShort(shownArea)}`, day || undefined)}
                          subject={t("mep_share_subject").replace("{menu}", menu.name)}
                          buildPdf={() =>
                            generateMepPDF({
                              menuName: menu.name,
                              serviceDate: menu.serviceDate,
                              prepDay: day || null,
                              servings: menu.plannedServings,
                              preps: [...visiblePreps, ...visibleExtras],
                              dishes: visibleDishes,
                              businessName: business?.name,
                              businessLogo: business?.logo,
                              businessId,
                              doneKeys: done,
                              groupBy,
                              areaLabel: areaShort,
                            })
                          }
                          shareText={() =>
                            mepShareText({
                              menuName: menu.name,
                              dateLabel: day ? formatDate(day) : dateLabel,
                              servings: menu.plannedServings,
                              preps: [...visiblePreps, ...visibleExtras],
                              dishes: visibleDishes,
                              language,
                              stepLabel,
                              areas: groupBy === "area" ? visibleAreas.map((g) => ({ label: areaShort(g.area), entries: g.entries })) : undefined,
                              prepLabel: t("mep_prep_tag"),
                              extraLabel: t("mep_extra_tag"),
                              labels: {
                                title: "MEP",
                                people: t("mep_share_people"),
                                preps: t("mep_subs_total_title"),
                                dishes: t("mep_dishes_title"),
                                usedIn: t("mep_used_in").toLowerCase(),
                                sentWith: t("share_sent_with"),
                              },
                            })
                          }
                        />
                        {purchaseTarget && (
                          <Button asChild variant="outline" className="h-auto min-h-11 flex-1 gap-2 whitespace-normal text-center sm:flex-none">
                            <Link href={purchaseTarget.href}>
                              <ShoppingCart className="h-4 w-4 shrink-0" />
                              {t(purchaseTarget.scope === "bookings" ? "mep_purchase_bookings" : "mep_purchase_full_menu")}
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                    {/* Los filtros de producción no modifican el alcance del cálculo de compras. */}
                    {purchaseTarget && (day || shownArea !== "all") && (
                      <p data-testid="mep-purchase-scope" className="text-xs text-muted-foreground">
                        {t(purchaseTarget.scope === "bookings" ? "mep_purchase_bookings_scope" : "mep_purchase_full_menu_scope")}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2 text-sm">
                      <span className="inline-flex items-center rounded-md bg-muted px-3 py-1 text-foreground">
                        {dateLabel || t("mep_no_date")}
                      </span>
                      {menu.plannedServings ? (
                        <span className="inline-flex items-center rounded-md bg-muted px-3 py-1 text-foreground">
                          {t("mep_people").replace("{count}", String(menu.plannedServings))}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center rounded-md bg-muted px-3 py-1 text-foreground">
                        {`${t(mep?.preps.length === 1 ? "mep_count_preps_one" : "mep_count_preps").replace("{n}", String(mep?.preps.length ?? 0))} · ${t(mep?.dishes.length === 1 ? "mep_count_dishes_one" : "mep_count_dishes").replace("{n}", String(mep?.dishes.length ?? 0))}`}
                      </span>
                      {!isBookingMenu(menu.id) && canEditMenus === true && (
                        <Link
                          href={menuEditHref(menu.id, businessId)}
                          className="inline-flex items-center gap-1 rounded-md px-3 py-1 text-primary hover:underline"
                        >
                          {t("mep_edit_menu")}
                        </Link>
                      )}
                    </div>

                    {/* Por día (docs/431): todo el menú, o solo lo que se prepara ese día */}
                    <div className="space-y-3 border-t border-border pt-4" data-tour="mep-days">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <CalendarDays className="h-4 w-4" aria-hidden />
                        {t("mep_day_title")}
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="-mx-4 flex min-w-0 gap-2 overflow-x-auto no-scrollbar px-4 py-0.5 sm:mx-0 sm:px-0.5">
                          {["", ...dayChips].map((d) => (
                            <button
                              key={d || "all"}
                              type="button"
                              onClick={() => setDay(d)}
                              aria-pressed={day === d}
                              data-mep-day={d || "all"}
                              className={`shrink-0 whitespace-nowrap rounded-md border px-3 py-2 text-sm transition-colors ${day === d ? "border-foreground bg-secondary font-semibold text-foreground ring-1 ring-foreground" : "border-border bg-card text-foreground hover:border-primary/40"}`}
                            >
                              {d ? dayLabel(d) : t("mep_day_all")}
                              {d && plan.days[d] ? ` · ${dayEntries(wholeList, plan, d, recipes).length}` : ""}
                            </button>
                          ))}
                        </div>
                        <DateField value={day} onChange={setDay} placeholder={t("mep_day_other")} className="shrink-0 sm:w-44" />
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                        {day && (
                          <Button className="gap-2" onClick={() => setDayDialog(true)} data-testid="mep-day-choose">
                            <ListChecks className="h-4 w-4" />
                            {t("mep_day_choose")}
                          </Button>
                        )}
                        {day && !plan.days[day] && lastPlanned && (
                          <Button variant="outline" className="gap-2" onClick={() => void savePlan((d) => copyDay(d, menu.id, lastPlanned, day))} data-testid="mep-day-copy">
                            <Copy className="h-4 w-4" />
                            {t("mep_day_copy").replace("{date}", formatDayMonth(lastPlanned))}
                          </Button>
                        )}
                        <Button variant="outline" className="gap-2" onClick={() => setAdding({ area: shownArea === "all" ? "" : shownArea })} data-testid="mep-add">
                          <Plus className="h-4 w-4" />
                          {t("mep_add_action")}
                        </Button>
                      </div>
                    </div>

                    {all.length > 0 && (
                      <div className="space-y-3 border-t border-border pt-4" data-tour="mep-areas">
                        {!day && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-muted-foreground mr-1">{t("mep_group_by")}</span>
                          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                            {(["step", "area"] as const).map((g) => (
                              <button
                                key={g}
                                type="button"
                                onClick={() => changeGroupBy(g)}
                                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${groupBy === g ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                              >
                                {g === "step" ? t("mep_group_step") : t("mep_group_area")}
                              </button>
                            ))}
                          </div>
                        </div>
                        )}
                        {areas.length > 1 && (
                          <div className="-mx-4 sm:mx-0 px-4 sm:px-0 flex gap-2 overflow-x-auto no-scrollbar pb-1">
                            <button
                              type="button"
                              onClick={() => setArea("all")}
                              className={`shrink-0 rounded-md border px-3 py-1.5 text-sm transition-colors ${shownArea === "all" ? "border-foreground bg-secondary font-semibold text-foreground ring-1 ring-foreground" : "border-border bg-card text-foreground hover:border-primary/40"}`}
                            >
                              {t("mep_area_all")} · {all.length}
                            </button>
                            {areas.map((g) => (
                              <button
                                key={g.area || "none"}
                                type="button"
                                onClick={() => setArea(g.area)}
                                className={`shrink-0 rounded-md border px-3 py-1.5 text-sm transition-colors ${shownArea === g.area ? "border-foreground bg-secondary font-semibold text-foreground ring-1 ring-foreground" : "border-border bg-card text-foreground hover:border-primary/40"}`}
                              >
                                {areaShort(g.area)} · {g.entries.length}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {all.length > 0 && (
                      <div className="space-y-2" data-tour="mep-progress">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-foreground">
                            {t("mep_progress").replace("{done}", String(doneCount)).replace("{total}", String(visible.length))}
                          </span>
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-muted-foreground" onClick={() => setOpenKeys(allOpen ? new Set() : new Set(visible.map((e) => e.key)))}>
                              {allOpen ? <ChevronsDownUp className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
                              <span className="hidden sm:inline">{allOpen ? t("mep_collapse_all") : t("mep_expand_all")}</span>
                            </Button>
                            {doneCount > 0 && (
                              <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-muted-foreground" onClick={resetDone}>
                                <RotateCcw className="h-4 w-4" />
                                <span className="hidden sm:inline">{t("mep_reset")}</span>
                              </Button>
                            )}
                          </div>
                        </div>
                        <Progress value={percent} className="h-2" />
                      </div>
                    )}
                  </CardContent>
                </Card>

                {mep && mep.missingRecipeIds.length > 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground">
                    <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                    {t("mep_missing_recipes").replace("{count}", String(mep.missingRecipeIds.length))}
                  </div>
                )}

                {visible.length === 0 ? (
                  <Card className="border-dashed">
                    <CardContent className="py-10 text-center text-sm text-muted-foreground">{day ? t("mep_day_empty") : t("mep_empty_menu")}</CardContent>
                  </Card>
                ) : (
                  <div className="space-y-8">
                    {groupBy === "area" ? (
                      visibleAreas.map((g, gi) => (
                        <section key={g.area || "none"} className="space-y-3" data-tour={gi === 0 ? "mep-dishes" : undefined}>
                          <h2 className="text-lg font-semibold text-foreground flex items-baseline gap-2">
                            <span className="text-primary">{gi + 1}</span>
                            {areaShort(g.area)}
                            <span className="text-sm font-normal text-muted-foreground">· {g.entries.length}</span>
                          </h2>
                          <div className="space-y-2">
                            {g.entries.map((entry) => (
                              <MepRow
                                key={entry.key}
                                entry={entry}
                                done={done.has(entry.key)}
                                open={openKeys.has(entry.key)}
                                onToggleDone={() => toggleDone(entry.key)}
                                onToggleOpen={() => toggleOpen(entry.key)}
                                businessId={businessId}
                                tag={tagFor(entry)}
                                {...rowActions(entry)}
                              />
                            ))}
                            <Button variant="ghost" size="sm" className="h-9 gap-2 text-muted-foreground" onClick={() => setAdding({ area: g.area })} data-mep-add-area={g.area || "none"}>
                              <Plus className="h-4 w-4" />
                              {t("mep_add_here")}
                            </Button>
                          </div>
                        </section>
                      ))
                    ) : (
                      <>
                    {visibleDishes.length > 0 && (
                      <section className="space-y-3" data-tour="mep-dishes">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <div className="flex items-center gap-2">
                            <h2 className="text-lg font-semibold text-foreground">{t("mep_dishes_title")}</h2>
                            <InfoHint about={t("mep_dishes_title")}>{t("mep_dishes_tree_hint")}</InfoHint>
                          </div>
                        </div>
                        <div className="space-y-6">
                          {groupDishesByStep(visibleDishes).map((group, gi) => (
                            <div key={`${group.stepName}-${gi}`} className="space-y-3">
                              {group.stepName && (
                                <p className="text-xs font-semibold text-primary">{stepLabel(group.stepName)}</p>
                              )}
                              {group.dishes.map((entry) => (
                                <MepDishTree
                                  key={entry.key}
                                  dish={entry}
                                  done={done}
                                  openKeys={openKeys}
                                  onToggleDone={toggleDone}
                                  onToggleOpen={toggleOpen}
                                  businessId={businessId}
                                  noteFor={noteFor}
                                  onMove={setMoving}
                                />
                              ))}
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {visibleExtras.length > 0 && (
                      <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-foreground">{t("mep_extras_title")}</h2>
                        <div className="space-y-2">
                          {visibleExtras.map((entry) => (
                            <MepRow
                              key={entry.key}
                              entry={entry}
                              done={done.has(entry.key)}
                              open={openKeys.has(entry.key)}
                              onToggleDone={() => toggleDone(entry.key)}
                              onToggleOpen={() => toggleOpen(entry.key)}
                              businessId={businessId}
                              tag={areaShort(entry.classification)}
                              {...rowActions(entry)}
                            />
                          ))}
                        </div>
                      </section>
                    )}

                    {visiblePreps.length > 0 && (
                      <section className="space-y-3 rounded-lg border border-dashed border-border p-3 sm:p-4" data-tour="mep-preps">
                        <button type="button" onClick={() => setShowTotals((v) => !v)} className="flex w-full items-start justify-between gap-3 text-left" aria-expanded={showTotals}>
                          <span className="min-w-0">
                            <span className="block font-semibold text-foreground">
                              {t("mep_subs_total_title")} <span className="text-sm font-normal text-muted-foreground">· {visiblePreps.length}</span>
                            </span>
                            <span className="block text-xs text-muted-foreground">{t("mep_subs_total_hint")}</span>
                          </span>
                          <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${showTotals ? "rotate-180" : ""}`} />
                        </button>
                        {showTotals && (
                          <div className="space-y-2">
                            {visiblePreps.map((entry) => (
                              <MepRow
                                key={entry.key}
                                entry={entry}
                                done={done.has(entry.key)}
                                open={openKeys.has(entry.key)}
                                onToggleDone={() => toggleDone(entry.key)}
                                onToggleOpen={() => toggleOpen(entry.key)}
                                businessId={businessId}
                                {...rowActions(entry)}
                              />
                            ))}
                          </div>
                        )}
                      </section>
                    )}
                      </>
                    )}
                  </div>
                )}

                {day && (
                  <MepDayDialog
                    open={dayDialog}
                    onOpenChange={setDayDialog}
                    day={day}
                    plan={plan}
                    groups={groupByArea(wholeList, stationRank).map((g) => ({ label: areaShort(g.area), entries: g.entries }))}
                    onSave={(items) => {
                      setDayDialog(false)
                      void savePlan((d) => saveDay(d, menu.id, day, items))
                    }}
                  />
                )}
                <MepMoveDialog
                  entry={moving}
                  onClose={() => setMoving(null)}
                  areas={areaOptions}
                  moved={!!moving && (moving.extra ? !!plan.extras.find((x) => x.recipeId === moving.recipeId)?.area : !!planDoc.areas[moving.recipeId])}
                  onMove={(to) => moving && move(moving, to)}
                />
                <MepAddDialog
                  open={!!adding}
                  onOpenChange={(o) => !o && setAdding(null)}
                  recipes={recipes}
                  inMep={inMep}
                  areas={areaOptions}
                  defaultArea={adding?.area ?? ""}
                  onMoveHere={(entry, to) => {
                    setAdding(null)
                    move(entry, to)
                  }}
                  onAdd={(recipe, amount, to) => {
                    setAdding(null)
                    void savePlan((d) => {
                      const next = putExtra(d, menu.id, { recipeId: recipe.id, amount, area: to })
                      return day ? saveDay(next, menu.id, day, { ...menuPlanOf(next, menu.id).days[day], [extraKey(recipe.id)]: amount }) : next
                    })
                  }}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function MepPage() {
  return (
    <AuthGuard>
      <Suspense fallback={null}>
        <MepContent />
      </Suspense>
    </AuthGuard>
  )
}
