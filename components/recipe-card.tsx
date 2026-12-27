"use client"

import { compactRecipeQuantity } from "@/lib/recipe-quantity"
import { recipeMeasuredYield } from "@/lib/yield-units"
import { DishTagIcons } from "@/components/dish-tag-icons"
import type { DishTag } from "@/lib/dish-tags"
import { useCanSeeCosts } from "@/components/cost-gate"
import { useState } from "react"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Eye,
  Edit,
  Utensils,
  ArrowRightLeft,
} from "lucide-react"
import { formatCurrency } from "@/lib/currency"
import type { Recipe, Classification } from "@/types/recipe"
import { useLanguage } from "@/contexts/language-context"
import { getClassificationLabel } from "@/lib/classification-labels"
import { openOnActivate } from "@/components/detail-panel"
import { getYieldUnitLabelFor } from "@/lib/ingredient-labels"
import { getRecipeStepLabel } from "@/lib/recipe-step-labels"
import { formatDate, formatDayMonth } from "@/lib/date-format"

interface RecipeCardProps {
  recipe: Recipe
  businessId?: string | null
  viewMode?: "grid" | "list"
  onEdit: (recipe: Recipe) => void
  onDelete: (recipe: Recipe) => void
  onDuplicate: (recipe: Recipe) => void
  onView: (recipe: Recipe) => void
  onMigrate?: (recipe: Recipe) => void
  /** Doble click en la tarjeta: abre el panel lateral con todas las opciones de la receta. */
  onOpenDetails?: (recipe: Recipe) => void
  /** Alérgenos y tipo de plato (docs/324), ya calculados por Mis Recetas. */
  dishTags?: DishTag[]
}

