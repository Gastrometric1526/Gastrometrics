/**
 * Formatos comunes de fichas y hojas de costeo en Excel (docs/394), con libros sintéticos
 * escritos y leídos con SheetJS (__fixtures__/recipe-sheets.ts). Cada prueba sigue el
 * mismo camino que la app: hojas → hasRecipeTable → spreadsheetToRecipeText →
 * parseRecipeText (y, para la base, pickIngredientSheet → mapIngredientRows).
 */
import { describe, expect, it } from "vitest"
import { hasRecipeTable, spreadsheetToRecipeText } from "./spreadsheet"
import { parseRecipeText, type ParsedRecipe } from "./parse-recipe"
import { mapIngredientRows, pickIngredientSheet } from "@/lib/ingredient-import"
import * as F from "./__fixtures__/recipe-sheets"

function importRecipe(sheets: { name: string; rows: string[][] }[]): ParsedRecipe & { text: string } {
  const sheet = sheets.find((s) => hasRecipeTable(s.rows))
  expect(sheet, "una hoja con tabla de receta").toBeTruthy()
  const text = spreadsheetToRecipeText(sheet!.rows)
  return { ...parseRecipeText(text), text }
}

const lines = (r: ParsedRecipe) => r.ingredients.map((i) => [i.name, i.quantity, i.dimension, i.baseAmount])
const costOf = (r: ParsedRecipe, name: string) => r.ingredients.find((i) => i.name === name)?.unitCost ?? null

describe("ficha de escuela .xlsm (estructura del libro real, datos inventados)", () => {
  const sheets = F.roundTrip(F.schoolWorkbook(), "xlsm")

  it("elige la hoja de la ficha y lee nombre, rendimiento e ingredientes en orden", () => {
    const r = importRecipe(sheets)
    expect(r.name).toBe("Galletas de avena")
    expect(r.servings).toBe(24)
    expect(r.yieldUnitHint).toBe("porciones")
    expect(lines(r)).toEqual([
      ["Harina - Integral", 300, "mass", 300],
      ["Dulce - Azucar Morena", 180, "mass", 180],
      ["Mantequilla - Sin Sal", 200, "mass", 200],
      ["Huevo", 2, "count", 2], // «un» es unidad
      ["Sal - Fina", 4, "mass", 4],
      ["Avena - Hojuelas", 250, "mass", 250],
      ["Leche - Entera", 60, "volume", 60],
      ["Dulce - Azucar Morena", 20, "mass", 20], // la misma, dos veces: las dos líneas quedan
    ])
  })

  it("los costos salen con su valor real, no redondeados a 2 decimales como se ven", () => {
    const r = importRecipe(sheets)
    expect(costOf(r, "Dulce - Azucar Morena")).toBeCloseTo(0.0237098, 6) // se veía «L0.02»
    expect(costOf(r, "Sal - Fina")).toBeCloseTo(0.01225, 6) // se veía «L0.01»
    expect(costOf(r, "Harina - Integral")).toBeCloseTo(0.020944, 6)
    expect(costOf(r, "Huevo")).toBe(6.5)
  })

  it("las tablas de ganancia de al lado y las listas de opciones no se cuelan", () => {
    const r = importRecipe(sheets)
    expect(r.text).not.toMatch(/Barismo|Servicios publicos|costo de produccion|Ganancia/)
    expect(r.ingredients).toHaveLength(8)
  })

  it("los pasos sin el encabezado «Procedimiento y Observaciones»", () => {
    const r = importRecipe(sheets)
    expect(r.procedure).toEqual([
      "precalentar el horno a 180 grados",
      "cremar mantequilla con el azucar y agregar el huevo",
      "incorporar harina, avena y sal; hornear 12 minutos",
      "espolvorear el azucar restante al sacar del horno",
    ])
  })

  it("la hoja Ingredientes: «Conversión» es la unidad de receta y el contenido está en ella", () => {
    const idx = pickIngredientSheet(sheets)
    expect(sheets[idx].name).toBe("Ingredientes")
    const rows = mapIngredientRows(sheets[idx].rows, { currency: "HNL" })
    const by = (n: string) => rows.find((r) => r.name === n)!
    // 1000 ml a L145 (antes: 1000 LITROS, mil veces más barato)
    expect(by("Aceites - Girasol")).toMatchObject({ unit: "mililitros", content: 1000, price: 145 })
    // Precio con todos sus decimales: el gramo cuesta lo mismo que en la ficha
    expect(by("Dulce - Azucar Morena").price / by("Dulce - Azucar Morena").content).toBeCloseTo(0.0237098, 6)
    expect(by("Huevo")).toMatchObject({ unit: "unidad", content: 1, price: 6.5 })
    // «LITRO · 1 · ml»: 1 litro, no 1 ml
    expect(by("Agua - Soda Lata")).toMatchObject({ unit: "mililitros", content: 1000 })
    // Sin contenido: queda en la unidad de compra (1 litro), como antes
    expect(by("Vino - Tinto De Cocina")).toMatchObject({ unit: "litros", content: 1, price: 495 })
    expect(Number.isNaN(by("Aceites - Coco").price)).toBe(true) // sin precio: la app pregunta
  })
})

