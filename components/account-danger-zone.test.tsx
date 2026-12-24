import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"
import { AccountDangerZone } from "./account-danger-zone"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const es = translations.es as Record<string, string>
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key: string) => es[key] ?? key }) }))
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: { email: "owner@example.test" }, logout: vi.fn() }) }))
let node: HTMLDivElement, root: Root
beforeEach(() => { node = document.createElement("div"); document.body.appendChild(node); root = createRoot(node) })
afterEach(() => { act(() => root.unmount()); node.remove() })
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
})
