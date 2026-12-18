import { describe, expect, it } from "vitest"
import { buildMep } from "./mep"
import {
  EMPTY_MEP_DOC, applyAreas, copyDay, dayEntries, daysWithWork, extrasFrom, menuPlanOf, moveToArea, normalizeMepDoc,
  putExtra, removeExtra, saveDay, scheduledAmount,
} from "./mep-plan"
import type { Recipe, RecipeIngredient } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import type { Menu } from "@/lib/types/menus"
import type { StationsDoc } from "@/lib/stations"

const line = (ingredientId: string, quantity: number, unit = "gramos"): RecipeIngredient =>
  ({ id: `l-${ingredientId}`, ingredientId, name: ingredientId, category: "", quantity, unit, measure: unit, cost: 0, unitCost: 0, costPerMeasure: 0 }) as RecipeIngredient
const recipe = (id: string, yieldAmount: number, ingredients: RecipeIngredient[], extra: Partial<Recipe> = {}): Recipe =>
  ({ id, name: id, classification: "", plate: "", servings: yieldAmount, yieldAmount, yieldUnit: "porciones", ingredients, procedure: [], totalCost: 0, costPerServing: 0, ...extra }) as Recipe
const ing = (id: string, recipeId?: string): Ingredient => ({ id, name: id, recipeId }) as unknown as Ingredient

const HOT = "Línea caliente (Cuisine chaude)"
const COLD = "Línea fría (Garde-manger / Cuisine froide)"
// Pasta (rinde 4) usa 200 g de salsa (rinde 1000 g). El mojo (rinde 500 g) lleva 100 g de salsa y no está en el menú.
const salsa = recipe("salsa", 1000, [line("crema", 500)], { yieldUnit: "g", classification: "Salsas y fondos (Saucier)" })
const pasta = recipe("pasta", 4, [line("fideo", 400), line("ing-salsa", 200)], { classification: HOT })
const mojo = recipe("mojo", 500, [line("ajo", 50), line("ing-salsa", 100)], { yieldUnit: "g", classification: COLD })
const recipes = [salsa, pasta, mojo]
const ingredients = [ing("ing-salsa", "salsa"), ing("crema"), ing("fideo"), ing("ajo")]
const menu = {
  id: "m", businessId: "main", name: "Almuerzo", plannedServings: 40, steps: [{ id: "s", name: "Plato fuerte", order: 1 }],
  items: [{ id: "i", recipeId: "pasta", stepId: "s", section: "fuerte", enabled: true }], createdAt: "", updatedAt: "",
} as Menu
const TODAY = "2026-12-18"
const none: StationsDoc = { stations: [] }

describe("MEP por día (docs/431)", () => {
  const mep = buildMep(menu, recipes, ingredients)
  const all = [...mep.preps, ...mep.dishes]

  it("solo lo elegido, con la cantidad de ese día y sus ingredientes escalados", () => {
    // Total de salsa: 40 ÷ 4 × 200 = 2000 g. Ese día se hacen 500 g: media receta, 250 g de crema.
    const doc = saveDay(EMPTY_MEP_DOC, "m", TODAY, { "prep:salsa": 500 })
    const out = dayEntries(all, menuPlanOf(doc, "m"), TODAY, recipes)
    expect(out.map((e) => [e.key, e.amount, e.lines[0].quantity])).toEqual([["prep:salsa", 500, 250]])
    expect(out[0].usedBy).toEqual(["pasta"])
  })

  it("un plato elegido sale sin el aviso de subrecetas debajo", () => {
    const doc = saveDay(EMPTY_MEP_DOC, "m", TODAY, { "dish:pasta": 20 })
    const [e] = dayEntries(all, menuPlanOf(doc, "m"), TODAY, recipes)
    expect([e.amount, e.stepName, e.subs]).toEqual([20, "Plato fuerte", undefined])
  })

  it("suma lo repartido en los demás días", () => {
    let doc = saveDay(EMPTY_MEP_DOC, "m", TODAY, { "prep:salsa": 500 })
    doc = saveDay(doc, "m", "2026-12-19", { "prep:salsa": 700 })
    expect(scheduledAmount(menuPlanOf(doc, "m"), "prep:salsa")).toBe(1200)
    expect(scheduledAmount(menuPlanOf(doc, "m"), "prep:salsa", TODAY)).toBe(700)
    expect(daysWithWork(menuPlanOf(doc, "m"))).toEqual([TODAY, "2026-12-19"])
  })

  it("cantidades en cero o inválidas no cuentan, y un día vacío desaparece", () => {
    const doc = saveDay(saveDay(EMPTY_MEP_DOC, "m", TODAY, { "prep:salsa": 500 }), "m", TODAY, { "prep:salsa": 0, "dish:pasta": NaN })
    expect(daysWithWork(menuPlanOf(doc, "m"))).toEqual([])
  })

  it("copia un día a otro sin tocar el original", () => {
    const doc = copyDay(saveDay(EMPTY_MEP_DOC, "m", TODAY, { "prep:salsa": 500 }), "m", TODAY, "2026-12-19")
    expect(menuPlanOf(doc, "m").days["2026-12-19"]).toEqual({ "prep:salsa": 500 })
    expect(menuPlanOf(doc, "m").days[TODAY]).toEqual({ "prep:salsa": 500 })
  })

  it("lo elegido que ya no está en el menú no sale", () => {
    const doc = saveDay(EMPTY_MEP_DOC, "m", TODAY, { "prep:borrada": 5 })
    expect(dayEntries(all, menuPlanOf(doc, "m"), TODAY, recipes)).toEqual([])
  })
})

