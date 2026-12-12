import { describe, expect, it } from "vitest"
import { butterDemo } from "./landing-butter-demo"

// Calculado a mano (docs/402): costo = otros + gramos ÷ 1000 × precio por kg; sugerido = costo ÷ 30 %,
// redondeado hacia arriba al escalón de USD (0.50); corto si el sugerido supera el precio.
describe("demo de la mantequilla de la portada", () => {
  it("a $8 por kg ningún precio queda corto", () => {
    const [brownie, cookies, croissant] = butterDemo(8)
    expect(brownie).toMatchObject({ cost: 0.55, foodCostPercent: 22, margin: 1.95, suggested: 2, short: false })
    expect(cookies).toMatchObject({ cost: 0.24, foodCostPercent: 24, margin: 0.76, suggested: 1, short: false })
    expect(croissant).toMatchObject({ cost: 0.44, foodCostPercent: 22, margin: 1.56, suggested: 1.5, short: false })
  })

  it("a $16 por kg las galletas y el croissant quedan cortos y el sugerido sube", () => {
    const [brownie, cookies, croissant] = butterDemo(16)
    expect(brownie).toMatchObject({ cost: 0.75, foodCostPercent: 30, suggested: 2.5, short: false })
    expect(cookies).toMatchObject({ cost: 0.36, foodCostPercent: 36, margin: 0.64, suggested: 1.5, short: true })
    expect(croissant).toMatchObject({ cost: 0.68, foodCostPercent: 34, suggested: 2.5, short: true })
  })
})
