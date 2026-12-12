"use client"

/**
 * Figuras propias de los artículos de /recursos (docs/419). Se dibujan con HTML y los textos de
 * cada idioma (nada de imágenes con texto adentro), así se leen en los 6 idiomas y en claro u
 * oscuro. Los números salen del ejemplo del artículo, calculado con las funciones de la app.
 */

import { useLanguage } from "@/contexts/language-context"
import type { TranslationKey } from "@/lib/i18n/translations"

type Cell = { labelKey: TranslationKey; dishKey: TranslationKey; descKey: TranslationKey }

/**
 * Matriz de Menu Engineering (Kasavana y Smith) con los 4 platos del ejemplo: arriba lo que deja
 * más que el margen promedio, a la derecha lo que llega a la línea de popularidad (70 % de la
 * venta pareja), igual que `classifyMenuEngineering`.
 */
export function MenuEngineeringFigure() {
  const { t } = useLanguage()
  const rows: Cell[][] = [
    [
      { labelKey: "finanzas_class_puzzle_label", dishKey: "resource_platos_fig_puzzle", descKey: "resource_platos_fig_puzzle_desc" },
      { labelKey: "finanzas_class_estrella_label", dishKey: "resource_platos_fig_star", descKey: "resource_platos_fig_star_desc" },
    ],
    [
      { labelKey: "finanzas_class_perro_label", dishKey: "resource_platos_fig_dog", descKey: "resource_platos_fig_dog_desc" },
      { labelKey: "finanzas_class_vaca_label", dishKey: "resource_platos_fig_cow", descKey: "resource_platos_fig_cow_desc" },
    ],
  ]

  return (
    <figure className="space-y-3">
      <div className="rounded-lg border border-hairline bg-canvas-alt p-4 sm:p-5">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
          <div className="flex items-center justify-center">
            <span className="text-xs font-semibold text-text-3 [writing-mode:vertical-rl] rotate-180">{t("resource_platos_fig_axis_margin")}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            {rows.flat().map((cell) => (
              <div key={cell.labelKey} className="min-w-0 rounded-md border border-hairline bg-card p-3 sm:p-4 space-y-1">
                <p className="text-sm font-semibold text-foreground">{t(cell.labelKey)}</p>
                <p className="text-sm text-foreground break-words">{t(cell.dishKey)}</p>
                <p className="text-xs text-text-3 break-words">{t(cell.descKey)}</p>
              </div>
            ))}
          </div>
          <span />
          <p className="text-center text-xs font-semibold text-text-3">{t("resource_platos_fig_axis_popularity")}</p>
        </div>
      </div>
      <figcaption className="text-sm text-text-3 text-center text-pretty">{t("resource_platos_fig_caption")}</figcaption>
    </figure>
  )
}
