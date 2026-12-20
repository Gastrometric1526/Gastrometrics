import { describe, it, expect } from "vitest"
import { founderDecision, founderHoldsSeat, founderStatus, revokedFounderGrant, FOUNDER_PROGRAM, founderPriceCents, founderDiscountEligible, founderReprice } from "./founder-program"

const base = {
  accountCreatedAt: "2026-10-12T10:00:00-06:00",
  ordinal: 30,
  now: new Date("2026-10-12T10:02:00-06:00").getTime(),
  alreadyGranted: false,
  currentPlanSlug: "foodie",
  hasStripeSubscription: false,
}

describe("founderDecision (100 cocinas fundadoras)", () => {
  it("da Chef Ejecutivo por 30 días a una cuenta nueva dentro de las 100", () => {
    const d = founderDecision(base)
    expect(d.action).toBe("grant")
    if (d.action === "grant") expect(new Date(d.expiresAt).getTime() - base.now).toBe(30 * 86_400_000)
  })

  it("espera el minuto desde la creación de la cuenta", () => {
    const d = founderDecision({ ...base, now: new Date("2026-10-12T10:00:20-06:00").getTime() })
    expect(d).toEqual({ action: "wait", waitMs: 40_000 })
  })

  it("la cuenta 100 lo recibe y la 101 no", () => {
    expect(founderDecision({ ...base, ordinal: 100 }).action).toBe("grant")
    expect(founderDecision({ ...base, ordinal: 101 })).toEqual({ action: "skip", reason: "over_limit" })
  })

  it("las cuentas de antes del programa cuentan, pero no lo reciben", () => {
    expect(founderDecision({ ...base, accountCreatedAt: "2026-10-01T10:00:00-06:00" })).toEqual({ action: "skip", reason: "before_program" })
  })

  it("una sola vez por cuenta", () => {
    expect(founderDecision({ ...base, alreadyGranted: true })).toEqual({ action: "skip", reason: "already_granted" })
  })

  it("no toca a quien ya tiene un plan pagado", () => {
    expect(founderDecision({ ...base, currentPlanSlug: "sous-chef" })).toEqual({ action: "skip", reason: "has_paid_plan" })
    expect(founderDecision({ ...base, hasStripeSubscription: true })).toEqual({ action: "skip", reason: "has_paid_plan" })
  })

  it("el plan es Chef Ejecutivo", () => {
    expect(FOUNDER_PROGRAM.planSlug).toBe("chef-ejecutivo")
    expect(FOUNDER_PROGRAM.maxAccounts).toBe(100)
  })
})

describe("founderStatus y revocar (docs/396)", () => {
  const day = 86_400_000
  const at = "2026-11-01T10:00:00.000Z"
  const t0 = new Date(at).getTime()

  it("en sus 30 días está «active»; al terminar sin revisar, «to_review»", () => {
    expect(founderStatus({ at }, t0 + 5 * day)).toBe("active")
    expect(founderStatus({ at }, t0 + 31 * day)).toBe("to_review")
  })

  it("la revisión de la tarea manda: «kept» o «released»", () => {
    expect(founderStatus({ at, seat: "kept" }, t0 + 40 * day)).toBe("kept")
    expect(founderStatus({ at, seat: "released" }, t0 + 40 * day)).toBe("released")
  })

  it("revocar a una fundadora en su período: libera el lugar, la marca como revisada y guarda quién y cuándo", () => {
    const now = t0 + 3 * day
    const next = revokedFounderGrant({ at, ordinal: 12 }, now, "Daniel")
    expect(next).toEqual({ at, ordinal: 12, seat: "revoked", revoked_at: new Date(now).toISOString(), revoked_by: "Daniel", reviewed_at: new Date(now).toISOString() })
    expect(founderStatus(next!, now)).toBe("revoked")
  })

  it("una que conservó su lugar también se puede revocar, y conserva su fecha de revisión", () => {
    const next = revokedFounderGrant({ at, seat: "kept", reviewed_at: "2026-12-02T00:00:00.000Z" }, t0 + 45 * day, "Daniel")
    expect(next?.seat).toBe("revoked")
    expect(next?.reviewed_at).toBe("2026-12-02T00:00:00.000Z")
  })

  it("no se revoca dos veces ni a quien ya liberó su lugar", () => {
    expect(revokedFounderGrant({ at, seat: "revoked" }, t0, "Daniel")).toBeNull()
    expect(revokedFounderGrant({ at, seat: "released" }, t0, "Daniel")).toBeNull()
    expect(revokedFounderGrant({}, t0, "Daniel")).toBeNull()
  })

  it("ocupa lugar: en período, conservó, o terminó con las recetas mínimas aunque falte la revisión", () => {
    expect(founderHoldsSeat({ at }, 0, t0 + day)).toBe(true)
    expect(founderHoldsSeat({ at, seat: "kept" }, 0, t0 + 40 * day)).toBe(true)
    expect(founderHoldsSeat({ at }, FOUNDER_PROGRAM.minRecipesToKeepSeat, t0 + 31 * day)).toBe(true)
    expect(founderHoldsSeat({ at }, FOUNDER_PROGRAM.minRecipesToKeepSeat - 1, t0 + 31 * day)).toBe(false)
    expect(founderHoldsSeat({ at, seat: "revoked" }, 9, t0 + day)).toBe(false)
    expect(founderHoldsSeat({ at, seat: "released" }, 0, t0 + 40 * day)).toBe(false)
  })
})

