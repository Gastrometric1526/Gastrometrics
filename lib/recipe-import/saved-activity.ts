import type { Recipe, RecipeImportOrigin } from "@/types/recipe"
import { logActivity } from "@/lib/services/activity-log"
import { finishOnboardingFromRecipe, matchesWelcomeScope, readOnboardingActive } from "@/lib/onboarding"
import { savedRecipeCreation, savedImportMetadata, type SavedRecipeRef } from "./provenance"

/** Called only when the technical sheet has confirmed the actual write. A subsequent UI error
 * must not report the same creation twice or leave a completed welcome stuck in progress. */
export function recordSavedRecipe(params: { recipe: Recipe; user: Parameters<typeof logActivity>[0]["user"] | null | undefined; businessId: string; isUpdate: boolean; newRecipe: boolean; source: "manual" | "escalada"; loggedCreation: Set<string> }) {
  const { recipe, user, businessId, isUpdate, newRecipe, source, loggedCreation } = params
  if (!user) return
  if (isUpdate || !loggedCreation.has(recipe.id)) {
    logActivity({ user, businessId: businessId !== "main" ? businessId : null, module: "recetas", ...savedRecipeCreation(recipe,isUpdate,source), entityLabel: recipe.name })
    if (!isUpdate) loggedCreation.add(recipe.id)
  }
  if (newRecipe && !isUpdate) completeWelcomeAfterSavedRecipes(user.id,businessId,1)
}

/** A saved recipe in another space does not complete the active walkthrough. The next
 * eligibility read still sees that actual recipe across the owner's businesses. */
export function completeWelcomeAfterSavedRecipes(userId: string, businessId: string, savedCount: number) {
  if (savedCount > 0 && readOnboardingActive(userId) && matchesWelcomeScope(businessId)) finishOnboardingFromRecipe(userId)
}

/** Bulk imports bypass the technical sheet. Log only persisted recipes, once per batch; a
 * repeated result may not replay an imported event or reassign ingredient counts. */
export function recordSavedRecipeBatch(params: { user: Parameters<typeof logActivity>[0]["user"] | null | undefined; businessId: string; saved: SavedRecipeRef[]; origin: RecipeImportOrigin; newIngredients: number; loggedCreation: Set<string> }) {
  const { user,businessId,saved,origin,newIngredients,loggedCreation } = params
  if (!user || !saved.length) return
  const fresh = new Map<string,SavedRecipeRef>()
  for (const recipe of saved) if (!loggedCreation.has(recipe.id)) fresh.set(recipe.id,recipe)
  const recipes = [...fresh.values()]
  if (recipes.length) {
    logActivity({ user, businessId: businessId !== "main" ? businessId : null, module: "recetas", action:"imported", entityLabel: recipes.map(r => r.name).join(", "), metadata: savedImportMetadata(origin,recipes,recipes.length === saved.length ? newIngredients : undefined) })
    for (const recipe of recipes) loggedCreation.add(recipe.id)
  }
  completeWelcomeAfterSavedRecipes(user.id,businessId,recipes.length)
}
