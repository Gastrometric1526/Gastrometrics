import { describe, expect, it } from "vitest"
import { ingredientsMissingPrice } from "./ingredient-completeness"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"

const ing = (name: string, pricePerUnit: number, category = "OTROS") => ({ id: name, name, category, pricing: { pricePerUnit } })

describe("ingredientes sin datos: se avisan siempre (docs/421)", () => {
  it("cuenta los que no tienen precio", () => {
    const list = [ing("Harina", 0.02), ing("Vainilla", 0), ing("Sal", NaN)]
    expect(ingredientsMissingPrice(list).map((i) => i.name)).toEqual(["Vainilla", "Sal"])
  })
  it("no cuenta las filas de subrecetas", () => {
    expect(ingredientsMissingPrice([ing("Salsa base", 0, SUBRECIPE_CLASSIFICATION)] as never)).toEqual([])
  })
  it("sin precio guardado también cuenta", () => {
    expect(ingredientsMissingPrice([{ id: "x", name: "Ajo", category: "OTROS" }] as never)).toHaveLength(1)
  })
})
