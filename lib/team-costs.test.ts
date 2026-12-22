import { describe, expect, it } from "vitest"
import { CostlessWriteError, memberSeesCosts, mergeCostlessWrite, redactCostData } from "@/lib/team-costs"
import { memberHasPart, partsToStore, rolePreset } from "@/lib/team-parts"

const all = () => true

describe("memberSeesCosts (docs/381)", () => {
  it("invitado de antes de las partes: los ve (lo conserva todo)", () => {
    expect(memberSeesCosts(["recipes", "pos"])).toBe(true)
  })
  it("plantillas: Mesero, Cocina y Cajero no; Encargado sí", () => {
    const store = (r: Parameters<typeof rolePreset>[0]) => {
      const p = rolePreset(r, all)
      return partsToStore(p.modules, p.parts)
    }
    expect(memberSeesCosts(store("waiter"))).toBe(false)
    expect(memberSeesCosts(store("kitchen"))).toBe(false)
    expect(memberSeesCosts(store("cashier"))).toBe(false)
    expect(memberSeesCosts(store("manager"))).toBe(true)
  })
  it("con la parte o con un módulo que necesita precios, sí (decisión del dueño)", () => {
    expect(memberSeesCosts(partsToStore(["recipes"], ["info.costs"]))).toBe(true)
    for (const m of ["inventory", "purchase_orders_manual", "purchase_orders_auto", "stats_panorama", "stats_finance", "merma"]) {
      expect(memberSeesCosts(partsToStore(["recipes", m], []))).toBe(true)
    }
    expect(memberSeesCosts(partsToStore(["recipes", "menus", "mep"], []))).toBe(false)
  })
  it("la pantalla usa la misma regla (memberHasPart info.costs)", () => {
    expect(memberHasPart(partsToStore(["recipes", "inventory"], []), "info.costs")).toBe(true)
    expect(memberHasPart(partsToStore(["recipes"], []), "info.costs")).toBe(false)
  })
})

