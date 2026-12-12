/**
 * Artículos de rentabilidad de /recursos (docs/419). Cada ejemplo del texto se calculó a mano;
 * aquí se rehace con las MISMAS funciones que usa la app, para que un artículo nunca enseñe
 * otra fórmula. Los ejemplos están en dólares (en.ts); los demás idiomas usan los mismos
 * números multiplicados por un factor (es ×25, da ×10, pt y zh ×5, fr ×1), y las cuentas
 * lineales no cambian. Abajo se revisan también las cifras escritas en cada idioma.
 */
import { describe, expect, it } from "vitest"
import allTranslations from "@/lib/i18n/all-translations"
import { breakEven } from "@/lib/break-even"
import { coverCommission, foodCostBasePrice } from "@/lib/food-cost-pricing"
import { roundSalePrice } from "@/lib/price-rounding"
import { buildSimplifiedPnL, classifyMenuEngineering, menuEngineeringThresholds, type DishPerformance } from "@/lib/sales-analytics"
import { getResourceArticle, resourceArticles } from "@/lib/resource-articles"
import type { TranslationKey } from "@/lib/i18n/translations"

const NEW_SLUGS = [
  "como-hacer-rentable-un-restaurante",
  "como-saber-que-platos-dejan-mas-ganancia",
  "como-calcular-punto-de-equilibrio-restaurante",
  "como-administrar-un-negocio-de-comida-desde-casa",
  "como-controlar-los-gastos-de-un-restaurante",
  "como-calcular-el-costo-de-un-pastel",
]

const dish = (name: string, qty: number, price: number, cost: number): DishPerformance => ({
  recipeId: name,
  name,
  quantitySold: qty,
  revenue: qty * price,
  theoreticalCost: qty * cost,
  contributionMargin: qty * (price - cost),
  contributionMarginPercent: ((price - cost) / price) * 100,
  unitPrice: price,
  unitCost: cost,
  linked: true,
})

