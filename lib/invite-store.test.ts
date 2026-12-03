import { describe, expect, it } from "vitest"
import { loadInviteState, mergeInvitesOff, parseInviteState, saveInviteState } from "@/lib/invite-store"
import { summarizeUsage, type UsageRows } from "@/lib/invite-usage"
import { EMPTY_INVITE_STATE } from "@/lib/invites"

describe("estado de las invitaciones", () => {
  it("lo dañado vuelve al estado vacío; lo bueno se conserva", () => {
    expect(parseInviteState("{no es json")).toEqual(EMPTY_INVITE_STATE)
    expect(parseInviteState(null)).toEqual(EMPTY_INVITE_STATE)
    const s = parseInviteState(JSON.stringify({ lastShownAt: 5, turn: 2, shown: { a: 1, b: "x" }, off: ["equipo", 3], allOff: true }))
    expect(s).toMatchObject({ lastShownAt: 5, turn: 2, shown: { a: 1 }, off: ["equipo"], allOff: true })
  })

  it("lo apagado en otro aparato gana solo si es más reciente", () => {
    const local = { ...EMPTY_INVITE_STATE, off: ["ingredientes"], offAt: 100 }
    expect(mergeInvitesOff(local, { off: ["equipo"], allOff: false, at: 200 })).toMatchObject({ off: ["equipo"], allOff: false, offAt: 200 })
    expect(mergeInvitesOff(local, { off: [], allOff: true, at: 200 }).allOff).toBe(true)
    // Volvió a encender aquí (más reciente): lo viejo de la cuenta no lo apaga otra vez.
    expect(mergeInvitesOff({ ...EMPTY_INVITE_STATE, offAt: 300 }, { off: ["equipo"], allOff: true, at: 200 })).toMatchObject({ off: [], allOff: false })
    expect(mergeInvitesOff(local, undefined)).toBe(local)
  })

  it("guarda y vuelve a leer por cuenta", () => {
    saveInviteState("u1", { ...EMPTY_INVITE_STATE, turn: 1, off: ["referidos"] })
    expect(loadInviteState("u1")).toMatchObject({ turn: 1, off: ["referidos"] })
    expect(loadInviteState("u2")).toEqual(EMPTY_INVITE_STATE)
  })
})

describe("summarizeUsage: el uso sale de los datos", () => {
  const rows = (over: Partial<UsageRows> = {}): UsageRows => ({
    ingredients: [],
    recipes: [],
    counts: { inventory: 0, menus: 0, purchaseOrders: 0, salesDays: 0, posSales: 0, teamMembers: 0, businesses: 0, receiptReads: 0 },
    pdfKinds: [],
    visits: [],
    ...over,
  })

  it("merma, merma personalizada y alérgenos", () => {
    const u = summarizeUsage(rows({
      ingredients: [
        { merma: { enabled: true, useGlobal: true }, allergens: ["gluten"] },
        { merma: { enabled: true, useGlobal: false }, allergens: [] },
        { merma: { enabled: false, useGlobal: false }, allergens: null },
        { merma: null, allergens: null },
      ],
    }))
    expect(u).toMatchObject({ ingredients: 4, ingredientsWithMerma: 2, ingredientsWithCustomMerma: 1, ingredientsWithAllergens: 1 })
  })

  it("recetas con costo y subrecetas por separado", () => {
    const u = summarizeUsage(rows({
      recipes: [
        { is_sub_recipe: false, classification: "Plato fuerte", total: 12.5 },
        { is_sub_recipe: false, classification: "Postre", total: 0 },
        { is_sub_recipe: true, classification: "Plato fuerte", total: 3 },
      ],
    }))
    expect(u).toMatchObject({ recipes: 2, pricedRecipes: 1, subRecipes: 1 })
  })

  it("días distintos de visita por módulo y en total", () => {
    const u = summarizeUsage(rows({
      visits: [
        { module: "estadisticas", created_at: "2026-11-20T15:00:00" },
        { module: "estadisticas", created_at: "2026-11-20T18:00:00" },
        { module: "inventario", created_at: "2026-11-21T15:00:00" },
      ],
      pdfKinds: ["recipe", "mep", "recipe"],
    }))
    expect(u.visitDays).toEqual({ __all: 2, estadisticas: 1, inventario: 1 })
    expect(u.pdf).toEqual({ recipe: 2, mep: 1 })
  })
})
