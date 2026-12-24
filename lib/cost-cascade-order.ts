import type { Ingredient } from "@/types/ingredient"
import type { Recipe } from "@/types/recipe"

export class CostCascadeCycleError extends Error {
  constructor(readonly recipeIds: string[]) {
    super("cost-cascade-cycle")
    this.name = "CostCascadeCycleError"
  }
}

/** Build the affected subgraph before editing anything. Each affected recipe is evaluated
 * once, after all affected linked ingredients feeding it have been evaluated. */
export function costCascadeOrder(
  recipes: Recipe[], ingredients: Map<string, Ingredient>, changedIds: string[],
  isSubRecipe: (recipe: Recipe) => boolean,
  forcedRecipes: readonly string[] = [],
): { order: Recipe[]; linkedByRecipe: Map<string, Ingredient[]>; affectedFor: (id: string) => Set<string> } {
  const byId = new Map(recipes.map(r => [r.id, r]))
  const consumers = new Map<string, Set<string>>()
  const linkedByRecipe = new Map<string, Ingredient[]>()
  for (const r of recipes) {
    for (const row of r.ingredients ?? []) {
      if (!row.ingredientId) continue
      const refs = consumers.get(row.ingredientId) ?? new Set<string>()
      refs.add(r.id)
      consumers.set(row.ingredientId, refs)
    }
  }
  for (const ing of ingredients.values()) {
    const id = ing.recipeId || ing.recipeData?.originalRecipeId
    if (!id || !byId.has(id) || !isSubRecipe(byId.get(id)!)) continue
    const list = linkedByRecipe.get(id) ?? []
    list.push(ing)
    linkedByRecipe.set(id, list)
  }
  const reachable = (starts: string[]) => {
    const affected = new Set<string>(), seen = new Set<string>()
    const queue = [...starts]
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const id = queue[cursor]
      if (seen.has(id)) continue
      seen.add(id)
      for (const r of consumers.get(id) ?? []) {
        if (affected.has(r)) continue
        affected.add(r)
        for (const linked of linkedByRecipe.get(r) ?? []) queue.push(linked.id)
      }
    }
    return affected
  }
  const affected = reachable([...changedIds, ...forcedRecipes.flatMap(id => (linkedByRecipe.get(id) ?? []).map(i => i.id))])
  for (const id of forcedRecipes) if (byId.has(id)) affected.add(id)
  const indegree = new Map<string, number>(), edges = new Map<string, Set<string>>()
  for (const id of affected) indegree.set(id, 0)
  for (const producer of affected) {
    const downstream = new Set<string>()
    for (const linked of linkedByRecipe.get(producer) ?? []) {
      for (const consumer of consumers.get(linked.id) ?? []) if (affected.has(consumer)) downstream.add(consumer)
    }
    edges.set(producer, downstream)
    for (const consumer of downstream) indegree.set(consumer, indegree.get(consumer)! + 1)
  }
  const ready = [...affected].filter(id => indegree.get(id) === 0).sort()
  const order: Recipe[] = []
  for (let cursor = 0; cursor < ready.length; cursor++) {
    const id = ready[cursor]
    order.push(byId.get(id)!)
    for (const target of [...(edges.get(id) ?? [])].sort()) {
      indegree.set(target, indegree.get(target)! - 1)
      if (indegree.get(target) === 0) ready.push(target)
    }
  }
  if (order.length !== affected.size) {
    throw new CostCascadeCycleError([...affected].filter(id => indegree.get(id)! > 0).sort())
  }
  return { order, linkedByRecipe, affectedFor: (id) => reachable([id]) }
}