export function RecipeCard({
  recipe,
  businessId,
  viewMode = "grid",
  onEdit,
  onDelete,
  onDuplicate,
  onView,
  dishTags,
  onMigrate,
  onOpenDetails,
}: RecipeCardProps) {
  const [imageError, setImageError] = useState(false)
  const { language, t } = useLanguage()
  const seeCosts = useCanSeeCosts() // docs/304

  // Calcular estadísticas de la receta
  // BUG CORREGIDO: unitCost/yield/procedures no existen en Recipe (types/recipe.ts) —
  // siempre daban undefined, así que"Porciones"mostraba 1 y"Pasos"mostraba 0 para
  // TODAS las recetas sin importar sus valores reales. Los campos reales son
  // costPerServing, yieldAmount y procedure.
  const stats = {
    totalCost: recipe.totalCost || 0,
    costPerServing: recipe.costPerServing || 0,
    yield: recipeMeasuredYield(recipe),
    ingredientsCount: recipe.ingredients?.length || 0,
    proceduresCount: recipe.procedure?.length || 0,
  }

  // Determinar el color del badge según la clasificación
  // Clasificación en una etiqueta neutra (docs/371; antes un color distinto por clase, con rosas y
  // cianes a mano fuera del tema, docs/229). Las subrecetas se distinguen con el tono del tema.
  const getClassificationColor = (classification: string) =>
    classification === "Sub Receta" ? "bg-primary-soft text-foreground border-primary/30" : "bg-card text-foreground border-border"

  // Vista de lista (móvil y desktop)
  if (viewMode === "list") {
    return (
      <Card
        className="border-border hover:bg-canvas-alt transition-colors duration-150 bg-card cursor-pointer"
        {...openOnActivate(() => onOpenDetails?.(recipe))}
        data-recipe-card={recipe.id}
        title={t("recipecard_double_click_hint")}
      >
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Foto solo si la receta la tiene (docs/371). */}
            {recipe.image && !imageError && (
              <div className="h-20 w-full flex-shrink-0 overflow-hidden rounded-lg bg-muted sm:h-24 sm:w-24">
                <img loading="lazy" decoding="async" src={recipe.image} alt={recipe.name} className="w-full h-full object-cover" onError={() => setImageError(true)} />
              </div>
            )}

            {/* Contenido principal */}
            <div className="flex-1 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-3">
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-foreground text-base sm:text-lg truncate">{recipe.name}</h3>
                  <DishTagIcons tags={dishTags} className="mt-1" />
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <Badge
                      variant="outline"
                      className={`text-xs ${getClassificationColor(recipe.classification || "Otros")}`}
                    >
                      {recipe.classification
                        ? getClassificationLabel(recipe.classification as Classification, language)
                        : t("recipecard_unclassified")}
                    </Badge>
                    {recipe.plate && (
                      <Badge variant="secondary" className="text-xs bg-muted text-muted-foreground">
                        <Utensils className="h-3 w-3 mr-1" />
                        {getRecipeStepLabel(recipe.plate, language)}
                      </Badge>
                    )}
                    {recipe.metadata?.migratedFrom && (
                      <Badge
                        variant="outline"
                        className="text-xs"
                      >
                        <ArrowRightLeft className="h-2 w-2 mr-1" />
                        {t("recipecard_migrated_badge")}
                      </Badge>
                    )}
                  </div>
                </div>

              </div>

              {/* Cifras sin íconos (docs/371): el monto ya lleva el símbolo de la moneda. */}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4 sm:text-sm">
{seeCosts && (
                <div>
                  <dt className="text-xs text-muted-foreground">{t("recipecard_total_cost")}</dt>
                  <dd className="font-semibold tabular-nums text-foreground">{formatCurrency(stats.totalCost)}</dd>
                </div>
)}
                <div>
                  <dt className="text-xs text-muted-foreground">{t("recipecard_yield_label")}</dt>
                  <dd className="font-semibold tabular-nums text-foreground">{stats.yield > 0 ? `${compactRecipeQuantity(stats.yield)} ${getYieldUnitLabelFor(recipe.yieldUnit || "porciones", language, stats.yield)}` : ""}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{t("recipecard_ingredients")}</dt>
                  <dd className="font-semibold tabular-nums text-foreground">{stats.ingredientsCount}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{t("recipecard_updated")}</dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    {recipe.metadata?.updatedAt ? formatDayMonth(recipe.metadata.updatedAt) : "—"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  // Vista de grid (solo desktop)
  return (
    <Card
      className="border-border transition-all duration-300 bg-card group cursor-pointer"
      {...openOnActivate(() => onOpenDetails?.(recipe))}
        data-recipe-card={recipe.id}
      title={t("recipecard_double_click_hint")}
    >
      <CardHeader className="p-4 pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-foreground text-lg leading-tight line-clamp-2">{recipe.name}</h3>
            <DishTagIcons tags={dishTags} className="mt-1.5" />
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <Badge
                variant="outline"
                className={`text-xs ${getClassificationColor(recipe.classification || "Otros")}`}
              >
                {recipe.classification
                  ? getClassificationLabel(recipe.classification as Classification, language)
                  : t("recipecard_unclassified")}
              </Badge>
              {recipe.plate && (
                <Badge variant="secondary" className="text-xs bg-muted text-muted-foreground">
                  <Utensils className="h-3 w-3 mr-1" />
                  {getRecipeStepLabel(recipe.plate, language)}
                </Badge>
              )}
              {recipe.metadata?.migratedFrom && (
                <Badge variant="outline" className="text-xs">
                  <ArrowRightLeft className="h-2 w-2 mr-1" />
                  {t("recipecard_migrated_badge")}
                </Badge>
              )}
            </div>
          </div>

        </div>
      </CardHeader>

      <CardContent className="p-4 pt-0">
        {/* Imagen: solo cuando la receta tiene foto; sin foto no se dibuja un relleno (docs/371). */}
        {recipe.image && !imageError && (
          <div className="mb-4 h-48 w-full overflow-hidden rounded-lg bg-muted">
            <img
              loading="lazy" decoding="async"
              src={recipe.image}
              alt={recipe.name}
              className="w-full h-full object-cover"
              onError={() => setImageError(true)}
            />
          </div>
        )}

        {/* Cifras como una lista de cocina: etiqueta a la izquierda, valor a la derecha, sin íconos
            (el monto ya lleva el símbolo de la moneda), docs/371. */}
        <div className="space-y-3">
          <dl className="divide-y divide-border border-y border-border text-sm">
{seeCosts && (
            <div className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-muted-foreground">{t("recipecard_total_cost")}</dt>
              <dd className="font-semibold tabular-nums text-foreground">{formatCurrency(stats.totalCost)}</dd>
            </div>
)}
            <div className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-muted-foreground">{t("recipecard_yield_label")}</dt>
              <dd className="font-semibold tabular-nums text-foreground">{stats.yield > 0 ? `${compactRecipeQuantity(stats.yield)} ${getYieldUnitLabelFor(recipe.yieldUnit || "porciones", language, stats.yield)}` : ""}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-muted-foreground">{t("recipecard_ingredients")}</dt>
              <dd className="font-semibold tabular-nums text-foreground">{stats.ingredientsCount}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-muted-foreground">{t("recipecard_steps")}</dt>
              <dd className="font-semibold tabular-nums text-foreground">{stats.proceduresCount}</dd>
            </div>
          </dl>

          {/* Fecha de actualización */}
          {recipe.metadata?.updatedAt && (
            <div className="pt-2 border-t border-border">
              <p className="text-xs text-muted-foreground">
                {t("recipecard_updated_prefix")}{" "}
                {formatDate(recipe.metadata.updatedAt)}
              </p>
            </div>
          )}

          {/* Indicador de migración */}
          {recipe.metadata?.migratedFrom && (
            <div className="pt-2 border-t border-border">
              <p className="text-xs text-info flex items-center gap-1">
                <ArrowRightLeft className="h-3 w-3" />
                {t("recipecard_migrated_from_prefix")}{" "}
                {recipe.metadata.migratedFrom === "main"
                  ? t("recipecard_migrated_from_dashboard")
                  : t("recipecard_migrated_from_business")}
              </p>
            </div>
          )}
        </div>

        {/* Botones de acción principales */}
        <div className="flex gap-2 mt-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onView(recipe)}
            className="flex-1"
          >
            <Eye className="h-4 w-4 mr-2" />
            {t("recipecard_view_short")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onEdit(recipe)}
            className="flex-1"
          >
            <Edit className="h-4 w-4 mr-2" />
            {t("recipecard_edit")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
