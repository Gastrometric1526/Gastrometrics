import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { countSheetSessionMatches } from "@/lib/pdf/count-sheet-scope"
import { refreshRecipesForIngredientDeletion } from "./recipes"
import { refreshIngredientsAfterReplacement } from "./ingredients"
import { replaceSelectedIngredientLines } from "@/lib/ingredient-replacement"
import { planReplacementCascade } from "@/lib/recalculate"
import { hasFeatureAccess, hasActiveMembership } from "@/lib/plan-access"
import type { Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"

export async function loadReplacementScope(userId: string, businessId: string | null) {
  if (!hasFeatureAccess("recipes") || !hasFeatureAccess("ingredients") || hasActiveMembership() || !await countSheetSessionMatches(userId)) throw new Error("replacement-forbidden")
  const db = getSupabaseBrowserClient()
  const scope = businessId && businessId !== "main" ? businessId : null
  if (scope) {
    const { data, error } = await db.from("businesses").select("id").eq("id", scope).eq("owner_id", userId).maybeSingle()
    if (error || !data) throw new Error("replacement-forbidden")
  }
  const [rawRecipes, rawIngredients] = await Promise.all([
    selectAllById(() => {
      const q = db.from("recipes").select("id,name,classification,is_sub_recipe,data").eq("owner_id", userId)
      return scope ? q.eq("business_id", scope) : q.is("business_id", null)
    }),
    selectAllById(() => {
      const q = db.from("ingredients").select("id,name,category,data").eq("owner_id", userId)
      return scope ? q.eq("business_id", scope) : q.is("business_id", null)
    }),
  ])
  if (!await countSheetSessionMatches(userId)) throw new Error("session-changed")
  const recipes = rawRecipes.map(r => ({ ...(r.data as object), id: r.id, name: r.name, classification: r.classification, isSubRecipe: r.is_sub_recipe, businessId: scope || "main" }) as Recipe)
  const ingredients = rawIngredients.map(r => ({ ...(r.data as object), id: r.id, name: r.name, category: r.category, businessId: scope || undefined }) as Ingredient)
  return { scope, recipes, ingredients, rawRecipes, rawIngredients }
}
export type ReplacementScope = Awaited<ReturnType<typeof loadReplacementScope>>
export function createReplacementPlan(snapshot: ReplacementScope, sourceId: string, targetId: string, selected: ReadonlySet<string>) {
  const source = snapshot.ingredients.find(i => i.id === sourceId)
  const target = snapshot.ingredients.find(i => i.id === targetId)
  if (!source || !target) throw new Error("replacement-stale")
  const recipes = replaceSelectedIngredientLines(structuredClone(snapshot.recipes), source, target, selected)
  const plan = planReplacementCascade(snapshot.scope || "main", recipes, structuredClone(snapshot.ingredients), [...selected])
  if (plan.recipes.some(r => r.metadata?.syncedFrom || r.ingredients?.some(line=>line.ingredientId && !snapshot.ingredients.some(i=>i.id===line.ingredientId)))) throw new Error("replacement-synced")
  if (plan.result.pendingSubRecipePrices.length) throw new Error("replacement-subrecipe-price-review")
  if (plan.recipes.length < selected.size) throw new Error("replacement-stale")
  return plan
}
export async function commitReplacement(userId: string, snapshot: ReplacementScope, plan: ReturnType<typeof createReplacementPlan>) {
  if (hasActiveMembership() || !hasFeatureAccess("recipes") || !hasFeatureAccess("ingredients") || !await countSheetSessionMatches(userId)) throw new Error("replacement-forbidden")
  const now = new Date().toISOString()
  const recipeUpdates = plan.recipes.map(({ id, name, classification, isSubRecipe, businessId, dietClaims, ...data }) =>
    ({ id, data: { ...data, metadata: { ...data.metadata, updatedAt: now, version: (data.metadata?.version || 0) + 1 } } }))
  // Preserve all non-derived ingredient attributes (supplier, stock presentation,
  // notes/allergens, alternatives, bottle calibration etc.) rather than recreate them.
  const ingredientUpdates = plan.linked.map(({ id, name, category, businessId, ...computed }) => {
    const original = snapshot.rawIngredients.find(i => i.id === id)
    if (!original) throw new Error("replacement-stale")
    return { id, data: { ...(original.data as object), pricing: computed.pricing, recipeData: computed.recipeData,
      metadata: { ...(snapshot.ingredients.find(i => i.id === id)?.metadata ?? {}), updatedAt: now, version: computed.metadata.version } } }
  })
  const db = getSupabaseBrowserClient() as unknown as { rpc: (fn: string,args: Record<string,unknown>)=> PromiseLike<{data:unknown;error:unknown}> }
  const { data, error } = await db.rpc("replace_ingredient_references", {
    p_business: snapshot.scope, p_expected_recipes: snapshot.rawRecipes, p_expected_ingredients: snapshot.rawIngredients,
    p_recipe_updates: recipeUpdates, p_ingredient_updates: ingredientUpdates,
  })
  if (error || data !== true) throw error || new Error("replacement-failed")
  if (await countSheetSessionMatches(userId).catch(()=>false)) {
    await Promise.allSettled([refreshRecipesForIngredientDeletion(snapshot.scope), refreshIngredientsAfterReplacement(snapshot.scope)])
    if (!await countSheetSessionMatches(userId).catch(()=>false)) return
    window.dispatchEvent(new CustomEvent("priceRecalculated", { detail: plan.result }))
    window.dispatchEvent(new CustomEvent("recipesUpdated", { detail: { businessId: snapshot.scope || "main", action: "batch-update" } }))
  }
}
