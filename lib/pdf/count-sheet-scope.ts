import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { teamRead } from "@/lib/storage/team-data"
import { normalizeStations, type Station } from "@/lib/stations"
import { fetchMenusForReport } from "@/lib/menus"
import { fetchRecipesForReport } from "@/lib/storage/recipes"
import { fetchProductsForReport } from "@/lib/storage/products"
import { withProducts } from "@/lib/products"
import { inventoryMenuOptions, type InventoryMenuOption } from "@/lib/inventory-menu-scope"
import { hasFeatureAccess } from "@/lib/plan-access"
import type { Ingredient } from "@/types/ingredient"

export async function countSheetSessionMatches(userId: string): Promise<boolean> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || data.user?.id !== userId) return false
  const { data: local, error: localError } = await supabase.auth.getSession()
  return !localError && local.session?.user.id === userId
}

/** Fresh RLS-scoped read, never the main/shared storage cache from another account. */
export async function loadCountSheetScope(userId: string, businessId: string | null): Promise<{ ingredients: Ingredient[]; stations: Station[]; businessName?: string; businessLogo?: string; menuOptions: InventoryMenuOption[] }> {
  if (!(await countSheetSessionMatches(userId))) throw new Error("Count sheet session changed")
  const supabase = getSupabaseBrowserClient()
  const scope = businessId && businessId !== "main" ? businessId : null
  let records: { id: string; name?: unknown; category?: unknown; data: unknown }[]
  let businessName: string | undefined, businessLogo: string | undefined
  if (scope) {
    const rpcClient = supabase as unknown as { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> }
    const { data: seesCosts, error } = await rpcClient.rpc("member_sees_costs", { target_business_id: scope })
    if (error || typeof seesCosts !== "boolean") throw error || new Error("Count sheet business unavailable")
    if (seesCosts === false) {
      const [products, businesses] = await Promise.all([teamRead("ingredients", scope), teamRead("businesses", scope)])
      const business = businesses.find(b => b.id === scope)
      if (!business) throw new Error("Count sheet business unavailable")
      records = products.filter(p => p.business_id === scope)
      businessName = typeof business.name === "string" ? business.name : undefined
      businessLogo = typeof business.data.logo === "string" ? business.data.logo : undefined
    } else {
      const [products, business] = await Promise.all([
        selectAllById(() => supabase.from("ingredients").select("id,name,category,data").eq("business_id", scope)),
        supabase.from("businesses").select("name,data").eq("id", scope).single(),
      ])
      if (business.error || !business.data) throw business.error || new Error("Count sheet business unavailable")
      records = products
      businessName = business.data.name
      const details = business.data.data as { logo?: string } | null
      businessLogo = details?.logo
    }
  } else {
    records = await selectAllById(() => supabase.from("ingredients").select("id,name,category,data").is("business_id", null).eq("owner_id", userId))
  }
  const stationQuery = supabase.from("pos_data").select("data").eq("id", scope ? `${scope}::stations` : `main:${userId}::stations`)
  const stationResult = await (scope ? stationQuery.eq("business_id", scope) : stationQuery.is("business_id", null).eq("owner_id", userId)).maybeSingle()
  if (stationResult.error || !(await countSheetSessionMatches(userId))) throw stationResult.error || new Error("Count sheet session changed")
  const ingredients = records.map(row => ({ ...(row.data as Partial<Ingredient>), id: row.id, name: String(row.name ?? ""), category: row.category as Ingredient["category"], businessId: scope ?? undefined } as Ingredient))
  const menuOptions = hasFeatureAccess("menus") && hasFeatureAccess("recipes")
    ? await Promise.all([fetchMenusForReport(scope || "main"), fetchRecipesForReport(scope), fetchProductsForReport(scope)])
      .then(([menus, recipes, products]) => inventoryMenuOptions(menus, ingredients, withProducts(recipes, products, ingredients))).catch(() => [])
    : []
  if (!(await countSheetSessionMatches(userId))) throw new Error("Count sheet session changed")
  return { menuOptions, ingredients, stations: normalizeStations(stationResult.data?.data).stations, businessLogo, businessName }
}
