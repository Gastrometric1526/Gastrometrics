import { SUBRECIPE_CLASSIFICATION, type Recipe, type RecipeImportOrigin } from "@/types/recipe"
import { documentKind } from "@/lib/file-text"

// Fixed codes only. An unknown historical source remains unknown.
export const RECIPE_FORMATS = ["excel", "csv", "tsv", "ods", "numbers", "pdf", "foto", "texto", "enlace", "word", "odt", "rtf", "html", "txt", "json", "xml", "markdown", "archivo"] as const
export type RecipeImportFormat = typeof RECIPE_FORMATS[number]
export const recipeFormat = (v: unknown): RecipeImportFormat | null => typeof v === "string" && (RECIPE_FORMATS as readonly string[]).includes(v) ? v as RecipeImportFormat : null
export const RECIPE_SOURCES = ["archivo", "pegado", "foto", "enlace", "manual", "copia", "escalada"] as const
export type RecipeCreationSource = typeof RECIPE_SOURCES[number]
export const recipeSource = (v: unknown): RecipeCreationSource | null => typeof v === "string" && (RECIPE_SOURCES as readonly string[]).includes(v) ? v as RecipeCreationSource : null

export function recipeFileOrigin(file: { name?: string; type?: string }): { source: "archivo" | "foto"; format: RecipeImportFormat } {
  const name = (file.name ?? "").toLowerCase()
  const kind = documentKind(file)
  if (kind === "image") return { source: "foto", format: "foto" }
  if (kind === "pdf") return { source: "archivo", format: "pdf" }
  if (kind === "spreadsheet") {
    const format = /\.csv$/.test(name) || file.type === "text/csv" ? "csv" : /\.tsv$/.test(name) ? "tsv" : /\.(ods|fods)$/.test(name) ? "ods" : /\.numbers$/.test(name) ? "numbers" : /\.(xlsx|xlsm|xlsb|xls|xltx|xltm)$/.test(name) ? "excel" : "archivo"
    return { source: "archivo", format }
  }
  if (kind === "word") return { source: "archivo", format: /\.(odt|ott)$/.test(name) ? "odt" : /\.rtf$/.test(name) ? "rtf" : "word" }
  const ext = name.split(".").pop()
  return { source: "archivo", format: ext === "htm" || ext === "html" ? "html" : ext === "md" || ext === "markdown" ? "markdown" : ext === "json" || ext === "xml" || ext === "txt" ? ext : "archivo" }
}

/** A partial correction of extracted text still belongs to the original source. An explicit
 * whole-text replacement paste (or clearing the extraction) starts a new text import. */
export function isFullTextReplacement(current: string, pasted: string, start: number, end: number): boolean {
  return pasted.trim().length > 0 && start === 0 && end === current.length && current.trim() !== pasted.trim()
}

export type SavedRecipeRef = Pick<Recipe, "id" | "name">
export function savedImportMetadata(origin: RecipeImportOrigin | undefined, saved: SavedRecipeRef[], newIngredients?: number) {
  return { recipeSaved: true, source: recipeSource(origin?.source), format: recipeFormat(origin?.method), count: saved.length, recipeIds: saved.map(r => r.id), ...(typeof newIngredients === "number" && Number.isSafeInteger(newIngredients) && newIngredients >= 0 ? { newIngredients } : {}) }
}
export function savedRecipeCreation(recipe: Recipe, isUpdate: boolean, source: "manual" | "escalada" | "copia" = "manual") {
  const kind = recipe.isSubRecipe || recipe.classification === SUBRECIPE_CLASSIFICATION ? "subrecipe" : "dish"
  if (isUpdate) return { action: "updated" as const, metadata: { kind } }
  const origin = recipe.metadata?.importedFrom
  if (origin && source === "manual" && !recipe.metadata?.copiedFrom && !recipe.metadata?.migratedFrom && !recipe.metadata?.syncedFrom) return { action: "imported" as const, metadata: { kind, ...savedImportMetadata(origin, [recipe], origin.newIngredients) } }
  return { action: "created" as const, metadata: { kind, recipeSaved: true, source, recipeIds: [recipe.id], count: 1 } }
}

// Never infer a saved import from legacy attempted-import activity or a copied origin.
export function recipeEventOrigin(module: string, action: string, metadata: Record<string, unknown> | null | undefined) {
  if (module !== "recetas") return null
  if (action !== "created" && action !== "imported") return null
  const recorded = metadata?.recipeSaved === true
  const source = recorded ? recipeSource(metadata?.source) : null
  const validSource = action === "created" ? source === "manual" || source === "copia" || source === "escalada" : source === "archivo" || source === "pegado" || source === "foto" || source === "enlace"
  return { confirmed: recorded, source: validSource ? source : null, format: action === "imported" ? recipeFormat(metadata?.format) : null, action }
}
