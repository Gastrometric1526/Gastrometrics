"use client"

import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { Badge } from "@/components/ui/badge"
import type { IngredientRecipeUsage } from "@/lib/ingredient-recipe-usage"

export type IngredientRecipeUsageStatus = "ready" | "restricted" | "unavailable" | "partial"

/** Lista en el panel existente: solo nombres, tipo de vínculo y acceso a la ficha en modo vista. */
export function IngredientUsageList({
  businessId,
  status,
  usages,
  editDirect = false,
}: {
  businessId?: string | null
  status: IngredientRecipeUsageStatus
  usages: IngredientRecipeUsage[]
  /** Solo desde eliminación y con permiso de editar: corregir la referencia directa, no la heredada. */
  editDirect?: boolean
}) {
  const { t } = useLanguage()

  return (
    <section className="space-y-2 pb-4" aria-label={t("ingredient_usage_title")} data-testid="ingredient-recipe-usage">
      <h3 className="text-sm font-semibold text-foreground">{t("ingredient_usage_title")}</h3>
      {status === "partial" && <p className="text-sm text-muted-foreground" role="status">{t("ingredient_usage_partial")}</p>}
      {status === "restricted" || status === "unavailable" ? (
        <p className="text-sm text-muted-foreground" role="status">
          {t(status === "restricted" ? "ingredient_usage_restricted" : "ingredient_usage_unavailable")}
        </p>
      ) : usages.length === 0 ? (
        status === "ready" ? <p className="text-sm text-muted-foreground">{t("ingredient_usage_empty")}</p> : null
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {usages.map((usage) => (
            <li key={usage.id}>
              <Link
                href={`/ficha-tecnica/${encodeURIComponent(usage.id)}?business=${encodeURIComponent(businessId || "main")}&mode=${editDirect && usage.direct ? "edit" : "view"}`}
                prefetch={false}
                className="flex items-center justify-between gap-2 p-3 hover:bg-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                <div className="min-w-0 space-y-1">
                  <p className="break-words text-sm font-medium text-foreground">{usage.name}</p>
                  <div className="flex flex-wrap gap-1">
                    {usage.isSubRecipe && <Badge variant="outline" className="font-normal">{t("ingredient_usage_subrecipe")}</Badge>}
                    <Badge variant="secondary" className="font-normal">{t(usage.direct ? "ingredient_usage_direct" : "ingredient_usage_indirect")}</Badge>
                    {editDirect && usage.direct && <span className="text-xs text-primary">{t("misrecetas_menu_edit")}</span>}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
