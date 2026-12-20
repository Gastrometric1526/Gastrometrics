import { describe, expect, it } from "vitest"
import { activityLevel, channelOf, computePulse, contactSuggestions, type PulseAccount, type PulseEvent } from "./pulse"

const NOW = Date.parse("2026-12-20T18:00:00Z")
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString()
const account = (id: string, p: Partial<PulseAccount> = {}): PulseAccount => ({
  id, email: `${id}@x.test`, name: null, createdAt: ago(80), internal: false, country: "HN", businessType: null, plan: "foodie", planExpiresAt: null,
  paying: false, channel: "unknown", ingredients: 0, recipes: 0, firstIngredientAt: null, firstCostAt: null, rating: null, has: [], ...p,
})
const work = (userId: string, ...days: number[]): PulseEvent[] => days.map((d) => ({ userId, module: "recetas", action: "created", at: ago(d) }))

describe("niveles de actividad", () => {
  it("separa abrir una pantalla, usar algo y trabajar", () => {
    expect(activityLevel("recetas", "entered")).toBe("visit")
    expect(activityLevel("pdf", "exported")).toBe("interaction")
    expect(activityLevel("ingredientes", "imported")).toBe("work")
    expect(activityLevel("plan", "plan_changed")).toBeNull()
    expect(activityLevel("recetas", "price_raised")).toBeNull()
  })
})

describe("canales", () => {
  it("agrupa las IA y separa lo pagado de lo orgánico", () => {
    expect(channelOf({ source: "chatgpt.com" })).toBe("chatgpt")
    expect(channelOf({ source: "google", medium: "cpc" })).toBe("google_ads")
    expect(channelOf({ source: "google", medium: "organic" })).toBe("google")
    expect(channelOf({ source: "instagram", medium: "bio" })).toBe("instagram")
    expect(channelOf({ source: "ig", medium: "paid_social" })).toBe("meta_ads")
    expect(channelOf(null)).toBe("unknown")
    expect(channelOf({ source: "google" }, true)).toBe("referral")
  })
})

describe("pulso", () => {
  const accounts = [
    account("recurrente", { firstCostAt: ago(70), firstIngredientAt: ago(70), recipes: 29, rating: 9, plan: "chef-ejecutivo", planExpiresAt: ago(-3), has: ["ingredients", "recipes", "menus"] }),
    account("operativa", { firstCostAt: ago(20), firstIngredientAt: ago(21), createdAt: ago(25), channel: "chatgpt", has: ["ingredients", "recipes"] }),
    account("riesgo", { firstCostAt: ago(70), has: ["ingredients", "recipes"] }),
    account("empezando", { createdAt: ago(5), firstIngredientAt: ago(5), has: ["ingredients"] }),
    account("mirando", { createdAt: ago(3) }),
    account("dormida"),
    account("equipo", { internal: true, firstCostAt: ago(1) }),
  ]
  const events = [
    ...work("recurrente", 1, 2, 9, 10, 40),
    ...work("operativa", 3, 6),
    ...work("riesgo", 20, 41, 42),
    ...work("empezando", 5),
    ...work("equipo", 1, 2, 3),
    { userId: "mirando", module: "recetas", action: "entered", at: ago(2) },
    { userId: "borrada", module: "recetas", action: "created", at: ago(1) },
  ]
  const p = computePulse({ accounts, unconfirmed: 2, events, now: NOW })

  it("cuenta registros, confirmadas y externas por separado", () => {
    expect([p.registered, p.unconfirmed, p.confirmed, p.internal, p.external]).toEqual([9, 2, 7, 1, 6])
  })
  it("«trabajó» no cuenta visitas, cuentas borradas ni al equipo, y trae el período anterior", () => {
    expect(p.worked.ids.sort()).toEqual(["empezando", "operativa", "recurrente", "riesgo"])
    expect(p.worked.previous).toBe(2) // recurrente y riesgo, hace 30 a 60 días
    expect(p.workedSeveralDays.value).toBe(2)
    expect(p.levels).toEqual({ visit: 5, interaction: 4, work: 4 })
  })
  it("clasifica cada cuenta una sola vez", () => {
    const by = Object.fromEntries(p.health.map((h) => [h.state, h.ids]))
    expect(by).toEqual({ recurring: ["recurrente"], operating: ["operativa"], activated: [], onboarding: ["empezando"], explorer: ["mirando"], at_risk: ["riesgo"], inactive: ["dormida"] })
    expect(p.accounts.find((a) => a.id === "recurrente")?.ambassador).toBe(true)
  })
  it("promociones por vencer, altas y activaciones del período", () => {
    expect(p.promoEnding.ids).toEqual(["recurrente"])
    expect(p.newAccounts.value).toBe(3)
    expect(p.activatedNew.ids).toEqual(["operativa"])
  })
  it("mide cada módulo solo entre quienes lo tienen en su plan", () => {
    const menus = p.chain.find((c) => c.step === "menus")!
    expect(menus).toEqual({ step: "menus", withAccess: 1, using: 1, fromPrevious: { of: 1, moved: 1 } })
    expect(p.chain.find((c) => c.step === "recipes")).toEqual({ step: "recipes", withAccess: 6, using: 3, fromPrevious: { of: 4, moved: 3 } })
  })
  it("los canales llevan registro, activación y tiempo; «sin dato» va al final", () => {
    expect(p.channels.map((c) => c.channel)).toEqual(["chatgpt", "unknown"])
    expect(p.channels[0]).toMatchObject({ signed: 1, activated: 1, medianHours: 120 })
  })
  it("los filtros reducen todo a la vez", () => {
    const f = computePulse({ accounts, unconfirmed: 2, events, now: NOW }, { channel: "chatgpt" })
    expect([f.external, f.worked.value, f.accounts.length]).toEqual([1, 1, 1])
  })
  it("sugiere a quién escribir, primero lo que vence", () => {
    expect(contactSuggestions(p.accounts, NOW).map((c) => [c.account.id, c.reason])).toEqual([["recurrente", "promo_ending"], ["riesgo", "at_risk"], ["empezando", "stuck"]])
  })
})
