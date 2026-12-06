"use client"

/**
 * Ingrediente y receta de ejemplo, editable/borrable, para que quien recién se
 * registra vea el cálculo de costo/margen funcionando sin tener que escribir nada
 * primero (ver referencia-estrategia-crecimiento-y-psicologia-del-usuario.md, sección
 * 1 — "considerar una receta de ejemplo pre-cargada"). Decisión de producto confirmada
 * por el dueño del proyecto antes de implementarse.
 *
 * Deliberadamente NO llama a logActivity: si el guardado de esta receta contara como
 * "recetas creadas" en activity_log, inflaría la tasa de activación real que mide
 * app/api/admin/activation/route.ts con cuentas que nunca tocaron nada — el punto de
 * ese panel es medir qué hace la gente, no lo que el sistema le regala.
 *
 * Se dispara solo a pedido (botón "Ver un ejemplo primero" en el estado vacío del
 * dashboard, app/dashboard/page.tsx; o el botón "Cargar plato de ejemplo" al terminar
 * de crear un negocio nuevo, components/add-business-dialog.tsx) — nunca en segundo
 * plano al cargar la página, para no escribir datos sin que el usuario lo haya pedido.
 */

import { addIngredient } from "@/lib/storage/ingredients"
import { DEFAULT_PRICING_METHOD, DEFAULT_TARGET_FOOD_COST_PERCENT } from "@/types/business"
import { saveRecipe, getRecipeById } from "@/lib/storage/recipes"
import { defaultPricingConfig } from "@/types/recipe"
import { withMissingPrice } from "@/lib/recipe-pricing"
import { getCurrentCurrencyCode } from "@/lib/currency"
import type { Ingredient } from "@/types/ingredient"
import type { Recipe, RecipeIngredient } from "@/types/recipe"
import type { LanguageCode } from "@/lib/i18n/translations"
import { SEED_CONTENT } from "@/lib/example-seed-content"

const EXAMPLE_RECIPE_ID_KEY_PREFIX = "example_recipe_id_"

/**
 * Devuelve el id de la receta de ejemplo de esta cuenta, creándola si hace falta.
 * Idempotente: si ya existe (guardada la última vez en localStorage, y todavía viva en
 * la caché), la reutiliza en vez de duplicarla; si el usuario la borró, crea una nueva.
 *
 * `businessId` es opcional (por defecto `null`, el workspace "main" que ya usaba el
 * dashboard principal) — pasar el id real de un negocio recién creado siembra el
 * ejemplo DENTRO de ese negocio en vez de en "main", con su propia bandera de
 * idempotencia en localStorage (un negocio nuevo no debe heredar el "ya lo vi" de otro).
 */
export async function getOrSeedExampleRecipe(
  userId: string,
  language: LanguageCode,
  businessId: string | null = null,
): Promise<string> {
  const key = `${EXAMPLE_RECIPE_ID_KEY_PREFIX}${userId}_${businessId ?? "main"}`
  const storedId = typeof window !== "undefined" ? localStorage.getItem(key) : null
  if (storedId && getRecipeById(storedId, businessId)) {
    return storedId
  }

  const content = SEED_CONTENT[language] || SEED_CONTENT.es
  const now = new Date().toISOString()

  const chicken: Ingredient = {
    id: crypto.randomUUID(),
    name: content.chickenName,
    category: "AVES",
    unit: "kilogramos",
    pricing: { purchasePrice: 120, netContent: 1, pricePerUnit: 120, lastUpdated: now },
    supplier: content.supplier,
    metadata: { createdAt: now, updatedAt: now, version: 1 },
  }
  const oil: Ingredient = {
    id: crypto.randomUUID(),
    name: content.oilName,
    category: "ACEITES",
    unit: "litros",
    pricing: { purchasePrice: 80, netContent: 1, pricePerUnit: 80, lastUpdated: now },
    supplier: content.supplier,
    metadata: { createdAt: now, updatedAt: now, version: 1 },
  }

  const savedChicken = await addIngredient(chicken, businessId)
  const savedOil = await addIngredient(oil, businessId)

  const recipeIngredients: RecipeIngredient[] = [
    {
      id: crypto.randomUUID(),
      ingredientId: savedChicken.id,
      name: savedChicken.name,
      category: savedChicken.category,
      quantity: 0.2,
      unit: savedChicken.unit,
      measure: "kg",
      cost: 24,
      unitCost: 120,
      costPerMeasure: 120,
      extension: 24,
      originalIndex: 0,
    },
    {
      id: crypto.randomUUID(),
      ingredientId: savedOil.id,
      name: savedOil.name,
      category: savedOil.category,
      quantity: 0.02,
      unit: savedOil.unit,
      measure: "L",
      cost: 1.6,
      unitCost: 80,
      costPerMeasure: 80,
      extension: 1.6,
      originalIndex: 1,
    },
  ]

  const ingredientsCost = 25.6

  const recipe: Recipe = {
    id: crypto.randomUUID(),
    name: content.recipeName,
    classification: "Carnes y asados (Rôtisseur)",
    plate: "INDIVIDUAL",
    servings: 1,
    yieldAmount: 1,
    yieldUnit: "un",
    ingredients: recipeIngredients,
    procedure: content.steps,
    totalCost: ingredientsCost,
    costPerServing: ingredientsCost,
    ingredientsCost,
    pricingConfig: defaultPricingConfig,
    publicServices: defaultPricingConfig.publicServices,
    marketing: defaultPricingConfig.marketing,
    operationalCosts: defaultPricingConfig.operationalCosts,
    laborCosts: defaultPricingConfig.laborCosts,
    isv: defaultPricingConfig.isv,
    contributionMargin: defaultPricingConfig.netProfit,
    pricingMethod: DEFAULT_PRICING_METHOD,
    targetFoodCostPercent: DEFAULT_TARGET_FOOD_COST_PERCENT,
    businessId: businessId ?? "main",
    metadata: { createdAt: now, updatedAt: now, version: 1 },
  }

  // Con su precio sugerido (docs/223): antes se guardaba sin precio y el PDF y el menú decían 0.
  const savedRecipe = await saveRecipe(withMissingPrice(recipe, getCurrentCurrencyCode()), businessId)
  if (typeof window !== "undefined") localStorage.setItem(key, savedRecipe.id)
  return savedRecipe.id
}
