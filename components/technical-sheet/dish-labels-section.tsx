"use client"

/**
 * «Alérgenos y tipo de plato» en la Ficha Técnica (docs/137, docs/324).
 * - Alérgenos y proteínas: se heredan de los ingredientes y subrecetas (con de dónde viene cada uno).
 * - Vegano, vegetariano, sin gluten y sin alérgenos: los CONFIRMA la persona, y solo se pueden
 *   marcar si los ingredientes no dicen lo contrario (`validClaims`). Ej.: harina de arroz sin
 *   gluten marcado → el plato puede declararse «sin gluten».
 * - «Puede contener trazas de…»: contacto cruzado en la cocina, a mano.
 * Nada es obligatorio, pero se recomienda: es lo que ve el cliente en la carta y en la ficha.
 * Plegable (pedido del dueño, docs/358): empieza plegada con el resumen de lo que verá el
 * cliente y recuerda si la persona la deja abierta (`DISH_LABELS_OPEN_KEY`).
 * Rediseño (pedido del dueño, docs/432): tres preguntas —qué contiene, para quién es apto y qué
 * trazas puede tener— con íconos grandes; las explicaciones van en un «?» junto a cada título.
 */

import { useEffect, useId, useMemo, useState } from "react"
import { Check, ChevronDown, Plus } from "lucide-react"
import { ALLERGENS, allergenLabelKey, getRecipeAllergens, type AllergenKey } from "@/lib/allergens"
import { dishLabels, type DietClaims } from "@/lib/diet"
import { dishTags, proteinLabelKey, type DishTag } from "@/lib/dish-tags"
import { DietIcon } from "@/components/icons/diet-icon"
import { Card, CardContent } from "@/components/ui/card"
import { InfoHint } from "@/components/info-hint"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { cn } from "@/lib/utils"
import type { Ingredient } from "@/types/ingredient"
import type { Recipe } from "@/types/recipe"

/** Si la persona dejó abierta la sección (en este navegador). Sin guardar: plegada. */
export const DISH_LABELS_OPEN_KEY = "gm_ficha_dish_labels_open"

type ClaimKey = "vegan" | "vegetarian" | "glutenFree" | "allergenFree"
const CLAIMS: { key: ClaimKey; icon: "vegan" | "vegetarian" | "gluten_free" | "allergen_free"; label: "diet_vegan" | "diet_vegetarian" | "diet_gluten_free" | "diet_allergen_free" }[] = [
  { key: "vegetarian", icon: "vegetarian", label: "diet_vegetarian" },
  { key: "vegan", icon: "vegan", label: "diet_vegan" },
  { key: "glutenFree", icon: "gluten_free", label: "diet_gluten_free" },
  { key: "allergenFree", icon: "allergen_free", label: "diet_allergen_free" },
]

/** Etiqueta corta con su ícono: alérgenos en aviso, lo confirmado en verde, proteínas neutras. */
function TagPill({ tag }: { tag: DishTag }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        tag.kind === "claim" ? "bg-success-soft text-success" : tag.kind === "protein" ? "bg-muted text-foreground" : "bg-warning-soft text-warning",
      )}
    >
      <DietIcon k={tag.key} className="h-4 w-4" />
      {tag.text}
    </span>
  )
}

