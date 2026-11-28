import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const es = translations.es as Record<string, string>
const push = vi.fn()
let member = false
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ language: "es", t: (key: string) => es[key] ?? key }) }))
vi.mock("next/link", () => ({ default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => <a href={href} className={className}>{children}</a> }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/dashboard" }))
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.c" }, userProfile: { fullName: "Ana" } }) }))
vi.mock("@/lib/plan-access", () => ({ useActiveMembership: () => ({ active: member, member: member ? { id: "m" } : null }) }))

import { ReferralAlternative } from "./referral-alternative"
import { QuickRatingDialog } from "./quick-rating-dialog"
import { REFERRAL_TOUR_HREF } from "./feedback/referral-invite-dialog"

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  member = false
  push.mockReset()
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })))
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)

describe("«Regala un mes, gana un mes» como alternativa a pagar (docs/361)", () => {
  it("donde algo pide un plan mayor, ofrece invitar y lleva al tutorial de Invita", async () => {
    await act(async () => root.render(<ReferralAlternative />))
    expect(container.textContent).toContain(es.referral_alt_text)
    const link = container.querySelector("a")!
    expect(link.getAttribute("href")).toBe(REFERRAL_TOUR_HREF)
    expect(link.textContent).toBe(es.invita_title)
  })

  it("no sale a un invitado de un equipo (la cuenta no es suya)", async () => {
    member = true
    await act(async () => root.render(<ReferralAlternative />))
    expect(container.textContent).toBe("")
  })
})

describe("«Regala un mes, gana un mes» después de una calificación alta (docs/361)", () => {
  async function rate(faceLabel: string) {
    const onFinish = vi.fn()
    const onReferral = vi.fn()
    await act(async () => root.render(<QuickRatingDialog open onFinish={onFinish} onReferral={onReferral} />))
    const face = [...document.body.querySelectorAll('[role="radio"]')].find((b) => b.getAttribute("aria-label") === faceLabel) as HTMLButtonElement
    await act(async () => face.click())
    await act(async () => button(es.quick_rating_send)!.click())
    return { onFinish, onReferral }
  }

  it("con 😍 sale debajo de la reseña; al tocarlo lo anota y lleva al tutorial", async () => {
    const { onFinish, onReferral } = await rate(es.quick_rating_face_5)
    // La invitación a la reseña sigue ahí, igual para todos.
    expect(document.body.textContent).toContain(es.quick_rating_trustpilot)
    expect(document.body.textContent).toContain(es.referral_after_rating)
    await act(async () => button(es.referral_invite_cta)!.click())
    expect(onReferral).toHaveBeenCalledTimes(1)
    expect(onFinish).toHaveBeenCalledWith("answered")
    expect(push).toHaveBeenCalledWith(REFERRAL_TOUR_HREF)
  })

  it("con una nota baja no sale, pero la invitación a la reseña sí (no se filtran reseñas)", async () => {
    await rate(es.quick_rating_face_2)
    expect(document.body.textContent).toContain(es.quick_rating_trustpilot)
    expect(document.body.textContent).not.toContain(es.referral_after_rating)
  })

  it("a un invitado de un equipo no le sale", async () => {
    member = true
    await rate(es.quick_rating_face_5)
    expect(document.body.textContent).not.toContain(es.referral_after_rating)
  })
})
