import { describe, expect, it } from "vitest"
import {
  EMPTY_INVITE_STATE,
  groupOf,
  moduleUsed,
  pickInvite,
  recordResult,
  recordShown,
  referralRewardCopy,
  type InviteContext,
  type InviteState,
  type UsageSnapshot,
} from "@/lib/invites"
import type { FeatureKey } from "@/lib/plans"

const DAY = 86_400_000
const NOW = Date.parse("2026-12-01T15:00:00Z")
const ALL = ["/ingredientes", "/ficha-tecnica", "/mis-recetas", "/inventario", "/menus", "/mep", "/menu-y-compras", "/ventas", "/salon", "/estadisticas", "/equipo"]

function usage(over: Partial<UsageSnapshot> = {}): UsageSnapshot {
  return {
    ingredients: 0, ingredientsWithMerma: 0, ingredientsWithCustomMerma: 0, ingredientsWithAllergens: 0,
    recipes: 0, pricedRecipes: 0, subRecipes: 0,
    inventory: 0, menus: 0, purchaseOrders: 0, salesDays: 0, posSales: 0,
    teamMembers: 0, businesses: 0,
    pdf: { recipe: 0, mep: 0 }, receiptReads: 0,
    visitDays: { __all: 5 },
    ...over,
  }
}

/** Todo lo de los módulos ya usado (para probar funciones, equipo y referidos). */
function usedAll(over: Partial<UsageSnapshot> = {}): UsageSnapshot {
  return usage({
    ingredients: 6, recipes: 4, pricedRecipes: 4, inventory: 1, menus: 1, purchaseOrders: 1, salesDays: 1, posSales: 1, teamMembers: 0,
    pdf: { recipe: 1, mep: 1 }, receiptReads: 1, ingredientsWithMerma: 1, ingredientsWithCustomMerma: 1, ingredientsWithAllergens: 1, subRecipes: 1,
    visitDays: { __all: 5, estadisticas: 2 },
    ...over,
  })
}

function ctx(over: Partial<InviteContext> = {}, features: FeatureKey[] = []): InviteContext {
  return {
    now: NOW, usage: usage(), available: ALL, hasFeature: (f) => features.includes(f), teamSeats: 0, isMember: false,
    activeSeconds: 0, askLastAt: undefined, referralDone: false, referralLastShownAt: undefined,
    ...over,
  }
}

const atTurn = (turn: number): InviteState => ({ ...EMPTY_INVITE_STATE, turn })

describe("moduleUsed: entrar no basta, cuentan los datos", () => {
  it("ingredientes desde 5", () => {
    expect(moduleUsed("ingredientes", usage({ ingredients: 4 }))).toBe(false)
    expect(moduleUsed("ingredientes", usage({ ingredients: 5 }))).toBe(true)
  })
  it("reportes con 2 días distintos de visita", () => {
    expect(moduleUsed("reportes", usage({ visitDays: { __all: 5, estadisticas: 1 } }))).toBe(false)
    expect(moduleUsed("reportes", usage({ visitDays: { __all: 5, estadisticas: 2 } }))).toBe(true)
  })
  it("ficha y recetas con una receta con costo; MEP con su PDF; POS con un cobro", () => {
    expect(moduleUsed("ficha", usage({ recipes: 2 }))).toBe(false)
    expect(moduleUsed("ficha", usage({ pricedRecipes: 1 }))).toBe(true)
    expect(moduleUsed("mep", usage({ menus: 3 }))).toBe(false)
    expect(moduleUsed("mep", usage({ pdf: { recipe: 0, mep: 1 } }))).toBe(true)
    expect(moduleUsed("salon", usage({ salesDays: 2 }))).toBe(false)
    expect(moduleUsed("salon", usage({ posSales: 1 }))).toBe(true)
  })
})

describe("pickInvite: módulos", () => {
  it("el primero sin usar en el orden de uso, aunque ya lo haya abierto", () => {
    const c = pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usage({ ingredients: 8, pricedRecipes: 1, visitDays: { __all: 5, inventario: 3 } }) }))
    expect(c).toEqual({ kind: "module", group: "inventario", href: "/inventario", slug: "inventario", opened: true })
  })
  it("nunca abierto → opened false", () => {
    const c = pickInvite(EMPTY_INVITE_STATE, ctx())
    expect(c).toMatchObject({ kind: "module", slug: "ingredientes", opened: false })
  })
  it("se salta lo que su menú no tiene (plan o permisos)", () => {
    const c = pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usage({ ingredients: 8, pricedRecipes: 1 }), available: ALL.filter((h) => h !== "/inventario") }))
    expect(c).toMatchObject({ kind: "module", slug: "menus" })
  })
  it("Equipo nunca sale como módulo (tiene su propia ventana)", () => {
    const c = pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usedAll(), available: ["/equipo"] }))
    expect(c).toBeNull()
  })
  it("el mismo módulo no se repite antes de 30 días", () => {
    const state: InviteState = { ...EMPTY_INVITE_STATE, shown: { "/ingredientes": NOW - 29 * DAY } }
    expect(pickInvite(state, ctx())).toMatchObject({ slug: "ficha" })
    expect(pickInvite({ ...state, shown: { "/ingredientes": NOW - 31 * DAY } }, ctx())).toMatchObject({ slug: "ingredientes" })
  })
})