// Pedido del dueño (docs/404): una fundadora que borró su cuenta (o la borró /admin) deja de
// contar y libera su lugar. La borrada del todo ya no existe; aquí, la que está en sus 30 días
// de gracia. También a las que ya estaban así (se calcula al leer, sin marca guardada).
describe("fundadora con la cuenta borrada", () => {
  const day = 86_400_000
  const at = "2026-11-01T10:00:00.000Z"
  const t0 = new Date(at).getTime()

  it("en su mes, con eliminación pedida, ya no ocupa lugar y sale como «deleted»", () => {
    expect(founderHoldsSeat({ at }, 0, t0 + 5 * day, { deleted: true })).toBe(false)
    expect(founderStatus({ at }, t0 + 5 * day, { deleted: true })).toBe("deleted")
  })

  it("también si ya había conservado su lugar o estaba por revisar", () => {
    expect(founderHoldsSeat({ at, seat: "kept" }, 9, t0 + 40 * day, { deleted: true })).toBe(false)
    expect(founderHoldsSeat({ at }, 9, t0 + 31 * day, { deleted: true })).toBe(false)
  })

  it("sin eliminación pedida, todo sigue igual", () => {
    expect(founderHoldsSeat({ at }, 0, t0 + 5 * day)).toBe(true)
    expect(founderHoldsSeat({ at }, 0, t0 + 5 * day, { deleted: false })).toBe(true)
    expect(founderStatus({ at }, t0 + 5 * day, { deleted: false })).toBe("active")
  })

  it("una revocada sigue diciendo «revoked» aunque después borre su cuenta", () => {
    expect(founderStatus({ at, seat: "revoked" }, t0 + 5 * day, { deleted: true })).toBe("revoked")
  })
})

describe("precio de fundadora para siempre (decisión del dueño, docs/454)", () => {
  const at = "2026-11-01T12:00:00.000Z"
  it("33.4 % menos, calculado a mano: 15 → 9.99, 35 → 23.31, 70 → 46.62, 120 → 79.92", () => {
    expect(founderPriceCents(1500)).toBe(999)
    expect(founderPriceCents(3500)).toBe(2331)
    expect(founderPriceCents(7000)).toBe(4662)
    expect(founderPriceCents(12000)).toBe(7992)
  })
  it("la tiene quien conservó su lugar", () => {
    // docs/457: si su suscripción terminó, vuelve el precio de lista.
    expect(founderDiscountEligible({ at, seat: "kept", price_lost_at: "2027-03-01T00:00:00Z" }, 9)).toBe(false)
    expect(founderDiscountEligible({ at, seat: "kept" }, 0)).toBe(true)
  })
  it("la tiene quien ya creó las 5 recetas, aunque su mes no termine (al programar el pago)", () => {
    expect(founderDiscountEligible({ at }, 5)).toBe(true)
    expect(founderDiscountEligible({ at }, 4)).toBe(false)
  })
  it("nunca la liberada, la revocada ni quien no fue fundadora", () => {
    expect(founderDiscountEligible({ at, seat: "released" }, 9)).toBe(false)
    expect(founderDiscountEligible({ at, seat: "revoked" }, 9)).toBe(false)
    expect(founderDiscountEligible({}, 9)).toBe(false)
  })
  it("con la eliminación pedida no la tiene", () => {
    expect(founderDiscountEligible({ at, seat: "kept" }, 9, { deleted: true })).toBe(false)
  })
})

describe("precio de fundadora en una suscripción que ya cobra (docs/454)", () => {
  it("baja al precio de fundadora; nunca sube ni toca una que ya está igual o más baja", () => {
    expect(founderReprice(1500, 1500)).toBe(999)
    expect(founderReprice(1500, 999)).toBeNull()
    expect(founderReprice(1500, 800)).toBeNull()
    expect(founderReprice(12000, null)).toBeNull()
  })
})
