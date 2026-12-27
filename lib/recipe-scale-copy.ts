import type { Recipe } from "@/types/recipe"
import { compactRecipeQuantity } from "@/lib/recipe-quantity"
import { isDiscreteYield } from "@/lib/yield-units"

/** Copy names are relative to the entered target, not a literal multiplier input. */
export function scaledRecipeCopyName(recipe: Recipe, currentBase: number, target: number): string {
  const snapshot = recipe.originalSnapshot
  // Avoid "Salsa ×2 ×2": if this is still the generated name of a previous copy,
  // derive the new label from the same original; a manually renamed recipe keeps its name.
  const source = snapshot?.sourceName
  if (source && snapshot?.yieldUnit === recipe.yieldUnit && snapshot.yieldAmount > 0
    && recipe.name === `${source} ×${compactRecipeQuantity(currentBase / snapshot.yieldAmount)}`) {
    return `${source} ×${compactRecipeQuantity(target / snapshot.yieldAmount)}`
  }
  return `${recipe.name.trim()} ×${compactRecipeQuantity(target / currentBase)}`
}

/**
 * Make the scaled copy independent. The snapshot is useful for restoring amounts but
 * does not leave a synchronized/migrated recipe linked to the source business.
 */
export function independentScaledRecipe(
  scaled: Recipe,
  source: Recipe,
  base: number,
  copyId: string,
  name: string,
  existingSource: boolean,
  now = new Date().toISOString(),
): Recipe {
  const previous = source.originalSnapshot
  const snapshot = previous
    ? { ...previous, yieldUnit: previous.yieldUnit ?? source.yieldUnit }
    : {
      yieldAmount: base,
      yieldUnit: source.yieldUnit,
      sourceName: source.name.trim(),
      ingredients: source.ingredients.filter(line => line.ingredientId && line.quantity > 0).map(line => ({ ...line })),
    }
  return {
    ...scaled,
    id: copyId,
    name,
    originalSnapshot: snapshot,
    // Preserve ingredient and subrecipe references, but never inherit identity/sync tracking.
    metadata: {
      createdAt: now,
      updatedAt: now,
      version: 1,
      ...(existingSource ? { copiedFrom: source.id } : {}),
      ...(source.metadata?.importedFrom ? { importedFrom: source.metadata.importedFrom } : {}),
    },
    subRecipeId: undefined,
    originalBusinessId: undefined,
    migratedAt: undefined,
    createdAt: undefined,
    updatedAt: undefined,
    originalCosts: undefined,
    servings: isDiscreteYield(scaled.yieldUnit) ? scaled.yieldAmount : scaled.servings,
  }
}