describe("redactCostData", () => {
  it("receta: costos, márgenes y porcentajes en 0; precio de venta, cantidades y pasos quedan", () => {
    const data = {
      totalCost: 120,
      costPerServing: 30,
      ingredientsCost: 100,
      unitPrice: 95,
      customUnitPrice: 95,
      totalPrice: 380,
      contributionMargin: 65,
      targetFoodCostPercent: 32,
      yieldAmount: 4,
      procedure: ["Picar"],
      pricingConfig: { rent: 10, netProfit: 30 },
      originalCosts: { totalCost: 100, costPerServing: 25, ingredientsCost: 90, timestamp: "x" },
      ingredients: [{ id: "l1", name: "Tomate", quantity: 0.2, unit: "kg", cost: 8, unitCost: 40, costPerMeasure: 0.04, extension: 8 }],
    }
    const out = redactCostData("recipes", data) as typeof data
    expect(out.totalCost).toBe(0)
    expect(out.costPerServing).toBe(0)
    expect(out.ingredientsCost).toBe(0)
    expect(out.contributionMargin).toBe(0)
    expect(out.targetFoodCostPercent).toBe(0)
    expect(out.pricingConfig).toEqual({ rent: 0, netProfit: 0 })
    expect(out.originalCosts).toEqual({ totalCost: 0, costPerServing: 0, ingredientsCost: 0, timestamp: "x" })
    expect(out.ingredients[0]).toEqual({ id: "l1", name: "Tomate", quantity: 0.2, unit: "kg", cost: 0, unitCost: 0, costPerMeasure: 0, extension: 0 })
    expect(out.unitPrice).toBe(95)
    expect(out.customUnitPrice).toBe(95)
    expect(out.totalPrice).toBe(380)
    expect(out.yieldAmount).toBe(4)
    expect(out.procedure).toEqual(["Picar"])
  })
  it("ingrediente: precio de compra, por unidad, promedio, último y de su subreceta en 0", () => {
    const data = {
      unit: "kg",
      supplier: "Mercado",
      pricing: { purchasePrice: 50, netContent: 1, pricePerUnit: 50, lastUpdated: "x", weightedAverageCost: 48, weightedAverageQuantity: 10, lastPurchasePrice: 52, previousPurchasePrice: 47 },
      recipeData: { recipeTotalCost: 40, recipeUnitCost: 10, recipeUnitProfit: 5, recipeContributionMargin: 3, recipeYield: 4, recipeIngredients: [{ cost: 4, quantity: 1 }] },
      yieldTest: { at: "x", grossWeight: 2, pricePaid: 90, parts: [{ name: "Filete", weight: 1, kind: "usable", valuePerUnit: 80 }] },
    }
    const out = redactCostData("ingredients", data) as typeof data
    expect(out.pricing).toEqual({ purchasePrice: 0, netContent: 1, pricePerUnit: 0, lastUpdated: "x", weightedAverageCost: 0, weightedAverageQuantity: 10, lastPurchasePrice: 0, previousPurchasePrice: 0 })
    expect(out.recipeData).toEqual({ recipeTotalCost: 0, recipeUnitCost: 0, recipeUnitProfit: 0, recipeContributionMargin: 0, recipeYield: 4, recipeIngredients: [{ cost: 0, quantity: 1 }] })
    expect(out.yieldTest.pricePaid).toBe(0)
    expect(out.yieldTest.parts[0].valuePerUnit).toBe(0)
    expect(out.yieldTest.grossWeight).toBe(2)
    expect(out.supplier).toBe("Mercado")
  })
  it("ventas: costo teórico de cada línea, total y anulaciones en 0; la venta queda", () => {
    const data = {
      totalRevenue: 400,
      totalTheoreticalCost: 140,
      lines: [{ id: "a", revenue: 200, unitPrice: 200, quantity: 1, theoreticalCost: 70 }],
      tickets: [{ id: "t", tip: 10, voids: [{ name: "x", quantity: 1, cost: 70, value: 200 }] }],
    }
    const out = redactCostData("sales_imports", data) as typeof data
    expect(out.totalTheoreticalCost).toBe(0)
    expect(out.lines[0]).toEqual({ id: "a", revenue: 200, unitPrice: 200, quantity: 1, theoreticalCost: 0 })
    expect(out.tickets[0].voids[0]).toEqual({ name: "x", quantity: 1, cost: 0, value: 200 })
    expect(out.totalRevenue).toBe(400)
  })
  it("inventario, conteos, órdenes y negocio", () => {
    expect(redactCostData("inventory_items", { price: 30, currentStock: 4 })).toEqual({ price: 0, currentStock: 4 })
    expect(
      redactCostData("inventory_snapshots", { totalValue: 900, items: [{ quantity: 3, price: 30, totalPrice: 90, priceAtDate: 30, previousPrice: 28, unitCosts: { last: 30, average: 29 } }] }),
    ).toEqual({ totalValue: 0, items: [{ quantity: 3, price: 0, totalPrice: 0, priceAtDate: 0, previousPrice: 0, unitCosts: { last: 0, average: 0 } }] })
    expect(redactCostData("purchase_orders", { total: 500, subtotal: 450, tax: 50, items: [{ quantityToBuy: 2, costPerUnit: 10, purchaseCost: 20 }] })).toEqual({
      total: 0,
      subtotal: 0,
      tax: 0,
      items: [{ quantityToBuy: 2, costPerUnit: 0, purchaseCost: 0 }],
    })
    expect(
      redactCostData("businesses", {
        themeColor: "brasa",
        estimatedMonthlyPlates: 900,
        expenses: { rent: 1000, laborCosts: 3000 },
        budget: { sales: 9000, foodCostPercent: 30 },
        targetFoodCostPercent: 30,
        staff: [{ name: "Ana", hourlyRate: 50 }],
        shifts: [{ hours: 8, rate: 50 }],
      }),
    ).toEqual({
      themeColor: "brasa",
      estimatedMonthlyPlates: 900,
      expenses: { rent: 0, laborCosts: 0 },
      budget: { sales: 0, foodCostPercent: 0 },
      targetFoodCostPercent: 0,
      staff: [{ name: "Ana", hourlyRate: 0 }],
      shifts: [{ hours: 8, rate: 0 }],
    })
  })
})

