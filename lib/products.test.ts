import { describe, expect, it } from "vitest"
import { isProductRef, packageLoops, productProblems, productRef, productUnitCost, withProducts } from "./products"
import { aggregateSalesByDish, linkedContribution } from "./sales-analytics"
import { salesConsumption } from "./theoretical-stock"
import { saleRefUnitCost } from "./sale-costs"
import { taxSpecFor, applyTax, type TaxProfile } from "./tax"
import { buildCartas, PRODUCTS_CARTA, RECIPES_CARTA } from "./pos-carta"
import type { Product } from "@/types/product"
import type { Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import type { SalesImport, SalesImportLine } from "@/types/sales-import"

const base = { createdAt: "2026-12-19T00:00:00.000Z", updatedAt: "2026-12-19T00:00:00.000Z" }
const ing = (id: string, unit: string, pricePerUnit: number) => ({ id, name: id, category: "x", unit, pricing: { pricePerUnit, netContent: 500, purchasePrice: pricePerUnit * 500 } }) as unknown as Ingredient
// Botella de agua de 500 ml a 10: 0.02 por ml. Chocolate a 0.1 por g.
const ingredients = [ing("agua", "ml", 0.02), ing("chocolate", "g", 0.1), ing("regalado", "g", 0)]
// Brownie: rinde 4, 200 g de chocolate = 20, 5 por porción.
const brownie = { id: "brownie", name: "Brownie", classification: "Postres", yieldAmount: 4, unitPrice: 25, totalCost: 20, costPerServing: 5, ingredients: [{ id: "l", ingredientId: "chocolate", quantity: 200, unit: "g" }] } as unknown as Recipe
const agua: Product = { ...base, id: "agua", name: "Agua", kind: "purchased", price: 25, ingredientId: "agua", quantity: 500 }
const chef: Product = { ...base, id: "chef", name: "Chef privado", kind: "service", price: 1000 }
const flete: Product = { ...base, id: "flete", name: "Transporte", kind: "service", price: 200, cost: 120 }
// Caja: 6 brownies (30) + 2 aguas (20) = 50.
const caja: Product = { ...base, id: "caja", name: "Caja de 6", kind: "package", price: 150, contents: [{ refType: "recipe", refId: "brownie", quantity: 6 }, { refType: "product", refId: "agua", quantity: 2 }] }
const products = [agua, chef, flete, caja]
const from = { products, recipes: [brownie], ingredients }
const all = withProducts([brownie], products, ingredients)

const line = (id: string, quantity: number, price: number, cost: number): SalesImportLine => ({ id, rawDishName: id, recipeId: productRef(id), quantity, unitPrice: price, revenue: quantity * price, theoreticalCost: quantity * cost })
const sale = (lines: SalesImportLine[]): SalesImport => ({ id: "s", businessId: "b", fileName: "", importedAt: "2026-12-19T18:00:00.000Z", periodStart: null, periodEnd: null, totalRevenue: 0, totalTheoreticalCost: 0, lineCount: lines.length, unmatchedDishNames: [], lines, source: "manual" })

describe("costo de un producto", () => {
  it("comprado: lo que gasta del ingrediente × su precio", () => expect(productUnitCost(agua, from)).toBeCloseTo(10, 9))
  it("servicio: el costo escrito, o sin costo (nunca 0)", () => {
    expect(productUnitCost(flete, from)).toBe(120)
    expect(productUnitCost(chef, from)).toBeNull()
    expect(productUnitCost({ ...chef, cost: 0 }, from)).toBeNull()
  })
  it("paquete: la suma de lo que lleva", () => expect(productUnitCost(caja, from)).toBeCloseTo(50, 9))
  it("si a algo del paquete le falta costo, el paquete queda sin costo, no más barato", () => {
    expect(productUnitCost({ ...caja, contents: [...caja.contents!, { refType: "product", refId: "chef", quantity: 1 }] }, from)).toBeNull()
    expect(productUnitCost({ ...caja, contents: [{ refType: "recipe", refId: "borrada", quantity: 1 }] }, from)).toBeNull()
  })
  it("un ingrediente sin precio no es costo cero", () => expect(productUnitCost({ ...agua, ingredientId: "regalado" }, from)).toBeNull())
  it("el costo que pone el servidor en la venta es el mismo", () => {
    expect(saleRefUnitCost({ recipeId: productRef("caja") }, all, [])).toBeCloseTo(50, 9)
    expect(saleRefUnitCost({ recipeId: productRef("chef") }, all, [])).toBe(0)
  })
})

describe("ventas", () => {
  it("el servicio sin costo queda fuera del margen; lo demás entra", () => {
    // Agua 2 × 25 = 50, costo 20. Chef 1 × 1000 sin costo. Margen solo del agua: 30 de 50 = 60 %.
    const dishes = aggregateSalesByDish([sale([line("agua", 2, 25, 10), line("chef", 1, 1000, 0)])], all)
    expect(dishes.find((d) => d.name === "Agua")).toMatchObject({ linked: true, contributionMargin: 30 })
    expect(dishes.find((d) => d.name === "Chef privado")).toMatchObject({ linked: false, revenue: 1000 })
    expect(linkedContribution(dishes)).toMatchObject({ netRevenue: 50, contributionMargin: 30, contributionMarginPercent: 60 })
  })
  it("ponerle costo después no convierte en «costo cero» lo vendido antes", () => {
    // Transporte vendido una vez sin costo y una con 120: el margen es 80 de 200, no 280 de 400.
    const dishes = aggregateSalesByDish([sale([line("flete", 1, 200, 0), { ...line("flete", 1, 200, 120), id: "f2" }])], all)
    expect(linkedContribution(dishes)).toMatchObject({ netRevenue: 200, contributionMargin: 80 })
    expect(dishes.filter((d) => d.name === "Transporte")).toHaveLength(2)
  })
})

describe("inventario", () => {
  it("el comprado gasta su ingrediente y el paquete, todo lo que lleva", () => {
    // 3 aguas = 1500 ml. 2 cajas = 12 brownies (600 g de chocolate) + 4 aguas (2000 ml).
    const used = salesConsumption([sale([line("agua", 3, 25, 10), line("caja", 2, 150, 50), line("chef", 5, 1000, 0)])], all, ingredients, [], () => true)
    expect(used.get("agua")?.quantity).toBeCloseTo(3500, 6)
    expect(used.get("chocolate")?.quantity).toBeCloseTo(600, 6)
    expect(used.size).toBe(2)
  })
})

describe("impuesto", () => {
  const profile = { country: "HN", chargesTax: true, pricesIncludeTax: true, defaultCategoryId: "a", purchaseRecoverable: "none", categories: [{ id: "a", name: "General", rates: [{ percent: 15, from: "2020-01-01" }] }, { id: "b", name: "Alcohol", rates: [{ percent: 18, from: "2020-01-01" }] }] } as unknown as TaxProfile
  it("usa su categoría: 118 al 18 % = 100 + 18", () => {
    const cerveza = withProducts([], [{ ...agua, id: "cerveza", price: 118, taxMode: "included", taxCategoryId: "b" }], ingredients)[0]
    expect(applyTax(118, taxSpecFor({ recipe: cerveza }, [], profile, "2026-12-19"))).toMatchObject({ net: 100, tax: 18, gross: 118 })
  })
})

describe("guardar y vender", () => {
  it("pide lo necesario según el tipo, y el costo del servicio es opcional", () => {
    expect(productProblems(chef, products)).toEqual([])
    expect(productProblems({ ...agua, name: " ", price: 0, ingredientId: null, quantity: 0 }, products)).toEqual(["name", "price", "ingredient", "quantity"])
    expect(productProblems({ ...caja, contents: [] }, products)).toEqual(["contents"])
  })
  it("un paquete no puede llevarse a sí mismo, ni por medio de otro", () => {
    const otra: Product = { ...caja, id: "otra", contents: [{ refType: "product", refId: "caja", quantity: 1 }] }
    const malo: Product = { ...caja, contents: [{ refType: "product", refId: "otra", quantity: 1 }] }
    expect(packageLoops(malo, [malo, otra])).toBe(true)
    expect(productUnitCost(malo, { ...from, products: [malo, otra] })).toBeNull()
    expect(packageLoops(caja, products)).toBe(false)
  })
  it("en el POS salen en su propia carta, no entre las recetas", () => {
    const cartas = buildCartas([], all, { recipes: "Mis Recetas", products: "Productos", other: "Otros", wholeMenu: "Menú", productKind: (k) => k })
    expect(cartas.find((c) => c.id === RECIPES_CARTA)?.items.map((i) => i.name)).toEqual(["Brownie"])
    expect(cartas.find((c) => c.id === PRODUCTS_CARTA)?.items.map((i) => i.name)).toEqual(["Agua", "Caja de 6", "Chef privado", "Transporte"])
  })
  it("sin productos todo queda igual: la misma lista y sin carta nueva", () => {
    const only = [brownie]
    expect(withProducts(only, [], ingredients)).toBe(only)
    expect(buildCartas([], only, { recipes: "r", products: "p", other: "o", wholeMenu: "m" }).map((c) => c.id)).toEqual([RECIPES_CARTA])
    expect(isProductRef("brownie")).toBe(false)
  })
})