describe("pickInvite: funciones dentro de un módulo que ya usa", () => {
  it("merma con 5+ ingredientes y ninguno con merma", () => {
    const c = pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usedAll({ ingredientsWithMerma: 0, ingredientsWithCustomMerma: 0 }) }))
    expect(c).toEqual({ kind: "feature", group: "ingredientes", key: "merma", href: "/ingredientes" })
  })
  it("merma personalizada solo si el plan la incluye", () => {
    const u = usedAll({ ingredientsWithCustomMerma: 0 })
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: u }))).toBeNull()
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: u }, ["merma_custom"]))).toMatchObject({ kind: "feature", key: "merma_custom" })
  })
  it("ticket solo con price_import", () => {
    const u = usedAll({ receiptReads: 0 })
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: u }))).toBeNull()
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: u }, ["price_import"]))).toMatchObject({ key: "price_import" })
  })
  it("subrecetas, alérgenos y PDF de la ficha", () => {
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usedAll({ subRecipes: 0 }) }))).toMatchObject({ key: "subrecipes", group: "ficha" })
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usedAll({ subRecipes: 0, recipes: 2 }) }))).toBeNull()
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usedAll({ ingredientsWithAllergens: 0 }) }))).toMatchObject({ key: "allergens" })
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usedAll({ pdf: { recipe: 0, mep: 1 } }) }))).toMatchObject({ key: "recipe_pdf" })
  })
  it("un módulo sin usar va antes que una función", () => {
    const c = pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usedAll({ menus: 0, subRecipes: 0 }) }))
    expect(c).toMatchObject({ kind: "module", slug: "menus" })
  })
})

describe("pickInvite: ritmo", () => {
  it("una cada 7 días", () => {
    expect(pickInvite({ ...EMPTY_INVITE_STATE, lastShownAt: NOW - 6 * DAY }, ctx())).toBeNull()
    expect(pickInvite({ ...EMPTY_INVITE_STATE, lastShownAt: NOW - 7 * DAY }, ctx())).not.toBeNull()
  })
  it("pausa de 5 días compartida con las preguntas", () => {
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ askLastAt: NOW - 4 * DAY }))).toBeNull()
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ askLastAt: NOW - 6 * DAY }))).not.toBeNull()
  })
  it("a quien entró al menos 3 días distintos", () => {
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usage({ visitDays: { __all: 2 } }) }))).toBeNull()
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: usage({ visitDays: { __all: 3 } }) }))).not.toBeNull()
  })
  it("sin datos de uso (consulta fallida) no sale nada", () => {
    expect(pickInvite(EMPTY_INVITE_STATE, ctx({ usage: null }))).toBeNull()
  })
  it("turnos: módulo → equipo → referidos, saltando la que no toca", () => {
    const c = ctx({ teamSeats: 4, activeSeconds: 4 * 3600 }, ["team"])
    const m = pickInvite(EMPTY_INVITE_STATE, c)!
    expect(m.kind).toBe("module")
    const s1 = recordShown(EMPTY_INVITE_STATE, m, NOW - 8 * DAY)
    expect(pickInvite(s1, c)).toMatchObject({ kind: "team", withPlan: true, seatsLeft: 4 })
    // Sin lugar para equipo, toca referidos.
    expect(pickInvite(s1, { ...c, teamSeats: 0 })).toEqual({ kind: "referral" })
    const s2 = recordShown(s1, { kind: "team", withPlan: true, seatsLeft: 4 }, NOW - 8 * DAY)
    expect(pickInvite(s2, c)).toEqual({ kind: "referral" })
  })
})

describe("pickInvite: equipo", () => {
  const teamCtx = (over: Partial<InviteContext> = {}, features: FeatureKey[] = ["team"]) => ctx({ usage: usedAll(), teamSeats: 1, ...over }, features)
  it("con plan y lugar libre", () => {
    expect(pickInvite(atTurn(1), teamCtx())).toEqual({ kind: "team", withPlan: true, seatsLeft: 1 })
  })
  it("nunca a un invitado ni a quien ya tiene un invitado", () => {
    expect(pickInvite(atTurn(1), teamCtx({ isMember: true }))).toBeNull()
    expect(pickInvite(atTurn(1), teamCtx({ usage: usedAll({ teamMembers: 1 }) }))).toBeNull()
  })
  it("sin Equipo en el plan: solo con 10+ recetas o un negocio", () => {
    expect(pickInvite(atTurn(1), teamCtx({ teamSeats: 0, usage: usedAll({ recipes: 9 }) }, []))).toBeNull()
    expect(pickInvite(atTurn(1), teamCtx({ teamSeats: 0, usage: usedAll({ recipes: 10 }) }, []))).toEqual({ kind: "team", withPlan: false })
    expect(pickInvite(atTurn(1), teamCtx({ teamSeats: 0, usage: usedAll({ businesses: 1 }) }, []))).toEqual({ kind: "team", withPlan: false })
  })
  it("plan que bajó a Foodie con un invitado ya creado: no sale", () => {
    expect(pickInvite(atTurn(1), teamCtx({ teamSeats: 0, usage: usedAll({ recipes: 20, teamMembers: 1 }) }, []))).toBeNull()
  })
  it("como mucho 2 veces sin plan y 3 con plan, una cada 30 días", () => {
    const old = NOW - 40 * DAY
    expect(pickInvite({ ...atTurn(1), counts: { team_upsell: 2 }, shown: { team_upsell: old } }, teamCtx({ teamSeats: 0, usage: usedAll({ recipes: 10 }) }, []))).toBeNull()
    expect(pickInvite({ ...atTurn(1), counts: { team_plan: 2 }, shown: { team_plan: old } }, teamCtx())).toMatchObject({ kind: "team" })
    expect(pickInvite({ ...atTurn(1), counts: { team_plan: 3 }, shown: { team_plan: old } }, teamCtx())).toBeNull()
    expect(pickInvite({ ...atTurn(1), counts: { team_plan: 1 }, shown: { team_plan: NOW - 20 * DAY } }, teamCtx())).toBeNull()
  })
})

