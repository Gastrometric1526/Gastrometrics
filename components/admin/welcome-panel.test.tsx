import { afterEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot } from "react-dom/client"
import es from "@/lib/i18n/locales/es"
import { WelcomePanel } from "./welcome-panel"
import { summarizeWelcome } from "@/lib/welcome-metrics"
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ language:"es", t: (key:string) => (es as Record<string,string>)[key] ?? key }) }))
vi.mock("@/components/admin/live", () => ({ useAdminTick: () => 0 }))
afterEach(() => {vi.unstubAllGlobals()})
describe("Bienvenida de Admin por cuenta", () => {
  it("muestra y filtra decisiones sin convertir desconocidas en omitidas", async () => {
    const container = document.createElement("div"); document.body.appendChild(container)
    const root = createRoot(container)
    vi.stubGlobal("fetch", vi.fn(async () => ({json:async()=>({summary:summarizeWelcome([],new Set()), accounts:[
      {userId:"a",email:"a@example.invalid",status:"done",confirmed:true},
      {userId:"b",email:"b@example.invalid",status:"skipped",confirmed:true},
      {userId:"c",email:"c@example.invalid",status:"pending",confirmed:true},
      {userId:"d",email:"d@example.invalid",status:"unrecorded",confirmed:false},
    ]})})))
    try {
      await act(async () => {root.render(<WelcomePanel/>)}); await act(async () => {})
      const list = container.querySelector("[data-welcome-accounts]")!
      expect(list.textContent).toContain("a@example.invalidCompletada")
      expect(list.textContent).toContain("b@example.invalidSaltada")
      expect(list.textContent).toContain("c@example.invalidPendiente")
      expect(list.textContent).toContain("d@example.invalidcorreo sin confirmarSin registro")
      const missing = [...container.querySelectorAll("button")].find(b=>b.textContent === "Sin registro")!
      await act(async () => {missing.click()})
      expect(list.querySelectorAll("li")).toHaveLength(1)
      expect(list.textContent).toContain("d@example.invalid")
    } finally {act(()=>root.unmount());container.remove()}
  })
})
