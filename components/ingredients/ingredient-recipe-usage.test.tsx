import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { IngredientUsageList } from "./ingredient-recipe-usage"

vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key: string) => key }) }))

const usages = [
  { id: "a/1", name: "Salsa", isSubRecipe: true, direct: true },
  { id: "b2", name: "Pasta", isSubRecipe: false, direct: false },
]

describe("ingredient recipe usage UI", () => {
  it("links each recipe to its read-only view within the same business, with direct and subrecipe labels", () => {
    const markup = renderToStaticMarkup(<IngredientUsageList usages={usages} status="ready" businessId="biz 1" />)
    expect(markup).toContain("Salsa")
    expect(markup).toContain("Pasta")
    expect(markup).toContain("ingredient_usage_subrecipe")
    expect(markup).toContain("ingredient_usage_indirect")
    expect(markup).toContain("ingredient_usage_direct")
    expect(markup).toContain("/ficha-tecnica/a%2F1?business=biz%201&amp;mode=view")
    expect(markup).toContain("/ficha-tecnica/b2?business=biz%201&amp;mode=view")
  })

  it("does not leak recipe names or links when the caller lacks recipe permission or data is unavailable", () => {
    for (const status of ["restricted", "unavailable"] as const) {
      const markup = renderToStaticMarkup(<IngredientUsageList usages={usages} status={status} />)
      expect(markup).toContain("ingredient_usage_" + status)
      expect(markup).not.toContain("Salsa")
      expect(markup).not.toContain("Pasta")
      expect(markup).not.toContain("/ficha-tecnica/")
      expect(markup).not.toContain("ingredient_usage_empty")
    }
  })

  it("when correcting usage, edits only direct references and keeps transitive recipes read-only", () => {
    const markup = renderToStaticMarkup(<IngredientUsageList usages={usages} status="ready" businessId="biz" editDirect />)
    expect(markup).toContain("/ficha-tecnica/a%2F1?business=biz&amp;mode=edit")
    expect(markup).toContain("/ficha-tecnica/b2?business=biz&amp;mode=view")
  })

  it("keeps a partial catalog visibly uncertain and does not report a false empty state", () => {
    const partial = renderToStaticMarkup(<IngredientUsageList usages={usages} status="partial" />)
    const empty = renderToStaticMarkup(<IngredientUsageList usages={[]} status="partial" />)
    expect(partial).toContain("ingredient_usage_partial")
    expect(partial).toContain("Salsa")
    expect(empty).not.toContain("ingredient_usage_empty")
  })

  it("reports actual empty data only when ready", () => {
    const markup = renderToStaticMarkup(<IngredientUsageList usages={[]} status="ready" />)
    expect(markup).toContain("ingredient_usage_empty")
  })
})
