import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { EMPTY_JOURNEY, JOURNEY_KEY, skipJourney } from "@/lib/journey"
import { planTourDoneKey, planTourPendingKey } from "@/lib/plan-tour"
import { PlanTour } from "./plan-tour"

const session = { owner: "owner-a", plan: "chef-de-partie", member: false }
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: { id: session.owner } }) }))
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key: string) => key, language: "es" }) }))
vi.mock("@/lib/plan-access", () => ({ useCurrentPlanSlug: () => session.plan, useActiveMembership: () => ({ active: session.member }) }))
vi.mock("@/lib/module-reveal", async (original) => ({ ...await original<object>(), useModuleReveal: () => ({ ready: true, recipeCount: 0, showingAll: false }) }))
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
const card = () => document.querySelector("[data-gm-page-tour]")
const pending = (ownerId: string, to = "chef-de-partie") => ({ ownerId, requestedAt: Date.now(), id: "change-1", from: "foodie", to })
const render = async () => {
  await act(async () => root.render(<PlanTour />))
  await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
}
const request = async (ownerId: string, write = true) => {
  if (write) localStorage.setItem(planTourPendingKey(ownerId), JSON.stringify(pending(ownerId)))
  await act(async () => window.dispatchEvent(new CustomEvent("gm:plan-tour", { detail: { ownerId } })))
  await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  localStorage.setItem(JOURNEY_KEY, JSON.stringify(skipJourney(EMPTY_JOURNEY)))
  session.owner = "owner-a"
  session.plan = "chef-de-partie"
  session.member = false
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

describe("explicit plan-change help in the authenticated account", () => {
  it("does not start without a request, then opens after a matching event despite a skipped journey and no legacy flag", async () => {
    await render()
    expect(card()).toBeNull()
    expect(localStorage.getItem("onboarding_completed")).toBeNull()
    await request(session.owner)
    expect(card()?.textContent).toContain("plan_tour_intro_title")
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))
    expect(card()).toBeNull()
    expect(localStorage.getItem(planTourPendingKey(session.owner))).toBeNull()
    expect(localStorage.getItem(planTourDoneKey(session.owner, "change-1"))).toBe("true")
    await request(session.owner)
    expect(card()).toBeNull()
  })

  it("ignores legacy and foreign pending requests and a foreign event", async () => {
    localStorage.setItem("gm_plan_tour_pending", JSON.stringify(pending("owner-a")))
    localStorage.setItem(planTourPendingKey("owner-b"), JSON.stringify(pending("owner-b")))
    await render()
    expect(card()).toBeNull()
    await request("owner-b", false)
    expect(card()).toBeNull()
    // A stale request should not suddenly open long after being asked.
    localStorage.setItem(planTourPendingKey("owner-a"), JSON.stringify({ ...pending("owner-a"), requestedAt: Date.now() - 16 * 60_000 }))
    await request("owner-a", false)
    expect(card()).toBeNull()
    // Even an inconsistent record stored in the account's own key is rejected.
    localStorage.setItem(planTourPendingKey("owner-a"), JSON.stringify(pending("owner-b")))
    await request("owner-a", false)
    expect(card()).toBeNull()
  })

  it("does not show an old target plan or the owner tour in team preview/membership", async () => {
    session.plan = "foodie"
    await render()
    await request("owner-a")
    expect(card()).toBeNull()
    session.plan = "chef-de-partie"
    session.member = true
    await render()
    expect(card()).toBeNull()
    await request("owner-a")
    expect(card()).toBeNull()
  })

  it("unmounts on account and plan changes, restoring the sidebar and never showing the prior account's request", async () => {
    const signals: boolean[] = []
    const handler = (e: Event) => signals.push((e as CustomEvent<{ active: boolean }>).detail.active)
    window.addEventListener("gm:tour", handler)
    await render()
    await request("owner-a")
    expect(card()).not.toBeNull()
    session.owner = "owner-b"
    await render()
    expect(card()).toBeNull()
    expect(signals).toEqual([true, false])
    await request("owner-b")
    expect(card()).not.toBeNull()
    session.plan = "foodie"
    await render()
    expect(card()).toBeNull()
    expect(signals).toEqual([true, false, true, false])
    window.removeEventListener("gm:tour", handler)
  })
})
