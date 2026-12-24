/**
 * SUB-RECIPE CORE LOGIC
 * Handles the automatic creation of ingredients from sub-recipes
 * KEY RULE: When classification = "Sub Receta / produccion (Mise en place)" → create ingredient in BASE DE DATOS
 */

import type { Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import { units } from "@/types/ingredient"
import { getIngredients, saveIngredientRows, getIngredientByRecipeId, deleteIngredientsBatch } from "../storage/ingredients"
import { isSubRecipe } from "../storage/recipes"
import { formatDateTime } from "@/lib/date-format"
import { scaleBaseYield } from "@/lib/yield-units"

// recipe.yieldUnit se guarda ya abreviado (types/recipe.ts#yieldUnits: "g", "kg",
// "porciones"...), no como la palabra completa que usa Ingredient.unit ("gramos",
// "kilogramos"...) — BUG CORREGIDO: esta función comparaba yieldUnit directo contra
// esa lista de palabras completas, así que nunca coincidía (ni con el default
// histórico "g" ni con ningún valor real del selector) y todo subreceta convertida a
// ingrediente caía siempre a "unidad", sin importar el rendimiento real. Ahora se
// traduce primero por la abreviatura conocida; "porciones" (sin equivalente de
// ingrediente) y cualquier valor no reconocido siguen cayendo a "unidad".
const YIELD_TO_INGREDIENT_UNIT: Record<string, Ingredient["unit"]> = {
  g: "gramos",
  kg: "kilogramos",
  ml: "mililitros",
  l: "litros",
  oz: "onzas",
  lb: "libras",
  un: "unidad",
}

function toIngredientUnit(yieldUnit: string): Ingredient["unit"] {
  const normalized = yieldUnit.trim().toLowerCase()
  if (YIELD_TO_INGREDIENT_UNIT[normalized]) return YIELD_TO_INGREDIENT_UNIT[normalized]
  const match = units.find((u) => u.toLowerCase() === normalized)
  return match || "unidad"
}

/** Calcula el ingrediente vinculado sin tocar la caché ni la base de datos. */
export function linkedIngredientFromRecipe(recipe: Recipe, existingIngredient?: Ingredient | null, businessId?: string | null): Ingredient {
  // Calculate unit cost from recipe
  // Rendimiento vacío = lo que pesan los ingredientes, como la Ficha (docs/326, docs/386).
  const baseYield = scaleBaseYield(recipe)
  const unitCost = recipe.totalCost / baseYield

  return {
    id: existingIngredient?.id || `subrecipe_${recipe.id}_${Date.now()}`,
    name: recipe.name,
    category: "Sub Receta / produccion (Mise en place)",
    unit: toIngredientUnit(recipe.yieldUnit || ""),
    pricing: {
      purchasePrice: unitCost,
      netContent: baseYield,
      pricePerUnit: unitCost,
      lastUpdated: new Date().toISOString(),
    },
    supplier: "Producción Local",
    metadata: {
      createdAt: existingIngredient?.metadata?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: (existingIngredient?.metadata?.version || 0) + 1,
    },
    recipeId: recipe.id,
    recipeData: {
      originalRecipeId: recipe.id,
      recipeName: recipe.name,
      recipeClassification: recipe.classification,
      recipePlate: recipe.plate,
      recipeYield: recipe.yieldAmount,
      recipeTotalCost: recipe.totalCost,
      recipeUnitCost: unitCost,
      recipeUnitProfit: recipe.customUnitProfit || 0,
      recipeContributionMargin: recipe.contributionMargin || 0,
      recipeIngredients: recipe.ingredients,
      recipeProcedures: recipe.procedure || [],
      recipeImage: recipe.image,
      lastSyncedAt: new Date().toISOString(),
    },
    businessId: businessId || "main",
    notes: `Ingrediente auto-generado desde receta "${recipe.name}". Última sincronización: ${formatDateTime(new Date())}`,
  }

}

/**
 * Create or update ingredient from sub-recipe
 * This is called automatically when saving a sub-recipe
 */
export async function syncSubRecipeToIngredient(recipe: Recipe, businessId?: string | null): Promise<Ingredient | null> {
  if (!isSubRecipe(recipe)) return null
  const existing = getIngredientByRecipeId(recipe.id, businessId)
  const ingredientData = linkedIngredientFromRecipe(recipe, existing, businessId)
  await saveIngredientRows([ingredientData], businessId)
  return ingredientData
}

/**
 * Delete ingredient when sub-recipe is deleted
 */
export async function deleteSubRecipeIngredient(recipeId: string, businessId?: string | null): Promise<boolean> {
  const ids = getIngredients(businessId).filter(i => i.recipeId === recipeId || i.recipeData?.originalRecipeId === recipeId).map(i => i.id)
  if (!ids.length) return false
  const deleted = await deleteIngredientsBatch(ids, businessId)
  if (deleted.length !== ids.length) throw new Error("subrecipe-ingredient-delete-incomplete")
  return true
}
