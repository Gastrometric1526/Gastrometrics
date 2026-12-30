import { afterEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { WhatsNewDialog } from "./whats-new-dialog"
import { CHANGELOG_BASELINE_KEY } from "@/lib/changelog-visibility"
import { CHANGELOG } from "@/lib/changelog"
const m = vi.hoisted(()=>({user:{id:"synthetic",user_metadata:{} as Record<string,unknown>},claim:vi.fn(()=>"granted")}))
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>({user:m.user})}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({language:"es",t:(k:string)=>k})}))
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()}),usePathname:()=>"/dashboard"}))
vi.mock("@/lib/attention",()=>({claimAttention:m.claim,attentionClosed:vi.fn()}))
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT=true
async function run(metadata:Record<string,unknown>) {
  m.claim.mockClear();m.user.user_metadata=metadata
  localStorage.clear();localStorage.setItem("onboarding_completed","true")
  const container=document.createElement("div");document.body.appendChild(container)
  const root=createRoot(container)
  try {await act(async()=>{root.render(<WhatsNewDialog/>)});await act(async()=>{await vi.advanceTimersByTimeAsync(1500)});return Boolean(document.querySelector('[role="dialog"]'))}
  finally {act(()=>root.unmount());container.remove()}
}
afterEach(()=>{vi.useRealTimers();localStorage.clear()})
describe("modal de novedades según la versión de alta",()=>{
  it("evita solo el modal automático de la versión que ya estaba presente al registrarse",async()=>{
    vi.useFakeTimers();expect(await run({[CHANGELOG_BASELINE_KEY]:CHANGELOG[0].version})).toBe(false);expect(m.claim).not.toHaveBeenCalled()
  })
  it("sigue mostrando novedades posteriores a la marca y para cuentas existentes sin ella",async()=>{
    vi.useFakeTimers();expect(await run({[CHANGELOG_BASELINE_KEY]:CHANGELOG[1].version})).toBe(true);expect(m.claim).toHaveBeenCalledTimes(1)
    expect(await run({})).toBe(true);expect(m.claim).toHaveBeenCalledTimes(1)
  })
})
