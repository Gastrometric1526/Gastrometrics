import { describe, expect, it } from "vitest"
import { PLAN_COMPARISON } from "./plan-comparison"
import { getBusinessCreationLimit, plans } from "./plans"

const row = (id: string) => PLAN_COMPARISON.flatMap((g) => g.rows).find((r) => r.id === id)!
const bySlug = (slug: string) => plans.find((p) => p.slug === slug)!

// La tabla dice lo mismo que lib/plans.ts (docs/403): nunca promete una función que el plan no tiene.
describe("tabla para comparar planes", () => {
  it("las funciones de pago salen desde el plan que las desbloquea", () => {
    expect(row("orders").value(bySlug("foodie"))).toBe(false)
    expect(row("orders").value(bySlug("home-cook"))).toBe(true)
    expect(row("inventory").value(bySlug("home-cook"))).toBe(false)
    expect(row("inventory").value(bySlug("chef-de-partie"))).toBe(true)
    expect(row("menus").value(bySlug("chef-de-partie"))).toBe(true)
    // docs/457: ventas y cotizaciones desde Home Cook; POS Express en Chef de Partie; el profesional, Sous Chef.
    expect(row("manual_sales").value(bySlug("home-cook"))).toBe(true)
    expect(row("quotes").value(bySlug("home-cook"))).toBe(true)
    expect(row("pos").value(bySlug("home-cook"))).toBe(false)
    expect(row("pos").value(bySlug("chef-de-partie"))).toBe(true)
    expect(row("pos_pro").value(bySlug("chef-de-partie"))).toBe(false)
    expect(row("pos_pro").value(bySlug("sous-chef"))).toBe(true)
    expect(plans.map(p=>row("live_service").value(p))).toEqual([false,false,false,true,true])
    expect(row("finance").value(bySlug("sous-chef"))).toBe(true)
  })

  it("nuevas herramientas respetan las funciones existentes", () => {
    expect(plans.map((p) => row("ingredient_usage").value(p))).toEqual([true, true, true, true, true])
    for (const id of ["count_sheet", "service_card", "report_pdf"]) {
      expect(plans.map((p) => row(id).value(p))).toEqual([false, false, true, true, true])
    }
  })

  it("PDFs de marca exclusiva desde Sous Chef", () => {
    expect(plans.map((p) => row("pdf_branding").value(p))).toEqual([false, false, false, true, true])
  })

  it("Ficha Técnica, importar y merma por categoría están en todos los planes, también el gratis", () => {
    for (const plan of plans) {
      expect(row("recipe_sheets").value(plan)).toBe(true)
      expect(row("import").value(plan)).toBe(true)
      expect(row("waste_category").value(plan)).toBe(true)
    }
  })

  it("negocios y usuarios son los topes de cada plan", () => {
    expect(plans.map((p) => row("businesses").value(p))).toEqual(plans.map((p) => getBusinessCreationLimit(p)))
    expect(plans.map((p) => row("users").value(p))).toEqual(plans.map((p) => p.maxUsers))
  })

  it("una fila marcada «en todos» no es una función de pago de ningún plan", () => {
    const paid = new Set(plans.flatMap((p) => p.unlockedFeatures))
    expect(paid.has("recipes")).toBe(false)
    expect(paid.has("ingredients")).toBe(false)
  })
})
