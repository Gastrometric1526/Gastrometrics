import { describe, expect, it } from "vitest"
import { packageOf, presentationText } from "./presentation-label"

describe("presentación con contenido neto (docs/323)", () => {
  const ings = [{ id: "a", name: "Leche de coco", unit: "mililitros", originalNetContent: 500, pricing: { netContent: 450 } }] as never[]
  it("usa el contenido físico del envase, no el aprovechable", () => {
    expect(packageOf({ ingredientId: "a" }, ings)).toEqual({ content: 500, unit: "mililitros" })
  })
  it("«3 latas de 500 ml» en cada idioma", () => {
    const pkg = { content: 500, unit: "mililitros" }
    expect(presentationText(3, "Lata", pkg, "es")).toBe("3 latas de 500 ml")
    expect(presentationText(1, "Lata", pkg, "es")).toBe("1 lata de 500 ml")
    expect(presentationText(null, "Lata", pkg, "es")).toBe("Lata de 500 ml")
    expect(presentationText(3, "Lata", null, "es")).toBe("3 latas")
    expect(presentationText(2, "Saco", { content: 25, unit: "kilogramos" }, "es")).toBe("2 sacos de 25 kg")
  })
  it("busca por nombre si la línea no tiene ingrediente", () => {
    expect(packageOf({ name: "leche de coco " }, ings)?.content).toBe(500)
  })
})

describe("contenido del envase legible (docs/421)", () => {
  it("1000.0000001 g se lee 1 kg y 1500 ml, 1.5 L", async () => {
    const { packageContentLabel } = await import("./presentation-label")
    expect(packageContentLabel({ content: 1000.0000001, unit: "gramos" })).toBe("1 kg")
    expect(packageContentLabel({ content: 1500, unit: "mililitros" })).toBe("1.5 L")
    expect(packageContentLabel({ content: 500, unit: "gramos" })).toBe("500 g")
    expect(packageContentLabel({ content: 2.0000001, unit: "kilogramos" })).toBe("2 kg")
    expect(packageContentLabel({ content: 12, unit: "unidad" })).toBe("12 un")
  })
})
