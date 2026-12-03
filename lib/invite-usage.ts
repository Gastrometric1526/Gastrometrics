"use client"

/**
 * Uso real de cada módulo para las ventanas de invitación (docs/367): lo que la persona tiene
 * creado, no las visitas. Consultas pequeñas a Supabase (RLS ya limita a lo que ve: su cuenta y
 * los negocios donde es invitada), guardadas 24 h en este navegador. Si una consulta falla,
 * devuelve null y ese día no se invita (nunca «nunca usado» por error).
 */

import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { localDayOf } from "@/lib/date-format"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import type { UsageSnapshot } from "@/lib/invites"

const CACHE_MS = 24 * 60 * 60 * 1000
const cacheKey = (userId: string) => `gm_invite_usage:${userId}`

export interface UsageRows {
  ingredients: { merma: { enabled?: boolean; useGlobal?: boolean } | null; allergens: unknown }[]
  recipes: { is_sub_recipe: boolean; classification: string | null; total: unknown }[]
  counts: { inventory: number; menus: number; purchaseOrders: number; salesDays: number; posSales: number; teamMembers: number; businesses: number; receiptReads: number }
  pdfKinds: (string | null)[]
  visits: { module: string; created_at: string }[]
}

/** Arma el resumen de uso con las filas leídas (pura, probada en invite-store.test.ts). */
export function summarizeUsage(rows: UsageRows): UsageSnapshot {
  const ing = rows.ingredients
  const withMerma = ing.filter((r) => r.merma?.enabled)
  const days: Record<string, Set<string>> = { __all: new Set() }
  for (const v of rows.visits) {
    const day = localDayOf(v.created_at)
    ;(days[v.module] ??= new Set()).add(day)
    days.__all.add(day)
  }
  const isSub = (r: UsageRows["recipes"][number]) => r.is_sub_recipe || r.classification === SUBRECIPE_CLASSIFICATION
  return {
    ingredients: ing.length,
    ingredientsWithMerma: withMerma.length,
    ingredientsWithCustomMerma: withMerma.filter((r) => r.merma?.useGlobal === false).length,
    ingredientsWithAllergens: ing.filter((r) => Array.isArray(r.allergens) && r.allergens.length > 0).length,
    recipes: rows.recipes.filter((r) => !isSub(r)).length,
    pricedRecipes: rows.recipes.filter((r) => !isSub(r) && Number(r.total) > 0).length,
    subRecipes: rows.recipes.filter(isSub).length,
    ...rows.counts,
    pdf: { recipe: rows.pdfKinds.filter((k) => k === "recipe").length, mep: rows.pdfKinds.filter((k) => k === "mep").length },
    visitDays: Object.fromEntries(Object.entries(days).map(([k, v]) => [k, v.size])),
  }
}

async function fetchUsage(userId: string): Promise<UsageSnapshot | null> {
  const sb = getSupabaseBrowserClient()
  const head = { count: "exact" as const, head: true }
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString()
  const [ing, rec, inv, menus, po, sales, pos, team, biz, receipts, pdf, visits] = await Promise.all([
    sb.from("ingredients").select("merma:data->merma, allergens:data->allergens").limit(3000),
    sb.from("recipes").select("is_sub_recipe, classification, total:data->totalCost").limit(3000),
    sb.from("inventory_items").select("id", head),
    sb.from("menus").select("id", head),
    sb.from("purchase_orders").select("id", head),
    sb.from("sales_imports").select("id", head),
    // Cobro del POS: el día de ventas lleva tickets con id «pos-…» (lib/pos.ts).
    sb.from("sales_imports").select("id", head).ilike("data->>tickets", '%"pos-%'),
    sb.from("team_members").select("id", head).eq("owner_id", userId),
    sb.from("businesses").select("id", head).eq("owner_id", userId),
    sb.from("activity_log").select("id", head).eq("user_id", userId).eq("module", "ocr").eq("action", "read").eq("metadata->>kind", "receipt"),
    sb.from("activity_log").select("entity_label").eq("user_id", userId).eq("module", "pdf").eq("action", "exported").in("entity_label", ["recipe", "mep"]).limit(500),
    sb.from("activity_log").select("module, created_at").eq("user_id", userId).eq("action", "entered").gte("created_at", since).limit(2000),
  ])
  const all = [ing, rec, inv, menus, po, sales, pos, team, biz, receipts, pdf, visits]
  if (all.some((r) => r.error)) return null
  return summarizeUsage({
    ingredients: (ing.data ?? []) as unknown as UsageRows["ingredients"],
    recipes: (rec.data ?? []) as unknown as UsageRows["recipes"],
    counts: {
      inventory: inv.count ?? 0,
      menus: menus.count ?? 0,
      purchaseOrders: po.count ?? 0,
      salesDays: sales.count ?? 0,
      posSales: pos.count ?? 0,
      teamMembers: team.count ?? 0,
      businesses: biz.count ?? 0,
      receiptReads: receipts.count ?? 0,
    },
    pdfKinds: ((pdf.data ?? []) as { entity_label: string | null }[]).map((r) => r.entity_label),
    visits: (visits.data ?? []) as UsageRows["visits"],
  })
}

/** Uso de hoy (de la caché si tiene menos de 24 h), o null si no se pudo leer. */
export async function loadUsageSnapshot(userId: string, now = Date.now()): Promise<UsageSnapshot | null> {
  try {
    const cached = JSON.parse(window.localStorage.getItem(cacheKey(userId)) || "null") as { at: number; usage: UsageSnapshot } | null
    if (cached && now - cached.at < CACHE_MS && cached.usage) return cached.usage
  } catch {
    // caché dañada: se vuelve a leer
  }
  const usage = await fetchUsage(userId).catch(() => null)
  if (usage) {
    try {
      window.localStorage.setItem(cacheKey(userId), JSON.stringify({ at: now, usage }))
    } catch {
      // sin almacenamiento: se lee de nuevo la próxima vez
    }
  }
  return usage
}

/** Olvida la caché (tras «Abrir», para que la próxima decisión vea lo nuevo). */
export function forgetUsageSnapshot(userId: string): void {
  try {
    window.localStorage.removeItem(cacheKey(userId))
  } catch {
    // nada
  }
}
