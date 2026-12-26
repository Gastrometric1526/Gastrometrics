import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"
import { AccountDangerZone } from "./account-danger-zone"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let locale: keyof typeof translations = "es"
const es = translations.es as Record<string, string>
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key: string) => (translations[locale] as Record<string,string>)[key] ?? key }) }))
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: { id:"owner",email: "owner@example.test" }, logout: vi.fn() }) }))
let node: HTMLDivElement, root: Root
beforeEach(() => { locale="es"; vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async()=>({enabled:false})})); node = document.createElement("div"); document.body.appendChild(node); root = createRoot(node) })
afterEach(() => { act(() => root.unmount()); node.remove();vi.unstubAllGlobals() })
describe("Account danger zone backup safety", () => {
  it("paused content wipe offers support and explains lost dependencies while account closure remains accessible", async () => {
    await act(async () => root.render(<AccountDangerZone />))
    const paused = node.querySelector('[data-testid="wipe-content-paused"]')!
    expect(paused.textContent).toContain(es.settings_wipe_content_unavailable)
    expect(paused.textContent).toContain(es.settings_wipe_content_scope_warning)
    expect(paused.querySelector('a')?.getAttribute("href")).toBe("/contacto")
    expect(paused.querySelector('button')).toBeNull()
    expect(node.querySelector('#wipe-content-email')).toBeNull()
    const close = [...node.querySelectorAll('button')].find(button => button.textContent?.includes(es.settings_delete_account_button))!
    expect(close).toBeTruthy()
    await act(async () => close.click())
    expect(node.querySelector('#delete-account-email')).toBeTruthy()
  })
  it("shows support, not self-restore or another wipe, after a confirmed wipe",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async()=>({enabled:true,pending:true,canWipe:false,expiresAt:"2027-01-09T00:00:00Z"})}))
    await act(async()=>root.render(<AccountDangerZone />))
    expect(node.textContent).toContain(es.settings_recovery_support_only)
    expect(node.querySelector('a[href="/contacto"]')).not.toBeNull()
    expect([...node.querySelectorAll("button")].some(b=>b.textContent===es.settings_recovery_restore || b.textContent===es.settings_wipe_content_button)).toBe(false)
  })
  it.each(["es","en","da","fr","pt","zh"] as const)("support-only in %s, no self-restore after wipe",async lang=>{
    locale=lang
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async()=>({enabled:true,pending:true,canWipe:false,expiresAt:"2027-01-09T00:00:00Z"})}))
    await act(async()=>root.render(<AccountDangerZone />))
    const dictionary=translations[lang]
    expect(node.textContent).toContain(dictionary.settings_recovery_support_only)
    expect([...node.querySelectorAll("button")].some(b=>b.textContent===dictionary.settings_recovery_restore || b.textContent===dictionary.settings_wipe_content_button)).toBe(false)
  })
})