describe("cambiar de estación (docs/431)", () => {
  const mep = buildMep(menu, recipes, ingredients)
  const doc = moveToArea(EMPTY_MEP_DOC, "salsa", COLD)

  it("la preparación sale en la estación elegida, en todos los menús, y puede volver", () => {
    expect(applyAreas(mep.preps, doc, none)[0].classification).toBe(COLD)
    expect(applyAreas(mep.dishes, doc, none)[0].classification).toBe(HOT)
    expect(applyAreas(mep.preps, moveToArea(doc, "salsa", null), none)[0].classification).toBe("Salsas y fondos (Saucier)")
  })

  it("una sección que está en una estación cae en esa estación; una estación borrada no cuenta", () => {
    const stations: StationsDoc = { stations: [{ id: "a", name: "Fríos", classifications: [COLD], productIds: [] }] }
    expect(applyAreas(mep.preps, doc, stations)[0].classification).toBe("station:a")
    expect(applyAreas(mep.preps, moveToArea(EMPTY_MEP_DOC, "salsa", "station:x"), stations)[0].classification).toBe("Salsas y fondos (Saucier)")
  })
})

describe("preparaciones agregadas (docs/431)", () => {
  it("se suman a la MEP con su cantidad, su estación y las subrecetas que necesitan", () => {
    const doc = putExtra(EMPTY_MEP_DOC, "m", { recipeId: "mojo", amount: 1000, area: HOT })
    const mep = buildMep(menu, recipes, ingredients, menuPlanOf(doc, "m").extras)
    // Salsa: 2000 g de la pasta + 1000 ÷ 500 × 100 = 200 g del mojo.
    expect(mep.preps.map((p) => [p.name, p.amount, p.usedBy])).toEqual([["salsa", 2200, ["pasta", "mojo"]]])
    const extras = extrasFrom(doc, "m", recipes)
    expect(extras.map((e) => [e.key, e.amount, e.yieldUnit, e.lines[0].quantity, e.extra])).toEqual([["extra:mojo", 1000, "g", 100, true]])
    expect(applyAreas(extras, doc, none)[0].classification).toBe(HOT)
  })

  it("agregarla otra vez cambia la cantidad; quitarla la saca también de los días", () => {
    let doc = putExtra(EMPTY_MEP_DOC, "m", { recipeId: "mojo", amount: 1000, area: HOT })
    doc = putExtra(doc, "m", { recipeId: "mojo", amount: 300, area: COLD })
    expect(menuPlanOf(doc, "m").extras).toEqual([{ recipeId: "mojo", amount: 300, area: COLD }])
    doc = removeExtra(saveDay(doc, "m", TODAY, { "extra:mojo": 300 }), "m", "mojo")
    expect(menuPlanOf(doc, "m")).toEqual({ days: {}, extras: [] })
  })

  it("una receta borrada no rompe la MEP", () => {
    const doc = putExtra(EMPTY_MEP_DOC, "m", { recipeId: "nada", amount: 1, area: "" })
    expect(extrasFrom(doc, "m", recipes)).toEqual([])
    expect(buildMep(menu, recipes, ingredients, menuPlanOf(doc, "m").extras).missingRecipeIds).toEqual([])
  })
})

describe("normalizeMepDoc", () => {
  it("limpia lo dañado y los días de hace más de 60 días", () => {
    const doc = normalizeMepDoc(
      { areas: { salsa: COLD, x: 3 }, menus: { m: { days: { "2026-01-01": { a: 1 }, [TODAY]: { "prep:salsa": 5, b: "x" }, mal: { a: 1 } }, extras: [{ recipeId: "mojo", amount: 2 }, { amount: 1 }] } } },
      TODAY,
    )
    expect(doc).toEqual({ areas: { salsa: COLD }, menus: { m: { days: { [TODAY]: { "prep:salsa": 5 } }, extras: [{ recipeId: "mojo", amount: 2, area: "" }] } } })
    expect(normalizeMepDoc(null, TODAY)).toEqual(EMPTY_MEP_DOC)
  })
})