describe("hoja de costeo de EE. UU. (Ingredient | Qty | Unit | Unit Cost | Total Cost)", () => {
  const r = importRecipe(F.roundTrip(F.usCostingSheet()))
  it("nombre del campo, tazas/onzas/ea y costo por la unidad de la línea", () => {
    expect(r.name).toBe("Chocolate chip cookies")
    expect(lines(r)).toEqual([
      ["All-purpose flour", 2.25, "volume", 540],
      ["Butter, unsalted", 1, "volume", 240],
      ["Eggs", 2, "count", 2],
      ["Chocolate chips", 12, "mass", 12 * 28.3495],
      ["Vanilla extract", 1, "volume", 5],
      ["Salt", 0, null, null],
    ])
    expect(costOf(r, "All-purpose flour")).toBeCloseTo(0.12, 6)
    expect(costOf(r, "Chocolate chips")).toBeCloseTo(0.25, 6)
  })
  it("«Yield: 48 cookies» después de la tabla = 48 unidades; los campos de costo no son pasos", () => {
    expect(r.yieldAmount).toBe(48) // la Ficha queda con rendimiento 48 «un»
    expect(r.yieldUnitHint).toBe("unidades")
    expect(r.procedure).toEqual(["Cream the butter and sugar until fluffy.", "Beat in eggs and vanilla, then fold in the chips."])
  })
})

describe("costeo AP/EP (matemática culinaria)", () => {
  const r = importRecipe(F.roundTrip(F.apEpSheet()))
  it("usa la cantidad neta (EP) y el costo de la línea", () => {
    expect(r.name).toBe("Carrot soup")
    expect(r.servings).toBe(10)
    expect(r.ingredients.map((i) => [i.name, i.quantity, i.unitLabel])).toEqual([
      ["Carrots", 2, "lb"],
      ["Onion", 0.45, "lb"],
      ["Vegetable stock", 2, "qt"],
    ])
    expect(r.ingredients[2].baseAmount).toBeCloseTo(1892.706, 3)
    expect(costOf(r, "Carrots")).toBeCloseTo(0.975, 6)
  })
})

describe("por paquete (Package weight | Weight unit | Price per package | Recipe quantity | Recipe unit)", () => {
  const r = importRecipe(F.roundTrip(F.packageSheet()))
  it("la cantidad de la receta y el costo sacado del paquete", () => {
    expect(r.name).toBe("Pancakes")
    expect(r.servings).toBe(6)
    expect(r.ingredients.map((i) => [i.name, i.quantity, i.unitLabel])).toEqual([
      ["Flour", 250, "g"],
      ["Milk", 300, "ml"],
      ["Eggs", 2, "ea"],
    ])
    expect(costOf(r, "Flour")).toBeCloseTo(4.99 / (5 * 453.592), 8) // por gramo
    expect(costOf(r, "Milk")).toBeCloseTo(3.79 / 3785.41, 8) // por ml
    expect(costOf(r, "Eggs")).toBeCloseTo(0.3, 8)
  })
})

