"use client"

/**
 * Carta del POS (docs/268, docs/271; siempre a la vista desde docs/443): se elige la carta (un
 * menú creado o «Mis Recetas»), el grupo y el plato. Tocar un plato agrega uno; los controles
 * de al lado abren cantidad, extras y nota. La marca dice cuántos hay anotados sin mandar.
 *
 * Con foto, la tarjeta la muestra; sin foto, solo el nombre y el precio. El buscador no abre
 * el teclado solo, porque en el celular taparía la carta (docs/302).
 */

import { useEffect, useMemo, useState } from "react"
import { Search, SlidersHorizontal, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ContextualScannerButton, type ScannerAdapter } from "@/components/barcode/contextual-scanner"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { normalizeSearch } from "@/lib/manual-sales"
import { cartaCategories, RECIPES_CARTA, type PosCarta, type PosSellable } from "@/lib/pos-carta"
import { sellableKey } from "@/lib/pos-quick-picks"
import { GmFavorite, GmRecent, GmSoldOut } from "@/components/icons/gm-icons"

/** Grupos rápidos arriba de la carta (docs/456). */
const FAVORITES = "\u0000favorites"
const RECENT = "\u0000recent"

const CARTA_KEY = "gm_pos_carta"

export function MenuBrowser({
  cartas,
  counts,
  onAdd,
  onOptions,
  favorites = [],
  soldOut = [],
  recent = [],
  scanner,
}: {
  cartas: PosCarta[]
  /** Favoritos y agotados de hoy del negocio, recientes del aparato (`recipe:<id>`), docs/456. */
  favorites?: string[]
  soldOut?: string[]
  recent?: string[]
  scanner?: ScannerAdapter
  /** Unidades anotadas sin mandar por plato (`pendingByDish`, lib/pos-sale.ts). */
  counts: Map<string, number>
  onAdd: (s: PosSellable) => void
  onOptions: (s: PosSellable) => void
}) {
  const { t } = useLanguage()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<string | null>(null)
  const [cartaId, setCartaId] = useState<string | null>(null)

  // La última carta elegida se recuerda en el aparato; si ya no existe, la primera.
  useEffect(() => {
    if (cartaId && cartas.some((c) => c.id === cartaId)) return
    let saved: string | null = null
    try {
      saved = localStorage.getItem(CARTA_KEY)
    } catch {}
    setCartaId(cartas.find((c) => c.id === saved)?.id ?? cartas[0]?.id ?? null)
  }, [cartas, cartaId])
  const chooseCarta = (id: string) => {
    setCartaId(id)
    setCategory(null)
    try {
      localStorage.setItem(CARTA_KEY, id)
    } catch {}
  }

  const carta = cartas.find((c) => c.id === cartaId) ?? cartas[0]
  const sellables = useMemo(() => carta?.items ?? [], [carta])
  const categories = useMemo(() => (carta ? cartaCategories(carta) : []), [carta])
  const inCarta = (keys: string[]) => keys.filter((k) => sellables.some((s) => sellableKey(s) === k))
  const favKeys = inCarta(favorites)
  const recentKeys = inCarta(recent)
  const quick = category === FAVORITES ? favKeys : category === RECENT ? recentKeys : null
  // Si la lista rápida elegida queda vacía (se quitó el último favorito), se vuelve a «Todos».
  useEffect(() => {
    if (quick && quick.length === 0) setCategory(null)
  }, [quick])
  const shown = useMemo(() => {
    const q = normalizeSearch(query)
    const match = (s: PosSellable) => !q || normalizeSearch(s.name).includes(q)
    if (quick) return quick.map((k) => sellables.find((s) => sellableKey(s) === k)).filter((s): s is PosSellable => !!s && match(s))
    return sellables.filter((s) => (!category || s.category === category) && match(s))
  }, [sellables, query, category, quick])
  // Agrupado por paso del menú o clasificación, en el orden de la carta; las listas rápidas, en su orden.
  const groups = useMemo(
    () =>
      quick
        ? [{ name: "", withPhoto: shown.filter((s) => s.image), nameOnly: shown.filter((s) => !s.image) }].filter((g) => g.withPhoto.length + g.nameOnly.length > 0)
        : categories
        .map((name) => {
          const items = shown.filter((s) => s.category === name)
          return { name, withPhoto: items.filter((s) => s.image), nameOnly: items.filter((s) => !s.image) }
        })
        .filter((g) => g.withPhoto.length + g.nameOnly.length > 0),
    [categories, shown, quick],
  )

  const tile = (s: PosSellable) => {
    const n = counts.get(`${s.sourceType}:${s.refId}`) ?? 0
    const out = soldOut.includes(sellableKey(s))
    const fav = favorites.includes(sellableKey(s))
    return (
      <div
        key={s.key}
        className={cn(
          "relative flex overflow-hidden rounded-lg border bg-card transition-colors hover:border-primary",
          s.image && "flex-col",
          n > 0 ? "border-primary" : "border-border",
          out && "border-dashed bg-muted",
        )}
        data-sold-out={out || undefined}
      >
        <button
          type="button"
          onClick={() => onAdd(s)}
          aria-label={t("pos_quick_add").replace("{name}", s.name)}
          className={cn(
            "min-w-0 flex-1 text-left transition-colors active:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            "flex flex-col justify-start", !s.image && "min-h-[84px] py-2.5 pl-3",
          )}
        >
          {s.image && (
            <span className="block aspect-[4/3] w-full shrink-0 overflow-hidden bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.image} alt="" loading="lazy" className="h-full w-full object-cover" />
            </span>
          )}
          <span className={cn("block space-y-1", s.image ? "py-2.5 pl-3 pr-12" : "pr-1")}>
            <span className={cn("line-clamp-2 text-sm font-medium leading-tight", out ? "text-muted-foreground" : "text-foreground")}>
              {fav && <GmFavorite className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-primary" aria-label={t("pos_quick_favorites")} />}
              {s.name}
            </span>
            {out ? (
              <span className="inline-flex items-center gap-1 text-sm font-medium text-destructive">
                <GmSoldOut className="h-4 w-4" aria-hidden />
                {t("pos_quick_soldout")}
              </span>
            ) : (
              <span className="block text-sm tabular-nums text-muted-foreground">{s.price > 0 ? formatCurrency(s.price) : t("pos_no_price")}</span>
            )}
          </span>
        </button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          onClick={() => onOptions(s)}
          aria-label={t("pos_options_aria").replace("{name}", s.name)}
          title={t("pos_options_aria").replace("{name}", s.name)}
          className={cn("h-11 w-11 shrink-0 text-muted-foreground", s.image ? "absolute bottom-0 right-0" : "self-end")}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </Button>
        {n > 0 && (
          <span
            className="pointer-events-none absolute right-1.5 top-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground"
            aria-hidden
          >
            {n}
          </span>
        )}
      </div>
    )
  }

  const grid = "grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4"
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 px-4 pb-2 pt-3 lg:px-5">
        <div className="flex flex-col gap-2 sm:flex-row">
          {cartas.length > 1 && (
            <Select value={carta?.id} onValueChange={chooseCarta}>
              <SelectTrigger className="sm:w-60" aria-label={t("pos_carta_label")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {cartas.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.kind === "products" ? c.name : c.id === RECIPES_CARTA ? t("pos_carta_all_recipes") : t("pos_carta_menu").replace("{name}", c.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("ventas_search_placeholder")} aria-label={t("ventas_search_placeholder")} className="pl-9 pr-11" />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("pos_search_clear")}
                className="absolute right-0 top-0 flex h-full w-11 items-center justify-center text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <ContextualScannerButton adapter={scanner}/>
        </div>
        {(categories.length > 1 || favKeys.length > 0 || recentKeys.length > 0) && (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:-mx-5 lg:px-5">
            <Button size="sm" variant={category === null ? "selected" : "outline"} aria-pressed={category === null} onClick={() => setCategory(null)} className="shrink-0">
              {t("pos_picker_all")}
            </Button>
            {favKeys.length > 0 && (
              <Button size="sm" variant={category === FAVORITES ? "selected" : "outline"} aria-pressed={category === FAVORITES} onClick={() => setCategory(FAVORITES)} className="shrink-0 gap-1.5" data-testid="pos-favorites">
                <GmFavorite className="h-4 w-4" aria-hidden />
                {t("pos_quick_favorites")}
              </Button>
            )}
            {recentKeys.length > 0 && (
              <Button size="sm" variant={category === RECENT ? "selected" : "outline"} aria-pressed={category === RECENT} onClick={() => setCategory(RECENT)} className="shrink-0 gap-1.5" data-testid="pos-recent">
                <GmRecent className="h-4 w-4" aria-hidden />
                {t("pos_quick_recent")}
              </Button>
            )}
            {categories.length > 1 && categories.map((c) => (
              <Button key={c} size="sm" variant={category === c ? "selected" : "outline"} aria-pressed={category === c} onClick={() => setCategory(c)} className="shrink-0">
                {c}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1 lg:px-5">
        {shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{sellables.length ? t("ventas_search_empty") : t("ventas_no_recipes")}</p>
        ) : (
          <div className="space-y-5">
            {groups.map((g) => (
              <section key={g.name} className="space-y-2">
                {groups.length > 1 && <h3 className="text-sm font-semibold text-foreground">{g.name}</h3>}
                {/* Con foto, la foto; sin foto, solo el nombre y el precio (docs/271). */}
                {g.withPhoto.length > 0 && <div className={grid}>{g.withPhoto.map(tile)}</div>}
                {g.nameOnly.length > 0 && <div className={grid}>{g.nameOnly.map(tile)}</div>}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