describe("mergeCostlessWrite", () => {
  const oldRecipe = {
    yieldAmount: 4,
    totalCost: 120,
    costPerServing: 30,
    unitPrice: 95,
    procedure: ["Picar"],
    ingredients: [{ id: "l1", quantity: 0.2, cost: 8 }],
    beverage: { mode: "measure", sourceIngredientId: "vino", servingMl: 150, glass: "Copa" },
    metadata: { createdAt: "a", updatedAt: "a", version: 1, syncedFrom: { recipeId: "r" } },
  }
  it("receta: cambia pasos, foto y servicio; conserva ingredientes, rendimiento, costos y precio", () => {
    const sent = {
      ...oldRecipe,
      totalCost: 0,
      costPerServing: 0,
      unitPrice: 0,
      procedure: ["Picar", "Servir"],
      image: "foto.jpg",
      ingredients: [{ id: "l1", quantity: 0.2, cost: 0 }],
      beverage: { mode: "package", sourceIngredientId: "otro", servingMl: null, glass: "Vaso" },
      metadata: { createdAt: "a", updatedAt: "b", version: 2 },
    }
    const out = mergeCostlessWrite("recipes", oldRecipe, sent)
    expect(out.procedure).toEqual(["Picar", "Servir"])
    expect(out.image).toBe("foto.jpg")
    expect(out.yieldAmount).toBe(4)
    expect(out.totalCost).toBe(120)
    expect(out.costPerServing).toBe(30)
    expect(out.unitPrice).toBe(95)
    expect(out.ingredients).toEqual(oldRecipe.ingredients)
    expect(out.beverage).toEqual({ mode: "measure", sourceIngredientId: "vino", servingMl: 150, glass: "Vaso" })
    expect(out.metadata).toEqual({ createdAt: "a", updatedAt: "b", version: 2, syncedFrom: { recipeId: "r" } })
  })
  it("receta: cambiar ingredientes, cantidades o rendimiento se rechaza (no se ignora)", () => {
    const redacted = { ...oldRecipe, totalCost: 0, costPerServing: 0, ingredients: [{ id: "l1", quantity: 0.2, cost: 0 }] }
    expect(() => mergeCostlessWrite("recipes", oldRecipe, { ...redacted, ingredients: [{ id: "l1", quantity: 5, cost: 0 }] })).toThrow(CostlessWriteError)
    expect(() => mergeCostlessWrite("recipes", oldRecipe, { ...redacted, ingredients: [] })).toThrow(CostlessWriteError)
    expect(() => mergeCostlessWrite("recipes", oldRecipe, { ...redacted, ingredients: [{ id: "l1", ingredientId: "otro", quantity: 0.2, cost: 0 }] })).toThrow(CostlessWriteError)
    expect(() => mergeCostlessWrite("recipes", oldRecipe, { ...redacted, yieldAmount: 8 })).toThrow(CostlessWriteError)
  })
  it("receta nueva: no se crea sin ver costos", () => {
    expect(() => mergeCostlessWrite("recipes", null, oldRecipe)).toThrow(CostlessWriteError)
  })
  it("ingrediente: cambia proveedor y alérgenos; conserva precio, unidad y merma", () => {
    const old = { unit: "kg", supplier: "A", pricing: { purchasePrice: 50, pricePerUnit: 50 }, merma: { enabled: true }, metadata: { updatedAt: "a" } }
    const out = mergeCostlessWrite("ingredients", old, {
      unit: "kg",
      supplier: "B",
      allergens: ["gluten"],
      pricing: { purchasePrice: 0, pricePerUnit: 0 },
      merma: { enabled: false },
      metadata: { updatedAt: "b" },
    })
    expect(out).toEqual({ unit: "kg", supplier: "B", allergens: ["gluten"], pricing: { purchasePrice: 50, pricePerUnit: 50 }, merma: { enabled: true }, metadata: { updatedAt: "b" } })
  })
  it("ingrediente: cambiar el precio o la unidad se rechaza", () => {
    const old = { unit: "kg", pricing: { purchasePrice: 50, pricePerUnit: 50 } }
    expect(() => mergeCostlessWrite("ingredients", old, { unit: "kg", pricing: { purchasePrice: 10, pricePerUnit: 0 } })).toThrow(CostlessWriteError)
    expect(() => mergeCostlessWrite("ingredients", old, { unit: "g", pricing: { purchasePrice: 0 } })).toThrow(CostlessWriteError)
  })
  it("ingrediente nuevo: se crea con su precio (docs/304)", () => {
    const sent = { unit: "kg", pricing: { purchasePrice: 40 } }
    expect(mergeCostlessWrite("ingredients", null, sent)).toEqual(sent)
  })
})

it("redacts channel packaging expenses both in the business and historical ticket", () => {
  expect(redactCostData("businesses", { channelProfile: { channels: [{ packagingCost: 42, pricePercent: 20 }] } })).toEqual({ channelProfile: { channels: [{ packagingCost: 0, pricePercent: 20 }] } })
  expect(redactCostData("sales_imports", { tickets: [{ packagingCost: 15, discount: 10 }] })).toEqual({ tickets: [{ packagingCost: 0, discount: 10 }] })
})