describe("unidad en el encabezado y precio por kilo (Cantidad (g) | Precio por kg | %)", () => {
  const r = importRecipe(F.roundTrip(F.gramsHeaderSheet()))
  it("gramos del encabezado, costo por gramo y el % de panadero ignorado", () => {
    expect(r.name).toBe("MASA DE PIZZA NAPOLITANA")
    expect(r.servings).toBe(6)
    expect(lines(r)).toEqual([
      ["Harina 00", 1000, "mass", 1000],
      ["Agua", 650, "mass", 650],
      ["Sal", 28, "mass", 28],
      ["Levadura fresca", 2, "mass", 2],
    ])
    expect(costOf(r, "Harina 00")).toBeCloseTo(0.032, 8)
    expect(costOf(r, "Agua")).toBeNull()
  })
})

describe("una sola columna «Costo» que es el total de la línea", () => {
  const r = importRecipe(F.roundTrip(F.lineTotalCostSheet()))
  it("la fila Total la delata: el costo se divide entre la cantidad", () => {
    expect(r.servings).toBe(8)
    expect(costOf(r, "Arroz")).toBe(28)
    expect(costOf(r, "Pollo en piezas")).toBeCloseTo(80, 6)
    expect(costOf(r, "Caldo de pollo")).toBe(20)
  })
})

describe("sub-secciones en la tabla y pasos en la columna Method", () => {
  const r = importRecipe(F.roundTrip(F.sectionsMethodSheet()))
  it("secciones, «to taste» y los pasos de la columna", () => {
    expect(r.name).toBe("Beef lasagna")
    expect(r.servings).toBe(12)
    expect(r.ingredients.map((i) => [i.name, i.quantity, i.section])).toEqual([
      ["Ground beef", 1, "FOR THE SAUCE"],
      ["Crushed tomatoes", 800, "FOR THE SAUCE"],
      ["Milk", 1, "For the béchamel"],
      ["Nutmeg", 0, "For the béchamel"],
    ])
    expect(r.procedure).toEqual(["Brown the beef in a wide pan.", "Add tomatoes and simmer 30 minutes.", "Make a béchamel with the milk."])
  })
})

describe("cantidad repartida en Peso / Volumen / Unidades", () => {
  const r = importRecipe(F.roundTrip(F.splitQuantitySheet()))
  it("cada fila toma la columna que tiene dato", () => {
    expect(r.ingredients.map((i) => [i.name, i.quantity, i.dimension])).toEqual([
      ["Aceite de oliva", 250, "volume"],
      ["Mostaza Dijon", 50, "mass"],
      ["Limón", 2, "count"],
    ])
    expect(costOf(r, "Aceite de oliva")).toBeCloseTo(0.12, 8)
    expect(costOf(r, "Limón")).toBe(3)
  })
})

describe("portugués (Nome da receita | Rendimento | Quantidade | Custo unitário)", () => {
  const r = importRecipe(F.roundTrip(F.portugueseSheet()))
  it("nombre, 30 unidades, costos y modo de preparo", () => {
    expect(r.name).toBe("Brigadeiro")
    expect(r.yieldAmount).toBe(30)
    expect(r.yieldUnitHint).toBe("unidades")
    expect(r.ingredients.map((i) => i.name)).toEqual(["Leite condensado", "Chocolate em pó", "Manteiga"])
    expect(costOf(r, "Leite condensado")).toBeCloseTo(8.49 / 395, 6)
    expect(r.procedure).toEqual(["Misture tudo e cozinhe em fogo baixo até desgrudar da panela."])
  })
})

describe("dos recetas en una hoja", () => {
  it("se lee la primera, sin el título de la segunda (una receta por importación, docs/245)", () => {
    const r = importRecipe(F.roundTrip(F.stackedSheet()))
    expect(r.name).toBe("Salsa roja")
    expect(r.ingredients.map((i) => i.name)).toEqual(["Tomate", "Ajo"])
  })
})
