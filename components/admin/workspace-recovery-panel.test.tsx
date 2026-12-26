import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import translations from "@/lib/i18n/all-translations"
let locale: keyof typeof translations = "es"
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({language:locale,t:(key:string)=>(translations[locale] as Record<string,string>)[key]??key})}))
vi.mock("@/components/admin/live",()=>({useAdminTick:()=>0}))
import { WorkspaceRecoveryPanel } from "./workspace-recovery-panel"
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
const userId="11111111-1111-1111-1111-111111111111",recoveryId="22222222-2222-2222-2222-222222222222",email="customer@example.test"
const point={id:recoveryId,createdAt:"2026-12-26T09:00:00Z",settingsWipeConfirmedAt:"2026-12-26T09:00:01Z",expiresAt:"2027-01-09T09:00:00Z",restoredAt:null,restoredByAdmin:null}
const snapshot={accountId:userId,serverNow:"2026-12-26T10:00:00Z",state:"available",point,accountDeletion:null,restoreEnabled:false}
let host:HTMLDivElement,root:Root
const btn=(label:string)=>[...host.querySelectorAll("button")].find(b=>b.textContent?.trim()===label)!
async function render(data:unknown,code=200){
  const fetcher=vi.fn().mockResolvedValue({ok:code===200,status:code,json:async()=>data})
  vi.stubGlobal("fetch",fetcher)
  const go=vi.fn()
  await act(async()=>root.render(<WorkspaceRecoveryPanel userId={userId} email={email} onBackups={go} />))
  await act(async()=>{})
  return {fetcher,go}
}
beforeEach(()=>{locale="es";host=document.createElement("div");document.body.appendChild(host);root=createRoot(host)})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.unstubAllGlobals()})
describe("Zona de peligro",()=>{
  it("shows actual creation/expiry and countdown, restore paused, manual backups still reachable",async()=>{
    const {fetcher,go}=await render(snapshot)
    expect(host.textContent).toContain("Punto disponible")
    expect(host.querySelector("[data-testid=admin-workspace-recovery-countdown]")?.textContent).toMatch(/13 d · 23 h/)
    expect(btn("Restaurar datos")).toBeUndefined()
    await act(async()=>btn("Respaldos históricos").click())
    expect(go).toHaveBeenCalledOnce()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it.each(["none","expired","restored"])("never offers restore for %s",async(state)=>{
    const data=state==="none"?{...snapshot,state,point:null,restoreEnabled:true}:state==="expired"?{...snapshot,state,serverNow:point.expiresAt,restoreEnabled:true}:{...snapshot,state,point:{...point,restoredAt:snapshot.serverNow,restoredByAdmin:"admin@example.test"},restoreEnabled:true}
    await render(data)
    expect(btn("Restaurar datos")).toBeUndefined()
  })
  it("shows unavailable for failed schema/authorization, never no point",async()=>{
    await render({state:"unavailable"})
    expect(host.textContent).toContain("No se pudo verificar")
    expect(host.textContent).not.toContain("No hay un punto")
    expect(btn("Restaurar datos")).toBeUndefined()
  })
  it("rejects non-owner status without offering restore",async()=>{
    await render({},403)
    expect(host.textContent).toContain("Solo una cuenta propietaria")
    expect(btn("Restaurar datos")).toBeUndefined()
  })
  it("shows conflict and independent account deletion grace",async()=>{
    await render({...snapshot,state:"conflict",restoreEnabled:true,accountDeletion:{requestedAt:point.createdAt,purgeAt:"2027-01-25T09:00:00Z"}})
    expect(host.textContent).toContain("Conflicto")
    expect(host.textContent).toContain("Eliminación de la cuenta (separada)")
    expect(btn("Restaurar datos")).toBeUndefined()
  })
  it("requires typing exact target email and explicit confirmation; cancel makes no mutation",async()=>{
    const {fetcher}=await render({...snapshot,restoreEnabled:true})
    expect(btn("Restaurar datos").disabled).toBe(false)
    await act(async()=>btn("Restaurar datos").click())
    expect(btn("Restaurar datos").disabled).toBe(true)
    expect(host.querySelector("label")?.textContent).toContain(email)
    await act(async()=>btn("Cancelar").click())
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it("submits only the exact point/account after valid email, then verifies fresh status",async()=>{
    const {fetcher}=await render({...snapshot,restoreEnabled:true})
    fetcher.mockResolvedValueOnce({ok:true,status:200,json:async()=>({ok:true})})
      .mockResolvedValueOnce({ok:true,status:200,json:async()=>({...snapshot,state:"restored",restoreEnabled:true,
        point:{...point,restoredAt:snapshot.serverNow,restoredByAdmin:"admin@example.test"}})})
    await act(async()=>btn("Restaurar datos").click())
    const input=host.querySelector<HTMLInputElement>("#admin-recovery-confirm-email")!
    await act(async()=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"other@example.test")
      input.dispatchEvent(new Event("input",{bubbles:true}))
    })
    expect(btn("Restaurar datos").disabled).toBe(true)
    await act(async()=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,email)
      input.dispatchEvent(new Event("input",{bubbles:true}))
    })
    expect(btn("Restaurar datos").disabled).toBe(false)
    await act(async()=>btn("Restaurar datos").click())
    await act(async()=>{})
    expect(fetcher).toHaveBeenCalledTimes(3)
    const [url,init]=fetcher.mock.calls[1]
    expect(url).toBe("/api/admin/workspace-recovery")
    expect(JSON.parse(init.body)).toEqual({action:"restore",userId,recoveryId,confirmEmail:email})
    expect(host.textContent).toContain("Punto restaurado")
    expect(host.textContent).toContain("Restauración confirmada por el servidor.")
  })
  it.each(["es","en","da","fr","pt","zh"] as const)("no restore without eligible point or open gate in %s",async lang=>{
    locale=lang
    const dictionary=translations[lang]
    await render({...snapshot,state:"none",point:null,restoreEnabled:true})
    expect(host.textContent).toContain(dictionary.admin_workspace_recovery_none)
    expect(btn(dictionary.admin_workspace_recovery_restore)).toBeUndefined()
  })
})
