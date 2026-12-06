/**
 * Datos de ejemplo (pedido del dueño, docs/379): el ingrediente y la receta que siembra la app
 * («Ver un ejemplo primero», «Cargar plato de ejemplo») no son de la persona, así que /admin,
 * las cocinas fundadoras y los referidos no los cuentan como creados por ella. Se reconocen por
 * su nombre exacto en los 6 idiomas, también los ya sembrados en producción. Si la persona les
 * cambia el nombre, pasan a contar como suyos.
 */

import { SEED_CONTENT } from "./example-seed-content"

const langs = Object.values(SEED_CONTENT)

export const EXAMPLE_RECIPE_NAMES: string[] = langs.map((c) => c.recipeName)
export const EXAMPLE_INGREDIENT_NAMES: string[] = langs.flatMap((c) => [c.chickenName, c.oilName])

const recipeSet = new Set(EXAMPLE_RECIPE_NAMES)
const ingredientSet = new Set(EXAMPLE_INGREDIENT_NAMES)

export function isExampleRecipeName(name: string | null | undefined): boolean {
  return recipeSet.has((name ?? "").trim())
}

export function isExampleIngredientName(name: string | null | undefined): boolean {
  return ingredientSet.has((name ?? "").trim())
}

/** Lista para `.not("name", "in", …)` de PostgREST: cada nombre entre comillas (llevan «:», «(» y comas). */
export function notExampleNames(names: string[]): string {
  const quote = (n: string) => '"' + n.split("\\").join("\\\\").split('"').join('\\"') + '"'
  return "(" + names.map(quote).join(",") + ")"
}

/** Para las consultas a `recipes` o `ingredients`: `.not("name", "in", exampleNamesFor(tabla))`. */
export function exampleNamesFor(table: "recipes" | "ingredients"): string {
  return notExampleNames(table === "recipes" ? EXAMPLE_RECIPE_NAMES : EXAMPLE_INGREDIENT_NAMES)
}
