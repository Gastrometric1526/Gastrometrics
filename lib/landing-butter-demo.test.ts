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

  it("a $16 por kg las galletas y el croissant quedan cortos y su precio de venta sube al sugerido (docs/162)", () => {
    const [brownie, cookies, croissant] = butterDemo(16)
    expect(brownie).toMatchObject({ cost: 0.75, price: 2.5, foodCostPercent: 30, margin: 1.75, suggested: 2.5, short: false })
    // El precio sube y el food cost y el margen se calculan con el precio nuevo, como en la Ficha.
    expect(cookies).toMatchObject({ cost: 0.36, basePrice: 1, price: 1.5, foodCostPercent: 24, margin: 1.14, suggested: 1.5, short: true })
    expect(croissant).toMatchObject({ cost: 0.68, basePrice: 2, price: 2.5, foodCostPercent: 27.2, margin: 1.82, suggested: 2.5, short: true })
  })

  it("si la mantequilla baja, el precio de venta se queda (el precio solo sube)", () => {
    for (const r of butterDemo(4)) expect(r.price).toBe(r.basePrice)
  })

})
