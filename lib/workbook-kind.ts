/**
 * Qué trae cada hoja de un libro de Excel (docs/394, pedido del dueño: «puede haber… un
 * Excel con lista de ingredientes; el sistema debe poder identificarlo»): una receta, una
 * lista de ingredientes con precios, o nada de eso. Lo usan Importar receta (que ofrece
 * llevar la lista a Ingredientes) e Ingredientes → Importar (que ofrece llevar la receta a
 * Mis Recetas). Puro.
 */
import { recipeTableInfo } from "@/lib/recipe-import/spreadsheet"
import { ingredientListInfo } from "@/lib/ingredient-import"

export type SheetKind = "recipe" | "ingredients" | "other"

const LIST_SHEET = /ingred|insumo|producto|inventar|base de datos|materia|precio|price|item|product|stock|vare|produit|estoque|原料|库存/i
const RECIPE_SHEET = /ficha|receta|recipe|opskrift|recette|receita|配方/i

export function classifySheet(sheet: { name: string; rows: unknown[][] }): { kind: SheetKind; count: number } {
  const recipe = recipeTableInfo(sheet.rows)
  const list = ingredientListInfo(sheet.rows)
  const listLike = !!list && list.fields.includes("name") && list.fields.includes("price") && list.fields.length >= 3 && list.rows >= 3
  // Una receta con «Nombre»/«Rendimiento» es receta aunque su tabla tenga precio y categoría.
  if (recipe && (recipe.labeled || (RECIPE_SHEET.test(sheet.name) && !LIST_SHEET.test(sheet.name)))) return { kind: "recipe", count: recipe.rows }
  // Lista de precios: con proveedor, larga o con nombre de lista; o sin tabla de receta.
  if (listLike && (!recipe || list!.rows >= 25 || list!.fields.includes("supplier") || LIST_SHEET.test(sheet.name))) return { kind: "ingredients", count: list!.rows }
  if (recipe && recipe.rows > 0) return { kind: "recipe", count: recipe.rows }
  if (listLike) return { kind: "ingredients", count: list!.rows }
  return { kind: "other", count: 0 }
}

export interface WorkbookKinds {
  sheets: { kind: SheetKind; count: number }[]
  recipeSheets: number[]
  /** La hoja de la lista de ingredientes más larga, o -1. */
  ingredientSheet: number
}

export function classifyWorkbook(sheets: { name: string; rows: unknown[][] }[]): WorkbookKinds {
  const kinds = sheets.map(classifySheet)
  let ingredientSheet = -1
  kinds.forEach((k, i) => {
    if (k.kind === "ingredients" && (ingredientSheet < 0 || k.count > kinds[ingredientSheet].count)) ingredientSheet = i
  })
  return { sheets: kinds, recipeSheets: kinds.map((k, i) => (k.kind === "recipe" ? i : -1)).filter((i) => i >= 0), ingredientSheet }
}
