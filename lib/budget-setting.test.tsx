import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useBudget } from "./budget-setting"
import type { MonthlyBudget } from "./forecast"

const mocks = vi.hoisted(() => ({ businesses: [] as {id: string; budget: MonthlyBudget}[], updateBusiness: vi.fn(), updateUser: vi.fn() }))
vi.mock("./storage/businesses", () => ({ getBusinessById: (id: string) => mocks.businesses.find(b => b.id === id), useAllBusinesses: () => mocks.businesses, updateBusiness: mocks.updateBusiness }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: () => ({ auth: { updateUser: mocks.updateUser } }) }))
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const prior = { sales: 12000, foodCostPercent: 28, labor: 1000, otherExpenses: 2000 }
const revised = { sales: 15000, foodCostPercent: 29, labor: 1200, otherExpenses: 2500 }
const metadata = { budget_main: prior }
let host: HTMLDivElement, root: ReturnType<typeof createRoot>, current: ReturnType<typeof useBudget>
function Probe({ scope }: { scope: string }) {
  current = useBudget(scope, metadata)
  return <div>{current[0]?.sales ?? "none"}</div>
}
const render = (scope: string) => act(async () => root.render(<Probe scope={scope} />))
beforeEach(() => {
  mocks.businesses = []
  mocks.updateUser.mockReset().mockResolvedValue({ error: null })
  mocks.updateBusiness.mockReset().mockResolvedValue(true)
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe("accepted monthly budget", () => {
  it("reacts to the business arriving after mount and never borrows a different scope", async () => {
    await render("a")
    expect(host.textContent).toBe("none")
    mocks.businesses = [{ id: "a", budget: prior }, { id: "b", budget: revised }]
    await render("a")
    expect(host.textContent).toBe("12000")
    await render("b")
    expect(host.textContent).toBe("15000")
  })
  it("keeps the previous budget if a named-business save is rejected", async () => {
    mocks.businesses = [{ id: "a", budget: prior }]
    await render("a")
    mocks.updateBusiness.mockResolvedValue(false)
    await act(async () => expect(await current[1](revised)).toBe(false))
    expect(host.textContent).toBe("12000")
    expect(mocks.updateBusiness).toHaveBeenCalledWith("a", { budget: revised })
  })
  it("updates main only on confirmed remote save", async () => {
    await render("main")
    mocks.updateUser.mockResolvedValueOnce({ error: new Error("offline") })
    await act(async () => expect(await current[1](revised)).toBe(false))
    expect(host.textContent).toBe("12000")
    await act(async () => expect(await current[1](revised)).toBe(true))
    expect(host.textContent).toBe("15000")
  })
})
