import { describe, expect, it } from "vitest"
import { matchCountLines, sheetRowsToLines, scopeCountIngredients, reviewCountMatches } from "./inventory-import"
import type { Ingredient } from "@/types/ingredient"

const ing = (id: string, name: string, unit: string) => ({ id, name, unit }) as unknown as Ingredient
const BASE = [
  ing("1", "Harina - De Trigo Panadero", "kilogramos"),
  ing("2", "Aceite de oliva", "litros"),
  ing("3", "Huevos", "unidad"),
  ing("4", "Azúcar blanca", "gramos"),
]

describe("conteo de inventario desde texto", () => {
  it("hoja de conteo escrita o leída con OCR", () => {
    const text = ["INVENTARIO FÍSICO 03/10", "Harina 25 kg", "Aceite de oliva ..... 3", "Huevos 120", "Azúcar blanca 2 kg", "Chocolate 4 kg", "Total 154"].join("\n")
    const r = matchCountLines(text, BASE)
    expect(r.matched.map((m) => [m.ingredientId, m.quantity])).toEqual([
      ["1", 25],
      ["2", 3],
      ["3", 120],
      ["4", 2000], // 2 kg → gramos
    ])
    expect(r.unmatched).toEqual(["Chocolate 4 kg"])
  })
  it("desde una hoja de Excel", () => {
    const text = sheetRowsToLines([
      ["Producto", "Cantidad", "Unidad"],
      ["Harina", 12.5, "kg"],
      ["Aceite de oliva", 1500, "ml"],
    ])
    const r = matchCountLines(text, BASE)
    expect(r.matched.map((m) => [m.ingredientId, m.quantity])).toEqual([
      ["1", 12.5],
      ["2", 1.5], // 1500 ml → litros
    ])
  })
})

describe("strict inventory rows and review", () => {
  it("preserves explicit zero and maps each quantity to the correct ID", () => {
    const r = matchCountLines("Harina 0 kg\nAceite de oliva 1500 ml\nHuevos 12 un\nAzúcar blanca 0.25 kg", BASE)
    expect(r.matched.map(m => [m.ingredientId,m.quantity,m.unit])).toEqual([["1",0,"kilogramos"],["2",1.5,"litros"],["3",12,"unidad"],["4",250,"gramos"]])
    expect(r.issues).toEqual([])
  })
  it("rejects incompatible, unknown, negative, range and invalid fraction", () => {
    const rows = ["Aceite de oliva 4 kg","Harina 2 cajas","Huevos -2","Azúcar blanca 1/0 g","Harina 3-5 kg","Huevos +4","Harina 3 kg 4"]
    for (const row of rows) {
      const r = matchCountLines(row, BASE)
      expect(r.matched, row).toEqual([])
      expect(r.issues[0]?.line, row).toBe(row)
    }
  })
  it("uses physical configured package contents, not waste-adjusted contents", () => {
    const bottle = {...BASE[1], presentation:"Botella", originalNetContent: 0.75, pricing: {netContent:0.7}} as Ingredient
    expect(matchCountLines("Aceite de oliva 2 botellas",[bottle]).matched[0].quantity).toBe(1.5)
    expect(matchCountLines("Aceite de oliva 0 botellas",[bottle]).matched[0].quantity).toBe(0)
    expect(matchCountLines("Aceite de oliva 2 cajas",[bottle]).matched).toEqual([])
  })
  it("flags both duplicate rows and ambiguity instead of picking one", () => {
    const r=matchCountLines("Harina 5 kg\nAceite de oliva 3 L\nAceite de oliva 5 L",[...BASE,ing("5","Harina de maíz","kilogramos")])
    expect(r.matched).toEqual([])
    expect(r.issues.map(i=>i.reason)).toEqual(["ambiguous","duplicate","duplicate"])
  })
  it("leaves blank spreadsheet cells alone and supports numeric product names in explicit columns", () => {
    expect(matchCountLines(sheetRowsToLines([["Harina",null,"kg"],["Aceite de oliva",0,"L"]]), BASE).matched.map(m=>[m.ingredientId,m.quantity])).toEqual([["2",0]])
    expect(matchCountLines(sheetRowsToLines([["Harina 00",null,"kg"]]),[ing("x","Harina 00","kilogramos")]).matched).toEqual([])
    expect(matchCountLines(sheetRowsToLines([["Harina 00",2,"kg"]]),[ing("x","Harina 00","kilogramos")]).matched[0].ingredientId).toBe("x")
  })
  it("supports strict amount-first rows but does not guess an unknown unit", () => {
    expect(matchCountLines("0 kg Harina - De Trigo Panadero\n1/2 L Aceite de oliva",BASE).matched.map(m=>[m.ingredientId,m.quantity])).toEqual([["1",0],["2",0.5]])
    expect(matchCountLines("4 mystery Aceite de oliva",BASE).matched).toEqual([])
  })
})

describe("scope and draft review", () => {
  const catalogue = BASE.map((i, index) => ({...i, businessId: index === 3 ? "other" : "active"}))
  const stations = [{id:"bar",productIds:["2"]},{id:"kitchen",productIds:["1","3"]}]
  it("only selected business/station, and missing stations fail closed", () => {
    expect(scopeCountIngredients(catalogue,"active","station:bar",stations).map(i=>i.id)).toEqual(["2"])
    expect(scopeCountIngredients(catalogue,"active","station:missing",stations)).toEqual([])
    expect(scopeCountIngredients(catalogue,"active","Inventario Global",stations).map(i=>i.id)).toEqual(["1","2","3"])
  })
  it("does not overwrite typed, cleared, or out-of-scope counts", () => {
    const r=matchCountLines("Harina 0 kg\nAceite de oliva 3 L\nHuevos 10",BASE)
    const reviewed=reviewCountMatches(r,[{...BASE[0],countTouched:true},{...BASE[1],counted:true}],[])
    expect(reviewed.matched).toEqual([])
    expect(reviewed.issues.map(i=>i.reason)).toEqual(["already_counted","already_counted","out_of_scope"])
    expect(reviewCountMatches(r,BASE,["2"]).matched.map(m=>m.ingredientId)).toEqual(["1","3"])
    expect(reviewCountMatches(r,BASE.map(i=>i.id==="2"? {...i,unit:"mililitros"}:i),[]).issues[0]?.reason).toBe("changed_unit")
  })
})

it("imports explicit 500 ml bottles and partial bottles in localized presentation", () => {
  const b={...BASE[1],unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:450}} as Ingredient
  for (const [language,unit] of [["es","botellas"],["da","flasker"],["fr","Bouteille"],["pt","Garrafa"],["zh","瓶"]]) {
    expect(matchCountLines(`Aceite de oliva 2 ${unit}`,[b],language).matched[0]?.quantity).toBe(1000)
    expect(matchCountLines(`Aceite de oliva 1,5 ${unit}`,[b],language).matched[0]?.quantity).toBe(750)
    expect(matchCountLines(`Aceite de oliva 0 ${unit}`,[b],language).matched[0]?.quantity).toBe(0)
  }
  expect(matchCountLines("Aceite de oliva 2 Caja",[b]).matched).toEqual([])
})

it("retains simple CSV inventory imports without interpreting decimal commas as delimiters", () => {
  const r=matchCountLines("Harina,12.5,kg\nAceite de oliva 1,5 L\nHuevos,0",BASE)
  expect(r.matched.map(m=>[m.ingredientId,m.quantity])).toEqual([["1",12.5],["2",1.5],["3",0]])
})
