// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import { attentionClosed, attentionRested, attentionShown, claimAttention, resetAttentionForTests } from "./attention"

const MIN = 60_000
const H = 60 * MIN
const T = 1_800_000_000_000

describe("descanso entre lo que sale solo (docs/436)", () => {
  it("la primera vez sale cualquiera", () => {
    for (const k of ["important", "offer", "tip"] as const) expect(attentionRested({}, k, T)).toBe(true)
  })
  it("una invitación cada 2 días entre todas, y novedades una por semana", () => {
    const s = attentionShown({}, "offer", T, { news: true })
    expect(attentionRested(s, "offer", T + 47 * H)).toBe(false)
    expect(attentionRested(s, "offer", T + 48 * H)).toBe(true)
    expect(attentionRested(s, "offer", T + 48 * H, { news: true })).toBe(false)
    expect(attentionRested(s, "offer", T + 7 * 24 * H, { news: true })).toBe(true)
  })
  it("tras «Ahora no» no sale ningún tutorial ni invitación en 12 horas", () => {
    const s = { lastAt: T, dismissedAt: T }
    expect(attentionRested(s, "tip", T + 11 * H)).toBe(false)
    expect(attentionRested(s, "offer", T + 11 * H)).toBe(false)
    expect(attentionRested(s, "tip", T + 12 * H)).toBe(true)
  })
  it("tras terminar algo, 10 minutos para una pista y 1 para un cobro", () => {
    const s = { lastAt: T }
    expect(attentionRested(s, "tip", T + 9 * MIN)).toBe(false)
    expect(attentionRested(s, "tip", T + 10 * MIN)).toBe(true)
    expect(attentionRested(s, "important", T + 59_000)).toBe(false)
    expect(attentionRested(s, "important", T + MIN)).toBe(true)
  })
  it("un cobro sale aunque la persona haya cerrado algo hoy", () => {
    expect(attentionRested({ lastAt: T, dismissedAt: T, lastOfferAt: T }, "important", T + 2 * MIN)).toBe(true)
  })
  it("un reloj adelantado no deja todo mudo", () => {
    expect(attentionRested({ lastAt: T + 999 * H, dismissedAt: T + 999 * H }, "tip", T)).toBe(true)
  })
})

describe("pedir turno", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(T)
    localStorage.clear()
    document.body.innerHTML = ""
    resetAttentionForTests()
  })
  it("cerrar una ventana no da paso a la siguiente", () => {
    expect(claimAttention("offer", { news: true })).toBe("granted")
    attentionClosed(true)
    vi.setSystemTime(T + 5000)
    expect(claimAttention("offer")).toBe("resting")
    expect(claimAttention("tip")).toBe("resting")
  })
  it("con una ventana abierta espera; la tarjeta del tutorial solo frena a lo no importante", () => {
    document.body.innerHTML = '<div role="dialog"></div>'
    expect(claimAttention("important")).toBe("busy")
    document.body.innerHTML = '<div role="dialog" data-gm-page-tour></div>'
    expect(claimAttention("offer")).toBe("busy")
    expect(claimAttention("important")).toBe("granted")
  })
  it("el tutorial en pausa (la píldora) no bloquea", () => {
    document.body.innerHTML = "<button data-gm-page-tour data-journey-pill></button>"
    expect(claimAttention("offer")).toBe("granted")
  })
})

it("«Saltar esta parte» del tutorial guiado no abre la siguiente: queda en pausa", () => {
  const src = readFileSync("components/journey/guided-journey.tsx", "utf8")
  const body = src.slice(src.indexOf("const skipPart"), src.indexOf("const skipPart") + 420)
  expect(body).toContain("pause()")
})

describe("todo lo que sale solo pide turno", () => {
  const FILES = [
    "components/whats-new-dialog.tsx",
    "components/module-unlock-dialog.tsx",
    "components/subrecipe-announcement.tsx",
    "components/subrecipe-intro.tsx",
    "components/invite-coordinator.tsx",
    "components/feedback/feedback-orchestrator.tsx",
    "components/plan-change-notice-dialog.tsx",
    "components/plan-expiry-dialog.tsx",
    "components/payment-notice-dialog.tsx",
    "components/page-tour.tsx",
    "components/journey/guided-journey.tsx",
  ]
  it.each(FILES)("%s", (f) => {
    const src = readFileSync(f, "utf8")
    expect(src).toContain("claimAttention(")
    expect(src).toContain("attentionClosed(")
  })
})
