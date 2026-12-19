/**
 * Lee de Supabase lo que necesita la vista de negocios de una cuenta en /admin (docs/232) y lo
 * arma con buildBusinessBreakdown (lib/admin/business-breakdown.ts). Solo lee columnas y campos
 * puntuales del JSON (nunca las fotos ni las recetas completas).
 */

import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { buildBusinessBreakdown, type BreakdownBusiness, type BusinessBreakdown, type BusinessSettingsSummary } from "@/lib/admin/business-breakdown"
import { exampleNamesFor } from "@/lib/example-seed"

async function allRows<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>, cap = 20000): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < cap; from += 1000) {
    const { data, error } = await build(from, from + 999)
    if (error) throw error
    if (!Array.isArray(data)) break
    out.push(...(data as T[]))
    if (data.length < 1000) break
  }
  return out
}

const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v))
const s = (v: unknown) => (typeof v === "string" ? v : null)

// Texto plano (no literal) para que supabase-js no intente tipar las rutas del JSON (TS2589).
const RECIPE_SELECT: string =
  "business_id, is_sub_recipe, classification, total:data->totalCost, price:data->unitPrice, yield:data->yieldAmount, method:data->>pricingMethod, isv:data->isv, taxMode:data->>taxMode, commission:data->salesCommissionPercent, migrated:data->metadata->>migratedFrom"
const INVENTORY_SELECT: string = "business_id, status:data->>status"
// Solo los totales de cada venta, nunca sus líneas (docs/315).
const SALES_SELECT: string = "business_id, created_at, revenue:data->totalRevenue, cost:data->totalTheoreticalCost, at:data->>importedAt, periodEnd:data->>periodEnd"
const BUSINESS_SELECT: string =
  "id, type:data->>type, method:data->>pricingMethod, target:data->targetFoodCostPercent, plates:data->estimatedMonthlyPlates, expenses:data->expenses, hasFinancial:data->hasFinancialData, valuation:data->>inventoryValuationMethod"

export type AccountBusinessBreakdown = BusinessBreakdown & { /** Moneda de la cuenta, para el costo promedio. */ currency: string | null }

export async function getBusinessBreakdown(userId: string, businesses: BreakdownBusiness[]): Promise<AccountBusinessBreakdown> {
  const admin = getSupabaseAdminClient()
  const ids = businesses.map((b) => b.id)
  const ownedOr = ids.length ? `owner_id.eq.${userId},business_id.in.(${ids.join(",")})` : `owner_id.eq.${userId}`
  const activityOr = ids.length ? `user_id.eq.${userId},business_id.in.(${ids.join(",")})` : `user_id.eq.${userId}`
  const owned = <T>(table: string, select: string) =>
    allRows<T>((from, to) => admin.from(table).select(select).or(ownedOr).range(from, to))
  // Lo que creó la persona: sin el ingrediente ni la receta de ejemplo (docs/379).
  const ownedReal = <T>(table: "recipes" | "ingredients", select: string) => {
    const name: string = table
    return allRows<T>((from, to) => admin.from(name).select(select).or(ownedOr).not("name", "in", exampleNamesFor(table)).range(from, to))
  }

  type Row = Record<string, unknown>
  const [profile, recipes, ingredients, inventory, menus, snapshots, orders, invoices, sales, activity] = await Promise.all([
    admin.from("profiles").select("currency").eq("id", userId).maybeSingle(),
    ownedReal<Row>("recipes", RECIPE_SELECT),
    ownedReal<Row>("ingredients", "business_id, category, migrated:data->metadata->>migratedFrom"),
    owned<Row>("inventory_items", INVENTORY_SELECT),
    owned<Row>("menus", "business_id"),
    owned<Row>("inventory_snapshots", "business_id"),
    owned<Row>("purchase_orders", "business_id"),
    owned<Row>("invoices", "business_id"),
    owned<Row>("sales_imports", SALES_SELECT),
    allRows<Row>((from, to) =>
      admin
        .from("activity_log")
        .select("business_id, module, action, entity_label, created_at")
        .or(activityOr)
        .neq("action", "entered")
        .range(from, to),
    ),
  ])
  // Equipo y configuración de cada negocio (docs/315). Si falla, el resto se muestra igual.
  const [membersRes, settingsRes] = ids.length
    ? await Promise.all([
        admin.from("business_members").select("business_id").in("business_id", ids),
        admin.from("businesses").select(BUSINESS_SELECT).in("id", ids),
      ])
    : [{ data: [] }, { data: [] }]
  const settingsById = new Map<string, BusinessSettingsSummary>()
  for (const r of ((settingsRes.data ?? []) as unknown as Row[])) {
    const e = (r.expenses ?? null) as Record<string, unknown> | null
    const expenseTotal = e ? ["rent", "utilities", "operationalCosts", "marketing", "laborCosts", "otherExpenses"].reduce((sum, k) => sum + (Number(e[k]) || 0), 0) : 0
    settingsById.set(String(r.id), {
      type: s(r.type),
      pricingMethod: s(r.method),
      targetFoodCostPercent: n(r.target),
      estimatedMonthlyPlates: n(r.plates),
      monthlyFixedExpenses: expenseTotal > 0 ? expenseTotal : null,
      valuationMethod: s(r.valuation),
    })
  }
  const bid = (r: Row) => s(r.business_id)
  const only = (rows: Row[]) => rows.map((r) => ({ businessId: bid(r) }))
  const breakdown = buildBusinessBreakdown({
    businesses: businesses.map((b) => ({ ...b, settings: settingsById.get(b.id) })),
    recipes: recipes.map((r) => ({
      businessId: bid(r),
      isSubRecipe: r.is_sub_recipe === true,
      totalCost: n(r.total),
      unitPrice: n(r.price),
      yieldAmount: n(r.yield),
      classification: s(r.classification),
      pricingMethod: s(r.method),
      isv: n(r.isv),
      taxMode: r.taxMode === "included" || r.taxMode === "added" ? r.taxMode : null,
      salesCommissionPercent: n(r.commission),
      migratedFrom: s(r.migrated),
    })),
    ingredients: ingredients.map((r) => ({ businessId: bid(r), category: s(r.category), migratedFrom: s(r.migrated) })),
    inventory: inventory.map((r) => ({ businessId: bid(r), status: s(r.status) })),
    counted: { menus: only(menus), inventoryCounts: only(snapshots), purchaseOrders: only(orders), invoices: only(invoices), salesImports: only(sales) },
    sales: sales.map((r) => ({ businessId: bid(r), revenue: n(r.revenue), theoreticalCost: n(r.cost), at: s(r.periodEnd) || s(r.at) || s(r.created_at) })),
    members: ((membersRes.data ?? []) as Row[]).map((r) => ({ businessId: bid(r) })),
    activity: activity.map((r) => ({ businessId: bid(r), module: String(r.module), action: String(r.action), entityLabel: s(r.entity_label), at: String(r.created_at) })),
  })
  return { ...breakdown, currency: profile.data?.currency || null }
}