function SectionTitle({ children, help }: { children: string; help: string[] }) {
  return (
    <h4 className="flex items-center gap-1.5 text-sm font-semibold">
      {children}
      <InfoHint about={children}>
        {help.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </InfoHint>
    </h4>
  )
}

export function DishLabelsSection({
  recipe,
  ingredients,
  recipes,
  onChange,
}: {
  recipe: Recipe
  ingredients: Ingredient[]
  recipes: Recipe[]
  onChange: (claims: DietClaims | undefined) => void
}) {
  const { t } = useLanguage()
  const labels = useMemo(() => dishLabels(recipe, ingredients, recipes), [recipe, ingredients, recipes])
  const claims = recipe.dietClaims ?? {}
  const traces = claims.mayContain ?? []

  // De qué ingredientes (o subrecetas) viene cada alérgeno, para que se pueda comprobar.
  const sourcesOf = useMemo(() => {
    const byId = new Map(ingredients.map((i) => [i.id, i]))
    return (key: AllergenKey) =>
      [
        ...new Set(
          (recipe.ingredients || [])
            .map((l) => (l.ingredientId ? byId.get(l.ingredientId) : undefined))
            .filter((i): i is Ingredient => {
              if (!i) return false
              if ((i.allergens || []).includes(key)) return true
              const subId = i.recipeId || i.recipeData?.originalRecipeId
              const sub = subId ? recipes.find((r) => r.id === subId) : undefined
              return !!sub && getRecipeAllergens(sub, ingredients, recipes).includes(key)
            })
            .map((i) => i.name),
        ),
      ]
  }, [recipe.ingredients, ingredients, recipes])

  // Por qué no se puede marcar cada declaración (si no se puede).
  const blocked = (key: ClaimKey): string | null => {
    const d = labels.diet
    if (key === "vegetarian" && !d.vegetarian) return t("dish_labels_has").replace("{list}", d.meatFrom.join(", "))
    if (key === "vegan" && !d.vegan) return t("dish_labels_has").replace("{list}", [...d.meatFrom, ...d.animalFrom].join(", "))
    if (key === "glutenFree" && (labels.allergens.includes("gluten") || traces.includes("gluten")))
      return t("dish_labels_has").replace("{list}", sourcesOf("gluten").join(", ") || t("diet_traces_short"))
    if (key === "allergenFree" && (labels.allergens.length > 0 || traces.length > 0)) return t("dish_labels_has_allergens")
    return null
  }

  const setClaim = (key: ClaimKey, on: boolean) => {
    const next: DietClaims = { ...claims, [key]: on || undefined }
    if (key === "vegan" && on) next.vegetarian = true
    clean(next)
  }
  const toggleTrace = (key: AllergenKey) => clean({ ...claims, mayContain: traces.includes(key) ? traces.filter((k) => k !== key) : [...traces, key] })
  const clean = (c: DietClaims) => {
    const out: DietClaims = {}
    if (c.vegan) out.vegan = true
    if (c.vegetarian) out.vegetarian = true
    if (c.glutenFree) out.glutenFree = true
    if (c.allergenFree) out.allergenFree = true
    if (c.mayContain && c.mayContain.length) out.mayContain = ALLERGENS.filter((k) => c.mayContain!.includes(k))
    onChange(Object.keys(out).length ? out : undefined)
  }

  const preview = dishTags(labels, t)

  const [open, setOpen] = useState(false)
  useEffect(() => {
    try {
      setOpen(localStorage.getItem(DISH_LABELS_OPEN_KEY) === "1")
    } catch {
      /* sin almacenamiento: plegada */
    }
  }, [])
  const toggle = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(DISH_LABELS_OPEN_KEY, next ? "1" : "0")
    } catch {
      /* sin almacenamiento: solo por esta vez */
    }
  }
  const bodyId = useId()
  // Las 14 opciones de trazas solo se ven al pedirlas.
  const [pickingTraces, setPickingTraces] = useState(false)
  const tracePickerId = useId()
  const traceOptions = ALLERGENS.filter((k) => !labels.allergens.includes(k))
  const selectedTraces = traceOptions.filter((k) => traces.includes(k))

  return (
    <Card className="w-full mx-auto" data-tour="ficha-dish-labels">
      <CardContent className={cn("px-3 sm:px-6", open ? "space-y-6 pt-5" : "py-4")}>
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h3 className="min-w-0 flex-1 text-xl font-bold leading-tight">
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-controls={bodyId}
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("dish_labels_title")}
                <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                  {open ? t("dish_labels_hide") : t("dish_labels_show")}
                  <ChevronDown className={cn("h-4 w-4", open && "rotate-180")} aria-hidden />
                </span>
              </button>
            </h3>
            {/* «?» con qué son los alérgenos y de dónde salen (pedido del dueño, docs/421). */}
            <InfoHint about={t("dish_labels_help_title")}>
              <p className="font-semibold">{t("dish_labels_help_title")}</p>
              <div className="space-y-2" data-testid="dish-labels-help">
                <p>{t("dish_labels_help_intro")}</p>
                <p>{t("dish_labels_recommended")}</p>
              </div>
            </InfoHint>
          </div>
          {!open &&
            (preview.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {preview.map((tag) => (
                  <TagPill key={`${tag.kind}-${tag.key}`} tag={tag} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t("dish_labels_collapsed_empty")}</p>
            ))}
        </div>

        {open && (
          <div id={bodyId} className="space-y-6">
            {/* 1. Qué contiene: sale de los ingredientes */}
            <section className="space-y-3" data-testid="dish-contains">
              <SectionTitle help={[t("dish_labels_help_where")]}>{t("dish_labels_contains")}</SectionTitle>
              {labels.allergens.length + labels.proteins.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("allergens_recipe_none")}</p>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {labels.allergens.map((key) => (
                    <li key={key} className="flex items-center gap-3 rounded-lg bg-warning-soft px-3 py-2.5">
                      <DietIcon k={key} className="h-7 w-7 shrink-0 text-warning" />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold leading-snug">{t(allergenLabelKey(key))}</span>
                        <span className="block break-words text-xs text-muted-foreground">{sourcesOf(key).join(", ")}</span>
                      </span>
                    </li>
                  ))}
                  {labels.proteins.map((p) => (
                    <li key={p} className="flex items-center gap-3 rounded-lg bg-muted px-3 py-2.5">
                      <DietIcon k={p} className="h-7 w-7 shrink-0 text-muted-foreground" />
                      <span className="text-sm font-semibold leading-snug">{t(proteinLabelKey(p))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 2. Para quién es apto: lo confirma la persona */}
            <section className="space-y-3" data-testid="dish-suitable">
              <SectionTitle help={[t("dish_labels_confirm_hint"), t("dish_labels_check_kitchen")]}>{t("dish_labels_suitable")}</SectionTitle>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {CLAIMS.map((c) => {
                  const why = blocked(c.key)
                  const on = !!claims[c.key] && !why
                  return (
                    <button
                      key={c.key}
                      type="button"
                      role="switch"
                      aria-checked={on}
                      disabled={!!why}
                      onClick={() => setClaim(c.key, !on)}
                      className={cn(
                        "flex min-h-[56px] items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        on ? "border-success bg-success-soft" : why ? "cursor-not-allowed border-dashed border-border" : "border-border hover:border-foreground/40",
                      )}
                    >
                      <DietIcon k={c.icon} className={cn("h-7 w-7 shrink-0", on ? "text-success" : "text-muted-foreground")} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm font-semibold leading-snug", why && "text-muted-foreground")}>{t(c.label)}</span>
                        <span className={cn("block break-words text-xs", on ? "text-success" : "text-muted-foreground")}>
                          {why ?? (on ? t("dish_labels_confirmed") : t("dish_labels_tap"))}
                        </span>
                      </span>
                      {on && <Check className="h-5 w-5 shrink-0 text-success" aria-hidden />}
                    </button>
                  )
                })}
              </div>
            </section>

            {/* 3. Trazas: el control queda fijo; la selección se abre debajo, sin mezclarla con el título. */}
            <section className="space-y-3" data-testid="dish-traces">
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
                <SectionTitle help={[t("dish_labels_help_traces")]}>{t("dish_labels_traces_title")}</SectionTitle>
                <Button type="button" size="sm" variant="outline" className="min-h-11 h-auto gap-2 whitespace-normal" aria-expanded={pickingTraces} aria-controls={tracePickerId} onClick={() => setPickingTraces((v) => !v)}>
                  {pickingTraces ? <Check className="h-4 w-4" aria-hidden /> : selectedTraces.length === 0 ? <Plus className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
                  {pickingTraces ? t("dish_labels_traces_done") : selectedTraces.length > 0 ? t("dish_labels_traces_change") : t("dish_labels_traces_add")}
                </Button>
              </div>
              <div id={tracePickerId} hidden={!pickingTraces}>
                {pickingTraces && <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/20 p-2 sm:grid-cols-3 lg:grid-cols-4" role="group" aria-label={t("dish_labels_traces")}>
                  {traceOptions.map((key) => {
                    const on = traces.includes(key)
                    return (
                      <button key={key} type="button" aria-pressed={on} onClick={() => toggleTrace(key)}
                        className={cn("flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-2 py-2 text-left text-xs font-medium sm:text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          on ? "border-warning bg-warning-soft text-warning" : "border-border bg-background hover:bg-accent")}
                      >
                        <DietIcon k={key} className="h-5 w-5 shrink-0" />
                        <span className="min-w-0 flex-1 break-words">{t(allergenLabelKey(key))}</span>
                        {on && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                      </button>
                    )
                  })}
                </div>}
              </div>
              {!pickingTraces && selectedTraces.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label={t("dish_labels_traces")}>
                {selectedTraces.map((key) => <button key={key} type="button" aria-pressed onClick={() => toggleTrace(key)}
                    className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-warning bg-warning-soft px-3 py-1 text-left text-xs font-medium text-warning focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <DietIcon k={key} className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 break-words">{t(allergenLabelKey(key))}</span>
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                </button>)}
              </div>}
            </section>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