describe("artículos de rentabilidad (docs/419)", () => {
  it("los 6 artículos existen, sin repetir slug, y cada uno enlaza a su función", () => {
    const slugs = resourceArticles.map((a) => a.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const slug of NEW_SLUGS) expect(getResourceArticle(slug)?.relatedFeatureSlug, slug).toBeTruthy()
  })

  it("todos sus textos existen en los 6 idiomas", () => {
    for (const slug of NEW_SLUGS) {
      const a = getResourceArticle(slug)!
      const keys: TranslationKey[] = [a.titleKey, a.taglineKey, a.metaDescriptionKey, a.introKey, a.ctaHeadingKey, a.ctaBodyKey, ...a.sections.flatMap((s) => [s.headingKey, s.bodyKey])]
      if (a.screen) keys.push(a.screen.altKey, a.screen.captionKey)
      for (const [lang, dict] of Object.entries(allTranslations)) {
        for (const key of keys) expect((dict as Record<string, string>)[key], `${lang}: ${key}`).toBeTruthy()
      }
    }
  })

  it("el cierre de cada artículo dice desde qué plan está la función (docs/257)", () => {
    for (const slug of NEW_SLUGS) {
      const a = getResourceArticle(slug)!
      for (const [lang, dict] of Object.entries(allTranslations)) {
        const body = (dict as Record<string, string>)[a.ctaBodyKey]
        expect(/Foodie|Home Cook|Chef de Partie|Sous Chef|Chef Ejecutivo/.test(body), `${lang}: ${slug}`).toBe(true)
      }
    }
  })

  it("rentable: la utilidad del mes sale de buildSimplifiedPnL", () => {
    const cogs = 3000 + 6500 - 3100
    expect(cogs).toBe(6400)
    const pnl = buildSimplifiedPnL({
      revenue: 20000,
      cogs,
      commission: 600,
      expenses: { laborCosts: 6000, rent: 2500, utilities: 900, operationalCosts: 600, marketing: 300, otherExpenses: 300 } as never,
      periodStart: null,
      periodEnd: null,
    })
    expect(pnl.netProfit).toBe(2400)
    expect(pnl.netProfitPercent).toBe(12)
    expect((cogs / 20000) * 100).toBe(32)
  })

  it("platos: Menu Engineering de Kasavana y Smith con los 4 platos del ejemplo", () => {
    const dishes = [dish("hamburguesa", 250, 9, 3), dish("pasta", 150, 11, 3), dish("filete", 100, 22, 10), dish("ensalada", 100, 6, 3)]
    const t = menuEngineeringThresholds(dishes)
    expect(t.popularityThreshold).toBeCloseTo(105, 9)
    expect(t.averageUnitMargin).toBeCloseTo(7, 9)
    const byName = Object.fromEntries(classifyMenuEngineering(dishes).map((d) => [d.name, d.classification]))
    expect(byName).toEqual({ hamburguesa: "vaca", pasta: "estrella", filete: "puzzle", ensalada: "perro" })
  })

  it("equilibrio: platos y venta neta salen de breakEven", () => {
    const fixedCosts = 2500 + 5500 + 1000
    const net = 13.8 / 1.15
    expect(net).toBeCloseTo(12, 9)
    const r = breakEven({ fixedCosts, contributionPerUnit: 12 - 0.4 - 3.6, netPricePerUnit: 12, unitsPerCover: 1.5 })!
    expect(r.units).toBeCloseTo(1125, 9)
    expect(r.netRevenue).toBeCloseTo(13500, 9)
    expect(r.covers).toBeCloseTo(750, 9)
    const higher = breakEven({ fixedCosts, contributionPerUnit: 12 - 0.4 - 4.2, netPricePerUnit: 12 })!
    expect(Math.ceil(higher.units)).toBe(1217)
    expect(breakEven({ fixedCosts, contributionPerUnit: 0, netPricePerUnit: 12 })).toBeNull()
  })

  it("casa: precio de la docena con Food Cost %, redondeo por moneda y comisión", () => {
    // Costo de la docena en cada moneda: USD/EUR 4, BRL/CNY 20, DKK 40, HNL 100.
    const cases: [string, number, number, number][] = [
      ["USD", 4, 11.5, 14.5],
      ["EUR", 4, 11.5, 14.5],
      ["BRL", 20, 57.5, 71.5],
      ["CNY", 20, 58, 72],
      ["DKK", 40, 115, 145],
      ["HNL", 100, 290, 360],
    ]
    for (const [currency, cost, price, appPrice] of cases) {
      const base = foodCostBasePrice(cost, 35, 0)
      expect(roundSalePrice(base, currency), currency).toBe(price)
      expect(roundSalePrice(coverCommission(base, 20, 0), currency), currency).toBe(appPrice)
    }
  })

  it("gastos: costo real con el inventario y varianza contra el teórico", () => {
    const real = 3000 + 7200 - 3600
    expect(real).toBe(6600)
    expect((real / 20000) * 100 - (6000 / 20000) * 100).toBeCloseTo(3, 9)
  })

  it("pastel: costo por gramo, merma de la fresa, empaque y precio", () => {
    const lines = [(1.5 / 1000) * 300, (1.2 / 1000) * 300, (4 / 500) * 200, (6 / 30) * 4, (5 / 250) * 60, (1.2 / 1000) * 250, ((4 / 1000) * 250) / 0.8, 1.24]
    const total = lines.reduce((s, x) => s + x, 0)
    expect(total).toBeCloseTo(7.2, 9)
    expect(total / 12).toBeCloseTo(0.6, 9)
    expect(roundSalePrice(foodCostBasePrice(total, 30, 0), "USD")).toBe(24)
    expect(roundSalePrice(foodCostBasePrice(total * 25, 30, 0), "HNL")).toBe(600)
  })

  // Las cifras finales que se escriben en cada idioma (el factor de su moneda × el resultado).
  it("cada idioma escribe los resultados de su moneda", () => {
    const expected: Record<string, Record<string, string[]>> = {
      es: { resource_rentable_section3_body: ["L 60 000"], resource_platos_section3_body: ["L 175"], resource_equilibrio_section3_body: ["1125", "L 337 500", "1217"], resource_casa_section3_body: ["L 290", "L 360"], resource_gastos_section3_body: ["L 165 000", "L 15 000"], resource_pastel_section3_body: ["L 180", "L 15."] },
      en: { resource_rentable_section3_body: ["$2,400"], resource_platos_section3_body: ["$7."], resource_equilibrio_section3_body: ["1,125", "$13,500", "1,217"], resource_casa_section3_body: ["$11.50", "$14.50"], resource_gastos_section3_body: ["$6,600", "$600"], resource_pastel_section3_body: ["$7.20", "$0.60"] },
      fr: { resource_rentable_section3_body: ["2400 €"], resource_platos_section3_body: ["7 €"], resource_equilibrio_section3_body: ["1125", "13 500 €", "1217"], resource_casa_section3_body: ["11.50 €", "14.50 €"], resource_gastos_section3_body: ["6600 €", "600 €"], resource_pastel_section3_body: ["7.20 €", "0.60 €"] },
      pt: { resource_rentable_section3_body: ["R$ 12 000"], resource_platos_section3_body: ["R$ 35"], resource_equilibrio_section3_body: ["1125", "R$ 67 500", "1217"], resource_casa_section3_body: ["R$ 57.50", "R$ 71.50"], resource_gastos_section3_body: ["R$ 33 000", "R$ 3000"], resource_pastel_section3_body: ["R$ 36", "R$ 3."] },
      da: { resource_rentable_section3_body: ["24 000 kr."], resource_platos_section3_body: ["70 kr."], resource_equilibrio_section3_body: ["1125", "135 000 kr.", "1217"], resource_casa_section3_body: ["115 kr.", "145 kr."], resource_gastos_section3_body: ["66 000 kr.", "6000 kr."], resource_pastel_section3_body: ["72 kr.", "6 kr."] },
      zh: { resource_rentable_section3_body: ["12,000 元"], resource_platos_section3_body: ["35 元"], resource_equilibrio_section3_body: ["1,125", "67,500 元", "1,217"], resource_casa_section3_body: ["58 元", "72 元"], resource_gastos_section3_body: ["33,000 元", "3,000 元"], resource_pastel_section3_body: ["36 元", "3 元"] },
    }
    for (const [lang, keys] of Object.entries(expected)) {
      const dict = (allTranslations as Record<string, Record<string, string>>)[lang]
      for (const [key, parts] of Object.entries(keys)) for (const part of parts) expect(dict[key], `${lang}: ${key} → ${part}`).toContain(part)
    }
  })
})
