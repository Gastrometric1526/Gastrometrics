import { describe, expect, it } from "vitest"
import {
  stationValue,
  EMPTY_STATIONS,
  areaKeyFor,
  normalizeStations,
  stationOfArea,
  stationSummary,
  stationsOfProduct,
  suggestStations,
  removeStation,
  upsertStation,
  type Station,
} from "./stations"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"

const hot = "Línea caliente (Cuisine chaude)"
const pastry = "Pastelería (Pâtissier)"

const st = (id: string, over: Partial<Station> = {}): Station => ({ id, name: id, classifications: [], productIds: [], ...over })

describe("estaciones (docs/424)", () => {
  it("sin estaciones el documento está vacío y lo inválido se limpia", () => {
    expect(normalizeStations(null)).toEqual(EMPTY_STATIONS)
    expect(normalizeStations({ stations: [{ id: "a", name: "  " }, { id: "b", name: "Barra", productIds: ["x", "x"] }] }).stations).toEqual([
      { id: "b", name: "Barra", classifications: [], productIds: ["x"] },
    ])
  })

  it("sugiere una estación por sección de cocina usada, sin «Subreceta», con los ingredientes de sus recetas", () => {
    const recipes = [
      { id: "r1", classification: hot, ingredients: [{ ingredientId: "carne" }, { ingredientId: "sub-salsa" }] },
      { id: "r2", classification: pastry, ingredients: [{ ingredientId: "harina" }] },
      { id: "r3", classification: SUBRECIPE_CLASSIFICATION, ingredients: [{ ingredientId: "tomate" }] },
      { id: "r4", classification: "", ingredients: [{ ingredientId: "sal" }] },
    ]
    // La línea «sub-salsa» es la subreceta r3: sus ingredientes van a la estación del plato.
    const ingredients = [{ id: "sub-salsa", recipeId: "r3" }]
    const s = suggestStations(recipes, ingredients, (c) => c.split(" (")[0])
    expect(s.map((x) => x.name)).toEqual(["Línea caliente", "Pastelería"])
    expect(s[0].classifications).toEqual([hot])
    expect(s[0].productIds.sort()).toEqual(["carne", "tomate"])
    expect(s[1].productIds).toEqual(["harina"])
  })

  it("un producto puede estar en varias estaciones sin duplicar su stock", () => {
    const doc = { stations: [st("a", { productIds: ["mantequilla"] }), st("b", { productIds: ["mantequilla", "harina"] })] }
    expect(stationsOfProduct(doc, "mantequilla").map((s) => s.id)).toEqual(["a", "b"])
    expect(stationsOfProduct(doc, "sal")).toEqual([])
  })

  it("resumen: contados sobre los productos de la estación, con denominador claro", () => {
    const items = [
      { id: "m", stockCountedAt: "2026-12-10T10:00:00Z" },
      { id: "h", stockCountedAt: "2026-12-14T10:00:00Z" },
      { id: "s", stockCountedAt: null },
      { id: "fuera", stockCountedAt: "2026-12-15T10:00:00Z" },
    ]
    const status = { m: "ok", h: "reorder", s: "uncounted", fuera: "out" } as const
    const sum = stationSummary(st("a", { productIds: ["m", "h", "s", "borrado"] }), items, (i) => status[i.id as keyof typeof status])
    expect(sum).toEqual({ total: 3, counted: 2, restock: 1, lastCountAt: "2026-12-14T10:00:00Z" })
  })

  it("la Mise en Place agrupa por la estación de cada sección; lo que no está en ninguna sigue con su sección", () => {
    const doc = { stations: [st("pas", { classifications: [pastry] })] }
    expect(stationOfArea(doc, pastry)?.id).toBe("pas")
    expect(areaKeyFor(doc, pastry)).toBe("station:pas")
    expect(areaKeyFor(doc, hot)).toBe(hot)
    expect(areaKeyFor(EMPTY_STATIONS, pastry)).toBe(pastry)
  })

  it("una sección va a una sola estación: al dársela a otra, la deja la anterior", () => {
    let doc = upsertStation({ stations: [st("a", { classifications: [pastry] })] }, st("b", { classifications: [pastry, hot] }))
    expect(doc.stations.find((s) => s.id === "a")?.classifications).toEqual([])
    expect(doc.stations.find((s) => s.id === "b")?.classifications).toEqual([pastry, hot])
    doc = removeStation(doc, "b")
    expect(doc.stations.map((s) => s.id)).toEqual(["a"])
  })
})

describe("Mise en Place por estación (docs/424)", () => {
  it("las estaciones van primero, en su orden, y las secciones sin estación después", async () => {
    const { groupByArea } = await import("./mep")
    const doc = { stations: [st("b", { classifications: [pastry] }), st("a", { classifications: [] })] }
    const e = (key: string, classification: string) => ({ key, classification, kind: "dish" }) as never
    const entries = [e("1", hot), e("2", pastry)].map((x: { classification: string }) => ({ ...x, classification: areaKeyFor(doc, x.classification) }))
    const rank = (area: string) => {
      const i = doc.stations.findIndex((s) => `station:${s.id}` === area)
      return i >= 0 ? i - 1000 : undefined
    }
    expect(groupByArea(entries as never, rank).map((g) => g.area)).toEqual(["station:b", hot])
  })
})

describe("valor de una estación en Reportes (docs/428)", () => {
  const lines = [
    { id: "p1", value: { last_purchase: 10, weighted_average: 9, replacement: 12 } },
    { id: "p2", value: { last_purchase: 5, weighted_average: 5, replacement: 6 } },
    { id: "p3", value: { last_purchase: 100, weighted_average: 100, replacement: 100 } },
  ]
  const st = { id: "s", name: "Fríos", classifications: [], productIds: ["p1", "p2", "borrado"] }
  it("suma solo sus productos, con el método de valoración del negocio", () => {
    expect(stationValue(st, lines, "last_purchase")).toBe(15)
    expect(stationValue(st, lines, "replacement")).toBe(18)
  })
  it("sin productos vale 0", () => {
    expect(stationValue({ ...st, productIds: [] }, lines, "last_purchase")).toBe(0)
  })
})
