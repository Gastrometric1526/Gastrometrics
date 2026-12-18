"use client"

/**
 * Ventanas de las estaciones de trabajo (docs/424):
 * - `StationsSetupDialog`: la primera vez. Sugiere una estación por sección de cocina usada en
 *   las recetas (las de la Mise en Place), con los productos de esas recetas; la persona elige.
 * - `StationEditor`: nombre, responsable, secciones de la Mise en Place y productos.
 * Organizan; no reparten stock (eso es la Fase 3).
 */

import { useEffect, useMemo, useState } from "react"
import { Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InfoHint } from "@/components/info-hint"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { getClassificationLabel } from "@/lib/classification-labels"
import { getCategoryLabel } from "@/lib/ingredient-labels"
import { newStationId, suggestStations, type Station } from "@/lib/stations"
import { ensureTeamMembersLoaded, getTeamMembers } from "@/lib/storage/team"
import { classifications, SUBRECIPE_CLASSIFICATION, type Classification, type Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import type { InventoryItem } from "@/types/inventory"
import { cn } from "@/lib/utils"

const KITCHEN_SECTIONS = classifications.filter((c) => c !== SUBRECIPE_CLASSIFICATION)

/** Nombre corto de una sección: «Pastelería» de «Pastelería (Pâtissier)». */
export function useSectionLabel() {
  const { language } = useLanguage()
  return (c: string) => getClassificationLabel(c as Classification, language).split(" (")[0]
}

export function StationsSetupDialog({
  open,
  onOpenChange,
  recipes,
  ingredients,
  items,
  onCreate,
  onCreateEmpty,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  recipes: Recipe[]
  ingredients: Ingredient[]
  items: InventoryItem[]
  onCreate: (stations: Station[]) => void
  onCreateEmpty: () => void
}) {
  const { t } = useLanguage()
  const sectionLabel = useSectionLabel()
  const inInventory = useMemo(() => new Set(items.map((i) => i.id)), [items])
  const suggestions = useMemo(
    () =>
      suggestStations(recipes, ingredients, sectionLabel).map((s) => ({
        ...s,
        productIds: s.productIds.filter((id) => inInventory.has(id)),
      })),
    // sectionLabel cambia con el idioma
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recipes, ingredients, inInventory],
  )
  const [picked, setPicked] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (open) setPicked(new Set(suggestions.map((s) => s.id)))
  }, [open, suggestions])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("stations_setup_title")}</DialogTitle>
          <DialogDescription>{t("stations_setup_desc")}</DialogDescription>
        </DialogHeader>
        {suggestions.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("stations_setup_suggested")}</p>
            <ul className="max-h-[45vh] divide-y divide-border overflow-y-auto rounded-md border border-border" data-testid="stations-suggestions">
              {suggestions.map((s) => (
                <li key={s.id}>
                  <label className="flex min-h-[48px] cursor-pointer items-center gap-3 px-3 py-2">
                    <Checkbox
                      checked={picked.has(s.id)}
                      onCheckedChange={(v) =>
                        setPicked((prev) => {
                          const next = new Set(prev)
                          if (v === true) next.add(s.id)
                          else next.delete(s.id)
                          return next
                        })
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{s.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {t("stations_products_count").replace("{n}", String(s.productIds.length))}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{t("stations_setup_note")}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("stations_setup_no_recipes")}</p>
        )}
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" onClick={onCreateEmpty}>
            {t("stations_create_empty")}
          </Button>
          {suggestions.length > 0 && (
            <Button
              disabled={picked.size === 0}
              data-testid="stations-create-suggested"
              onClick={() => onCreate(suggestions.filter((s) => picked.has(s.id)).map((s) => ({ ...s, id: newStationId() })))}
            >
              {t("stations_create_picked").replace("{n}", String(picked.size))}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function StationEditor({
  open,
  onOpenChange,
  station,
  takenSections,
  businessId,
  recipes,
  ingredients,
  items,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** null = nueva. */
  station: Station | null
  /** Secciones que ya tiene otra estación, con su nombre (se pueden pasar a esta). */
  takenSections: Map<string, string>
  businessId?: string | null
  recipes: Recipe[]
  ingredients: Ingredient[]
  items: InventoryItem[]
  onSave: (station: Station) => void
}) {
  const { t, language } = useLanguage()
  const sectionLabel = useSectionLabel()
  const [name, setName] = useState("")
  const [sections, setSections] = useState<string[]>([])
  const [products, setProducts] = useState<Set<string>>(new Set())
  const [responsibleId, setResponsibleId] = useState("none")
  const [search, setSearch] = useState("")
  const [members, setMembers] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    if (!open) return
    setName(station?.name ?? "")
    setSections(station?.classifications ?? [])
    setProducts(new Set(station?.productIds ?? []))
    setResponsibleId(station?.responsible?.id ?? "none")
    setSearch("")
    ensureTeamMembersLoaded()
      .then(() => {
        const scope = businessId && businessId !== "main" ? businessId : "dashboard"
        setMembers(
          getTeamMembers()
            .filter((m) => m.scope === "dashboard" || m.scope === scope)
            .map((m) => ({ id: m.id, name: m.name?.trim() || m.email })),
        )
      })
      .catch(() => setMembers([]))
  }, [open, station, businessId])

  // Si el responsable guardado ya no está en Equipo, se sigue mostrando con su nombre.
  const memberOptions = useMemo(() => {
    const list = [...members]
    if (station?.responsible && !list.some((m) => m.id === station.responsible!.id)) list.push(station.responsible)
    return list
  }, [members, station])

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return [...items]
      .filter((i) => !q || i.name.toLowerCase().includes(q))
      .sort((a, b) => Number(products.has(b.id)) - Number(products.has(a.id)) || a.name.localeCompare(b.name))
  }, [items, search, products])

  const suggestFromRecipes = () => {
    const inInventory = new Set(items.map((i) => i.id))
    const fromRecipes = suggestStations(recipes, ingredients, (c) => c).filter((s) => sections.includes(s.classifications[0]))
    setProducts((prev) => {
      const next = new Set(prev)
      for (const s of fromRecipes) for (const id of s.productIds) if (inInventory.has(id)) next.add(id)
      return next
    })
  }

  const toggle = <T,>(set: Set<T>, value: T, on: boolean) => {
    const next = new Set(set)
    if (on) next.add(value)
    else next.delete(value)
    return next
  }

  const submit = () => {
    const responsible = memberOptions.find((m) => m.id === responsibleId)
    onSave({
      id: station?.id ?? newStationId(),
      name: name.trim(),
      classifications: sections,
      productIds: [...products],
      ...(responsible ? { responsible } : {}),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{station ? t("stations_edit_title") : t("stations_new_title")}</DialogTitle>
          <DialogDescription>{t("stations_edit_desc")}</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 flex-1 space-y-5 overflow-y-auto px-1">
          <div className="space-y-1.5">
            <Label htmlFor="station-name">{t("stations_name_label")}</Label>
            <Input id="station-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("stations_name_placeholder")} autoFocus />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="station-responsible">{t("stations_responsible_label")}</Label>
            <Select value={responsibleId} onValueChange={setResponsibleId}>
              <SelectTrigger id="station-responsible" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("stations_responsible_none")}</SelectItem>
                {memberOptions.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("stations_responsible_hint")}</p>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">{t("stations_sections_label")}{" "}<InfoHint about={t("stations_sections_label")}>{t("stations_sections_hint")}</InfoHint></legend>
            <div className="flex flex-wrap gap-2 pt-1" data-testid="station-sections">
              {KITCHEN_SECTIONS.map((c) => {
                const on = sections.includes(c)
                const other = takenSections.get(c)
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSections((prev) => (on ? prev.filter((x) => x !== c) : [...prev, c]))}
                    title={other && !on ? t("stations_section_taken").replace("{station}", other) : undefined}
                    className={cn(
                      "min-h-[36px] rounded-md border px-3 py-1.5 text-sm transition-colors",
                      on ? "border-foreground bg-secondary font-semibold text-foreground ring-1 ring-foreground" : "border-border bg-card text-foreground hover:border-primary/40",
                    )}
                  >
                    {sectionLabel(c)}
                    {other && !on ? <span className="ml-1 text-xs text-muted-foreground">· {other}</span> : null}
                  </button>
                )
              })}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm font-medium">
                {t("stations_products_label")} · {products.size}
              </legend>
              {sections.length > 0 && (
                <Button type="button" size="sm" variant="outline" onClick={suggestFromRecipes} data-testid="station-suggest-products">
                  {t("stations_suggest_products")}
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t("stations_products_hint")}</p>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("inventario_search_placeholder")}
                aria-label={t("inventario_search_placeholder")}
                className="pl-8"
              />
            </div>
            <ul className="max-h-[32vh] divide-y divide-border overflow-y-auto rounded-md border border-border" data-testid="station-products">
              {visibleItems.map((i) => (
                <li key={i.id}>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 px-3 py-2">
                    <Checkbox checked={products.has(i.id)} onCheckedChange={(v) => setProducts((prev) => toggle(prev, i.id, v === true))} />
                    <span className="min-w-0 flex-1 truncate text-sm">{i.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{getCategoryLabel(i.category, language)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        </div>
        <DialogFooter className="flex-col-reverse gap-2 pt-2 sm:flex-row">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common_cancel")}
          </Button>
          <Button onClick={submit} disabled={!name.trim()} data-testid="station-save">
            {t("common_save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
