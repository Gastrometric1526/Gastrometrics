import { describe, expect, it } from "vitest"
import { summarizeFunnelByCampaign } from "./funnel"

const NOW = new Date("2026-12-31T12:00:00Z")
const acc = (id: string, campaign: string, o: Partial<{ cost: boolean; paying: boolean }> = {}) => ({
  id,
  campaign,
  createdAt: "2026-12-12T10:00:00Z",
  firstIngredientAt: o.cost ? "2026-12-12T10:05:00Z" : null,
  firstCostAt: o.cost ? "2026-12-12T10:10:00Z" : null,
  activeDays: o.paying ? ["2026-12-12", "2026-12-20"] : ["2026-12-12"],
  paying: o.paying ?? false,
  renewed: false,
})

// docs/383: el embudo de /admin por campaña.
describe("embudo por campaña", () => {
  it("una fila por campaña, la más grande primero, con sus etapas", () => {
    const rows = summarizeFunnelByCampaign(
      [acc("1", "google / costeo-dic26", { cost: true }), acc("2", "google / costeo-dic26"), acc("3", "meta / costeo-dic26", { cost: true, paying: true }), acc("4", "(sin campaña)")],
      { now: NOW },
    )
    expect(rows.map((r) => [r.campaign, r.accounts])).toEqual([["google / costeo-dic26", 2], ["meta / costeo-dic26", 1], ["(sin campaña)", 1]])
    const google = rows[0].funnel.rows
    expect(google.find((r) => r.stage === "cost")?.count).toBe(1)
    expect(rows[1].funnel.rows.find((r) => r.stage === "paid")?.count).toBe(1)
  })

  it("«sin campaña» siempre al final si hay campañas con más cuentas o empate", () => {
    const rows = summarizeFunnelByCampaign([acc("1", "(sin campaña)"), acc("2", "google / x")], { now: NOW })
    expect(rows.map((r) => r.campaign)).toEqual(["google / x", "(sin campaña)"])
  })
})
