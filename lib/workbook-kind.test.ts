/**
 * Un libro puede traer una receta, una lista de ingredientes con precios o las dos (docs/394).
 * Libros sintéticos de lib/recipe-import/__fixtures__/recipe-sheets.ts.
 */
import { describe, expect, it } from "vitest"
import { classifyWorkbook } from "./workbook-kind"
import { mapIngredientRows } from "./ingredient-import"
import { matchImportRow } from "./ingredient-match"
import type { Ingredient } from "@/types/ingredient"
import * as F from "./recipe-import/__fixtures__/recipe-sheets"

describe("qué trae cada hoja del libro", () => {
  it("libro mixto (ficha de escuela): instrucciones, receta y lista de ingredientes", () => {
    const sheets = F.roundTrip(F.schoolWorkbook(), "xlsm")
    const k = classifyWorkbook(sheets)
    expect(k.sheets.map((s) => s.kind)).toEqual(["other", "recipe", "ingredients"])
    expect(k.recipeSheets).toEqual([1])
    expect(k.ingredientSheet).toBe(2)
    expect(k.sheets[2].count).toBe(6)
  })

  it("solo una lista de precios (aunque tenga «Cantidad»): lista, no receta", () => {
    const k = classifyWorkbook(F.roundTrip(F.priceListSheet()))
    expect(k.sheets[0]).toEqual({ kind: "ingredients", count: 5 })
    expect(k.recipeSheets).toEqual([])
  })

  it("solo una receta, aunque su tabla tenga costo y categoría: receta, no lista", () => {
    for (const book of [F.shortCostedRecipeSheet(), F.usCostingSheet(), F.lineTotalCostSheet(), F.gramsHeaderSheet(), F.packageSheet()]) {
      const k = classifyWorkbook(F.roundTrip(book))
      expect(k.recipeSheets).toEqual([0])
      expect(k.ingredientSheet).toBe(-1)
    }
  })

  it("la lista detectada entra a Ingredientes con sus precios y proveedores", () => {
    const sheets = F.roundTrip(F.priceListSheet())
    const rows = mapIngredientRows(sheets[classifyWorkbook(sheets).ingredientSheet].rows, { currency: "HNL" })
    expect(rows.map((r) => [r.name, r.unit, r.content, r.price, r.supplier])).toEqual([
      ["Harina de trigo", "kilogramos", 25, 520, "Molinos del Valle"],
      ["Azúcar blanca", "kilogramos", 50, 1150, "Distribuidora Central"],
      ["Mantequilla sin sal", "kilogramos", 1, 245, "Lácteos La Finca"],
      ["Huevos", "unidad", 30, 105, "Granja Ejemplo"],
      ["Leche entera", "litros", 1, 32, "Lácteos La Finca"],
    ])
  })

  it("al importarla, una fila que ya existe en la base se reconoce con matchImportRow (docs/222)", () => {
    const sheets = F.roundTrip(F.priceListSheet())
    const rows = mapIngredientRows(sheets[classifyWorkbook(sheets).ingredientSheet].rows)
    const base = [{ id: "h1", name: "Harina de trigo", unit: "kilogramos", supplier: "" }] as unknown as Ingredient[]
    const flour = matchImportRow(rows[0].name, base)
    expect(flour.status).toBe("exact")
    expect(flour.match?.id).toBe("h1")
    expect(matchImportRow(rows[1].name, base).match).toBeNull()
  })
})
