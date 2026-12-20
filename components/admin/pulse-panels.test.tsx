import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import translations from "@/lib/i18n/all-translations"
import { computePulse, contactSuggestions, type PulseAccount } from "@/lib/admin/pulse"
import { AccountHealthPanel } from "./account-health-panel"
import { ChannelsPanel, ModuleChainPanel, TodayPulse } from "./pulse-panels"

vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ language: "es", t: (k: string) => (translations.es as Record<string, string>)[k] ?? k }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const now = Date.now()
const ago = (d: number) => new Date(now - d * 86_400_000).toISOString()
const base: PulseAccount = { id: "a1", email: "ana@x.test", name: "Ana", createdAt: ago(20), internal: false, country: "HN", businessType: "bakery", plan: "chef-ejecutivo", planExpiresAt: ago(-5), paying: false, channel: "chatgpt", ingredients: 12, recipes: 4, firstIngredientAt: ago(19), firstCostAt: ago(18), rating: 9, has: ["ingredients", "recipes"] }
const accounts = [base, { ...base, id: "b2", email: "leo@x.test", name: "Leo", channel: "unknown" as const, firstCostAt: null, has: [] }]
const pulse = computePulse({ accounts, unconfirmed: 1, now, events: [1, 3, 9, 10].map((d) => ({ userId: "a1", module: "recetas", action: "created", at: ago(d) })) })
let crmAvailable = true

beforeEach(() => {
  crmAvailable = true
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const json = init?.method === "POST" ? { entry: {} } : String(url).includes("/crm") ? { available: crmAvailable, entries: [] } : { ...pulse, contact: contactSuggestions(pulse.accounts, now) }
    return { ok: true, json: async () => json } as Response
  }))
})

let root: Root
let host: HTMLElement
const show = async (el: React.ReactElement) => {
  host = document.body.appendChild(document.createElement("div"))
  root = createRoot(host)
  await act(async () => root.render(el))
  await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
}
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() })
const text = () => host.textContent ?? ""
const buttons = (label: string) => [...host.querySelectorAll<HTMLElement>("button, [role=button]")].filter((b) => b.textContent?.includes(label))
const click = (el: HTMLElement) => act(async () => { el.click(); await new Promise((r) => setTimeout(r, 20)) })

describe("pantallas del pulso (docs/451)", () => {
  it("Hoy: la cifra abre las cuentas que hay detrás y dice a quién escribir", async () => {
    await show(<TodayPulse onOpenHealth={() => {}} />)
    expect(host.querySelector("[data-pulse-base]")?.textContent).toContain("3 cuentas registradas")
    expect(host.querySelector("[data-contact-list]")?.textContent).toContain("Ana")
    await click(buttons("Trabajaron 2 días o más")[0])
    expect(text()).toContain("Trabajaron 2 días o más (1)")
  })
  it("Canales y conexión entre módulos salen de la misma lectura", async () => {
    await show(<><ChannelsPanel /><ModuleChainPanel /></>)
    expect(host.querySelector("[data-channels]")?.textContent).toContain("ChatGPT")
    expect(host.querySelector("[data-chain]")?.textContent).toContain("1 de 1 que usan Ingredientes también usan este.")
  })
  it("Salud: el seguimiento se guarda", async () => {
    await show(<AccountHealthPanel />)
    expect(buttons("Dar seguimiento")).toHaveLength(2)
    await click(buttons("Dar seguimiento")[0])
    const area = host.querySelector("textarea")!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Llamar el lunes")
      area.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await click(buttons("Guardar seguimiento")[0])
    const post = vi.mocked(fetch).mock.calls.find((c) => c[1]?.method === "POST")
    expect(JSON.parse(String(post![1]!.body))).toMatchObject({ accountId: "a1", stage: "to_contact", notes: "Llamar el lunes" })
  })
  it("sin la migración 0052 lo dice y no ofrece guardar", async () => {
    crmAvailable = false
    await show(<AccountHealthPanel />)
    expect(text()).toContain("0052_admin_crm")
    expect(buttons("Dar seguimiento")).toHaveLength(0)
  })
})
