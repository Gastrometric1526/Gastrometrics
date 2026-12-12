"use client"

/**
 * «Continúa donde lo dejaste» (docs/407): lo que la persona dejó a medias en este espacio
 * (borradores automáticos de receta, ingrediente, menú, orden de compra e inventario), con
 * un enlace que abre el formulario con el borrador ya puesto. Sin borradores no se muestra.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { loadFormDraft } from "@/lib/storage/form-draft"
import { isRecipeDraftMeaningful, loadRecipeDraft } from "@/lib/storage/recipe-draft"
import { continueItems, type ContinueItem, type ContinueKind } from "@/lib/continue-drafts"
import { formatDateTime } from "@/lib/date-format"

const KIND_TEXT = {
  recipe: "continue_kind_recipe",
  ingredient: "continue_kind_ingredient",
  menu: "continue_kind_menu",
  purchaseOrder: "continue_kind_purchase_order",
  inventory: "continue_kind_inventory",
} as const satisfies Record<ContinueKind, string>

type Named<T> = { data: T; savedAt: string } | null
const draftOf = <T,>(d: Named<T>, name: (data: T) => unknown) => (d ? { savedAt: d.savedAt, name: String(name(d.data) ?? "") } : null)

export function ContinueCard({ businessId = null }: { businessId?: string | null }) {
  const { user } = useAuth()
  const { t } = useLanguage()
  const [items, setItems] = useState<ContinueItem[]>([])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    void (async () => {
      const recipe = await loadRecipeDraft(user.id, businessId).catch(() => null)
      if (cancelled) return
      setItems(
        continueItems(
          {
            recipe: recipe && isRecipeDraftMeaningful(recipe.recipe) ? { savedAt: recipe.savedAt, name: recipe.recipe.name } : null,
            ingredient: draftOf(loadFormDraft<{ formData?: { name?: string } }>("ingredient", user.id, businessId), (d) => d.formData?.name),
            menu: draftOf(loadFormDraft<{ menuName?: string }>("menu", user.id, businessId), (d) => d.menuName),
            purchaseOrder: draftOf(loadFormDraft<{ formData?: { supplier?: string } }>("purchaseOrder", user.id, businessId), (d) => d.formData?.supplier),
            inventory: draftOf(loadFormDraft<unknown>("inventory", user.id, businessId), () => ""),
          },
          businessId,
        ),
      )
    })()
    return () => {
      cancelled = true
    }
  }, [user, businessId])

  if (items.length === 0) return null
  return (
    <section aria-labelledby="continue-card-title" className="space-y-3">
      <h2 id="continue-card-title" className="text-sm font-semibold text-text-4">
        {t("continue_title")}
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {items.map((item) => (
          <li key={item.kind}>
            <Link
              href={item.href}
              className="flex min-h-[56px] items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {t(KIND_TEXT[item.kind])}
                  {item.name ? <span className="text-text-3"> · {item.name}</span> : null}
                </p>
                <p className="text-xs text-text-3">{t("continue_saved_at").replace("{date}", formatDateTime(item.savedAt))}</p>
              </div>
              <span className="inline-flex shrink-0 items-center text-sm font-medium text-primary">
                {t("continue_action")}
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
