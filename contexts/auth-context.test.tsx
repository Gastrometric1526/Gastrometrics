import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import type { Session } from "@supabase/supabase-js"
import { AuthProvider, useAuth } from "./auth-context"
import { getAccountStorageScope, getFromStorage, saveToStorage, STORAGE_KEYS } from "@/lib/storage/core"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const { client, reset, refresh, setPlan } = vi.hoisted(() => ({ client: vi.fn(), reset: vi.fn(), refresh: vi.fn(), setPlan: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: client }))
vi.mock("@/lib/supabase/consume-auth-hash", () => ({ consumeAuthHashFromUrl: vi.fn(async () => {}) }))
vi.mock("@/lib/remember-me", () => ({ shouldEndSessionOnLaunch: () => false, clearRememberChoice: vi.fn() }))
vi.mock("@/lib/email-confirmation", () => ({ isEmailConfirmed: () => true }))
vi.mock("@/lib/plan-access", () => ({ setCurrentPlanSlug: setPlan }))
vi.mock("@/lib/plan-overrides", () => ({ setCurrentPlanOverrides: vi.fn() }))
vi.mock("@/lib/storage/businesses", () => ({ refreshBusinesses: refresh }))
vi.mock("@/lib/storage/supabase-cache", () => ({ resetAllStorageCaches: reset }))
vi.mock("@/lib/pdf/pdf-branding", () => ({ setMainPdfBranding: vi.fn(), setPdfBrandingPlanReady: vi.fn() }))
vi.mock("@/lib/storage/tax-profile", () => ({ setMainTaxProfile: vi.fn() }))
vi.mock("@/lib/storage/sales-channels", () => ({ setMainChannelProfile: vi.fn() }))
vi.mock("@/lib/storage/team", () => ({ ensureTeamMembersLoaded: vi.fn(), ensureMyMembershipsLoaded: vi.fn() }))
vi.mock("@/lib/push-client", () => ({ unregisterDevice: vi.fn() }))
vi.mock("@/lib/acquisition-store", () => ({ readAcquisition: vi.fn() }))

const session = (id: string, version = 1) => ({ access_token: `${id}-${version}`, user: { id, email: `${id}@example.invalid`, user_metadata: {}, app_metadata: {} } } as Session)
function defer<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(res => { resolve = res })
  return { promise, resolve }
}
const profileResult = { data: null, error: null }
const planResult = { data: { plan_slug: "chef-ejecutivo", plan_expires_at: null, extra_businesses: 0, extra_team_seats: 0 }, error: null }
let root: Root, node: HTMLDivElement
let state: ReturnType<typeof useAuth>
function Probe() { state = useAuth(); return <div>{state.user?.id || "none"}</div> }
function setup(initial: Session) {
  let authListener: (event: string, session: Session | null) => void = () => {}
  const profiles = vi.fn((_id: string) => Promise.resolve(profileResult))
  const getSession = vi.fn(async () => ({ data: { session: initial }, error: null }))
  const onAuthStateChange = vi.fn((cb: typeof authListener) => {
    authListener = cb
    cb("INITIAL_SESSION", initial)
    return { data: { subscription: { unsubscribe: vi.fn() } } }
  })
  const from = (table: string) => ({ select: () => ({ eq: (_field: string, id: string) => ({ maybeSingle: () => table === "profiles" ? profiles(id) : Promise.resolve(planResult) }) }) })
  client.mockReturnValue({ auth: { getSession, onAuthStateChange }, from })
  return { profiles, getSession, trigger: (event: string, value: Session | null) => authListener(event, value) }
}
beforeEach(() => { vi.clearAllMocks(); node = document.createElement("div"); document.body.appendChild(node); root = createRoot(node) })
afterEach(() => { act(() => root.unmount()); node.remove() })
describe("AuthProvider account bootstrap (entry point of protected Dashboard)", () => {
  it("initial callback plus explicit session read hydrates once and clears prior browser caches", async () => {
    const app = setup(session("a"))
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>))
    expect(state.user?.id).toBe("a")
    expect(getAccountStorageScope()).toBe("a")
    expect(state.authChecked).toBe(true)
    expect(app.profiles).toHaveBeenCalledTimes(1)
    expect(reset).toHaveBeenCalledWith(true)
    expect(refresh).toHaveBeenCalledTimes(1)
    await act(async () => app.trigger("INITIAL_SESSION", session("a")))
    expect(app.profiles).toHaveBeenCalledTimes(1)
  })
  it("account switch clears old user and plan before hydration; late prior profile can't overwrite", async () => {
    const app = setup(session("a"))
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>))
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{oldPrice:123}],"main")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toEqual([{oldPrice:123}])
    const old = defer<typeof profileResult>(), fresh = defer<typeof profileResult>()
    app.profiles.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    await act(async () => app.trigger("TOKEN_REFRESHED", session("a", 2)))
    await act(async () => app.trigger("SIGNED_IN", session("b")))
    expect(state.user).toBeNull()
    expect(getAccountStorageScope()).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toBeNull()
    expect(state.authChecked).toBe(false)
    expect(setPlan).toHaveBeenLastCalledWith("foodie")
    await act(async () => fresh.resolve(profileResult))
    expect(state.user?.id).toBe("b")
    expect(getAccountStorageScope()).toBe("b")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toBeNull()
    expect(state.authChecked).toBe(true)
    await act(async () => old.resolve(profileResult))
    expect(state.user?.id).toBe("b")
    expect(getAccountStorageScope()).toBe("b")
    await act(async () => app.trigger("SIGNED_OUT", null))
    expect(state.user).toBeNull()
    expect(getAccountStorageScope()).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toBeNull()
    expect(state.authChecked).toBe(true)
    expect(reset).toHaveBeenLastCalledWith(false)
  })
})
