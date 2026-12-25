import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { EMPTY_JOURNEY, JOURNEY_KEY, skipJourney } from "@/lib/journey"
import { resetAttentionForTests } from "@/lib/attention"
import { PageTour, type TourStep } from "./page-tour"

vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key: string) => key }) }))
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const steps: TourStep[] = [{ id: "sample", selector: null, title: "Tour sample", description: "Sample description" }]
let container: HTMLDivElement
let root: Root
const card = () => document.querySelector("[data-gm-page-tour]")

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  resetAttentionForTests()
  localStorage.setItem(JOURNEY_KEY, JSON.stringify(EMPTY_JOURNEY))
  window.history.replaceState(null, "", "/dashboard")
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  window.history.replaceState(null, "", "/")
  vi.useRealTimers()
})

const mount = async (storageKey: string, props: Partial<React.ComponentProps<typeof PageTour>> = {}) => {
  await act(async () => root.render(<PageTour steps={steps} storageKey={storageKey} {...props} />))
  await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
}

describe("ordinary page tours require an explicit request", () => {
  it.each(["onboarding_completed", "tour_completed_business-intro", "tour_completed_business-detail", "tour_completed_ingredientes"])("does not automatically open %s for a passive new account", async (key) => {
    const onStart = vi.fn()
    await mount(key, { onStart })
    expect(card()).toBeNull()
    expect(onStart).not.toHaveBeenCalled()
    expect(localStorage.getItem(key)).toBeNull()
  })

  it("preserves a matching direct link and consumes only the tour query", async () => {
    localStorage.setItem("onboarding_completed", "true")
    window.history.replaceState(null, "", "/dashboard?tour=onboarding_completed&business=demo")
    await mount("onboarding_completed")
    expect(card()?.textContent).toContain("Tour sample")
    expect(new URLSearchParams(location.search).get("business")).toBe("demo")
    expect(new URLSearchParams(location.search).has("tour")).toBe(false)
  })

  it("preserves explicit restart for the business tutorial and ignores a different target", async () => {
    await mount("tour_completed_business-detail")
    await act(async () => window.dispatchEvent(new CustomEvent("gm:tour:restart", { detail: { storageKey: "tour_completed_ingredientes" } })))
    expect(card()).toBeNull()
    await act(async () => window.dispatchEvent(new CustomEvent("gm:tour:restart", { detail: { storageKey: "tour_completed_business-detail" } })))
    expect(card()?.textContent).toContain("Tour sample")
  })

  it("preserves an expressly opened section without changing tour-completion flags", async () => {
    const onClose = vi.fn()
    await mount("guidance-section:sample", { sectionOnly: true, asked: true, onClose })
    expect(card()?.textContent).toContain("Tour sample")
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))
    expect(card()).toBeNull()
    expect(onClose).toHaveBeenCalledOnce()
    expect(localStorage.getItem("guidance-section:sample")).toBeNull()
  })

  it("preserves the intentional settings exception", async () => {
    await mount("tour_completed_settings-dialog", { ignoreJourney: true })
    expect(card()?.textContent).toContain("Tour sample")
  })

  it("preserves the explicitly requested plan tour even after the user skipped all general tutorials", async () => {
    localStorage.setItem(JOURNEY_KEY, JSON.stringify(skipJourney(EMPTY_JOURNEY)))
    await mount("gm_plan_tour_done:demo", { asked: true, ignoreJourney: true })
    expect(card()?.textContent).toContain("Tour sample")
  })
})