describe("pickInvite: referidos", () => {
  const refCtx = (over: Partial<InviteContext> = {}) => ctx({ usage: usedAll(), activeSeconds: 3 * 3600, ...over })
  it("desde 3 horas de uso real", () => {
    expect(pickInvite(atTurn(2), refCtx({ activeSeconds: 3 * 3600 - 1 }))).toBeNull()
    expect(pickInvite(atTurn(2), refCtx())).toEqual({ kind: "referral" })
  })
  it("no vuelve si ya invitó (también desde la calificación) ni después de 3 veces", () => {
    expect(pickInvite(atTurn(2), refCtx({ referralDone: true }))).toBeNull()
    expect(pickInvite({ ...atTurn(2), counts: { referral: 3 } }, refCtx())).toBeNull()
  })
  it("30 días entre una y otra, también con la ventana vieja", () => {
    expect(pickInvite(atTurn(2), refCtx({ referralLastShownAt: NOW - 20 * DAY }))).toBeNull()
    expect(pickInvite(atTurn(2), refCtx({ referralLastShownAt: NOW - 31 * DAY }))).toEqual({ kind: "referral" })
  })
  it("los invitados del equipo también pueden recibirla", () => {
    expect(pickInvite(atTurn(2), refCtx({ isMember: true }))).toEqual({ kind: "referral" })
  })
})

describe("dejar de verlas", () => {
  const merma = { kind: "feature", group: "ingredientes", key: "merma", href: "/ingredientes" } as const
  it("3 «Ahora no» en el mismo módulo lo apagan, con sus funciones", () => {
    let s = EMPTY_INVITE_STATE
    s = recordResult(s, { kind: "module", group: "ingredientes", href: "/ingredientes", slug: "ingredientes", opened: false }, "later")
    s = recordResult(s, merma, "later")
    expect(s.off).not.toContain("ingredientes")
    s = recordResult(s, merma, "later")
    expect(s.off).toContain("ingredientes")
    expect(pickInvite(s, ctx({ usage: usedAll({ ingredientsWithMerma: 0, ingredientsWithCustomMerma: 0 }) }))).toBeNull()
  })
  it("abrirla reinicia la cuenta", () => {
    let s = recordResult(EMPTY_INVITE_STATE, merma, "later")
    s = recordResult(s, merma, "later")
    s = recordResult(s, merma, "opened")
    s = recordResult(s, merma, "later")
    expect(s.off).not.toContain("ingredientes")
  })
  it("«No mostrar más» apaga al instante; equipo y referidos por su cuenta", () => {
    expect(recordResult(EMPTY_INVITE_STATE, merma, "never").off).toEqual(["ingredientes"])
    expect(groupOf({ kind: "team", withPlan: false })).toBe("equipo")
    expect(groupOf({ kind: "referral" })).toBe("referidos")
    const off = recordResult(EMPTY_INVITE_STATE, { kind: "referral" }, "never")
    expect(pickInvite({ ...off, turn: 2 }, ctx({ usage: usedAll(), activeSeconds: 4 * 3600 }))).toBeNull()
  })
  it("el interruptor de Configuración las apaga todas", () => {
    expect(pickInvite({ ...EMPTY_INVITE_STATE, allOff: true }, ctx())).toBeNull()
  })
})

describe("referralRewardCopy: el texto según lo que gana", () => {
  it("regalo, saldo a favor o nada", () => {
    expect(referralRewardCopy({ kind: "grant", planSlug: "chef-ejecutivo", expiresAt: "" })).toBe("gift")
    expect(referralRewardCopy({ kind: "extend", planSlug: "chef-ejecutivo", expiresAt: "" })).toBe("gift")
    expect(referralRewardCopy({ kind: "bank", days: 30 })).toBe("gift")
    expect(referralRewardCopy({ kind: "stripe_credit", amountCents: 1000, planSlug: "sous-chef" })).toBe("credit")
    expect(referralRewardCopy({ kind: "none", reason: "permanent_plan" })).toBe("none")
  })
})
