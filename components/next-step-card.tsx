"use client"

/**
 * «Sigue con esto» (docs/453): una línea dentro de la pantalla, nunca una ventana. Las reglas están
 * en lib/next-step.ts. Al abrirla o cerrarla no vuelve a salir para ese negocio en este aparato.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRight, X } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { ensureMenusLoaded, useMenus } from "@/lib/menus"
import { nextStep, type NextStepPlace } from "@/lib/next-step"
import { hasFeatureAccess } from "@/lib/plan-access"
import { ensureIngredientsLoaded, useIngredients } from "@/lib/storage/ingredients"
import { ensureInventoryLoaded, useInventory } from "@/lib/storage/inventory"
import { ensurePurchaseOrdersLoaded, usePurchaseOrders } from "@/lib/storage/purchase-orders"
import { ensureRecipesLoaded, isSubRecipe, useRecipes } from "@/lib/storage/recipes"
import { ensureSalesImportsLoaded, getSalesImports } from "@/lib/storage/sales-imports"
import type { TranslationKey } from "@/lib/i18n/translations"

export function NextStepCard({ place, businessId }: { place: NextStepPlace; businessId?: string | null }) {
  const { user } = useAuth()
  const { t } = useLanguage()
  const biz = businessId || "main"
  const ingredients = useIngredients(biz)
  const recipes = useRecipes(biz)
  const menus = useMenus(biz)
  const inventory = useInventory(biz)
  const orders = usePurchaseOrders(biz)
  const [ready, setReady] = useState(false)
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set())
  const key = user ? `gm_next_step:${user.id}:${biz}` : ""

  useEffect(() => {
    if (!key) return
    let alive = true
    setReady(false)
    try {
      setSeen(new Set(JSON.parse(localStorage.getItem(key) || "[]") as string[]))
    } catch {
      setSeen(new Set())
    }
    // Con todo leído: antes, un menú que aún carga parecería «sin menús». Si algo falla, no sale.
    Promise.all([ensureIngredientsLoaded(biz), ensureRecipesLoaded(biz), ensureMenusLoaded(biz), ensureInventoryLoaded(biz), ensurePurchaseOrdersLoaded(biz), ensureSalesImportsLoaded(biz)]).then(
      () => alive && setReady(true),
      () => {},
    )
    return () => {
      alive = false
    }
  }, [key, biz])

  if (!ready) return null
  const dishes = recipes.filter((r) => !isSubRecipe(r))
  const step = nextStep(
    place,
    {
      ingredients: ingredients.length,
      recipes: dishes.length,
      withoutPrice: dishes.filter((r) => !(r.unitPrice && r.unitPrice > 0)).map((r) => ({ id: r.id, name: r.name })),
      menus: menus.length,
      inventory: inventory.length,
      low: inventory.filter((i) => i.status === "critical" || i.status === "low").length,
      openOrders: orders.filter((o) => o.status !== "received" && o.status !== "cancelled").length,
      salesDays: getSalesImports(biz).length,
    },
    hasFeatureAccess,
    seen,
    biz,
  )
  if (!step) return null

  const close = () => {
    // Precio y faltantes vuelven a hacer falta con lo nuevo: se cierran solo por esta visita.
    const next = new Set(seen).add(step.id)
    setSeen(next)
    if (step.id === "price" || step.id === "order") return
    try {
      localStorage.setItem(key, JSON.stringify([...next].filter((id) => id !== "price" && id !== "order")))
    } catch {
      /* sin almacenamiento: vuelve a salir en la próxima visita */
    }
  }
  const text = t(`next_step_${step.id}` as TranslationKey)
    .replace("{name}", step.params.name)
    .replace("{n}", step.params.n)

  return (
    <section className="flex items-center gap-3 border-l-2 border-primary bg-primary/5 py-2 pl-4 pr-1" aria-label={t("next_step_title")} data-testid="next-step">
      <div className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-sm text-foreground [overflow-wrap:anywhere]">{text}</p>
        <Link href={step.href} onClick={close} className="inline-flex min-h-9 shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline">
          {t(`next_step_${step.id}_cta` as TranslationKey)}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <button type="button" onClick={close} aria-label={t("next_step_close")} className="flex h-10 w-10 shrink-0 items-center justify-center text-text-4 hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
    </section>
  )
}
