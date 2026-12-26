import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { act } from "react"
import { createRoot,type Root } from "react-dom/client"
import { IDBFactory } from "fake-indexeddb"
import { webcrypto } from "node:crypto"
import { snapshotStatus,unlockSnapshot } from "@/public/offline-snapshot-store.mjs"
import { focalFor } from "@/lib/contextual-guidance/focal"
import { OfflineSnapshotSettings,OfflineSnapshotAdviceSignal } from "./offline-snapshot"

const mock=vi.hoisted(()=>({userId:"owner",member:false,signal:vi.fn(),fact:vi.fn(),seen:false}))
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>({authChecked:true,user:{id:mock.userId}})}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({language:"es"})}))
vi.mock("@/lib/plan-access",()=>({hasActiveMembership:()=>mock.member,useActiveMembership:()=>({active:mock.member})}))
vi.mock("@/lib/contextual-guidance/client",()=>({
  AdviceSignal:(props:unknown)=>{mock.signal(props);return null},
  markGuidanceFact:mock.fact,hasGuidanceFact:()=>mock.seen,GUIDANCE_CHANGED:"gm:contextual-guidance:changed",
}))
vi.mock("next/navigation",()=>({usePathname:()=>"/dashboard",useSearchParams:()=>new URLSearchParams()}))

let node:HTMLDivElement,root:Root
const phrase="Synthetic strong phrase!"
const expiry=()=>Date.now()+3600_000
const payload=(businessId:string)=>({schema:2,capabilities:{recipes:true,inventory:true,menus:true},userId:mock.userId,businessId,epoch:"verified-epoch",createdAt:Date.now(),expiresAt:expiry(),recipes:[{name:"Private recipe"}],inventory:[],menus:[]})
let requests:string[]
async function waitFor(fn:()=>boolean){
  for(let n=0;n<40&&!fn();n++)await act(async()=>{await new Promise(r=>setTimeout(r,25))})
  expect(fn()).toBe(true)
}
const toggle=()=>node.querySelector<HTMLButtonElement>('[role="switch"]')!
async function click(el:HTMLElement){await act(async()=>el.click())}
function button(name:string){const found=Array.from(node.querySelectorAll<HTMLButtonElement>("button")).find(x=>x.textContent===name);expect(found).toBeTruthy();return found!}
async function fill(input:HTMLInputElement,value:string){
  await act(async()=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,value)
    input.dispatchEvent(new Event("input",{bubbles:true}))
  })
}
beforeEach(()=>{
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
  mock.userId="owner";mock.member=false;mock.signal.mockClear();mock.fact.mockClear();mock.seen=false;requests=[]
  node=document.createElement("div");document.body.appendChild(node);root=createRoot(node)
  vi.stubGlobal("indexedDB",new IDBFactory());vi.stubGlobal("crypto",webcrypto)
  vi.stubGlobal("fetch",vi.fn(async (raw:string)=>{
    const u=new URL(raw,"http://127.0.0.1")
    requests.push(u.search)
    const b=u.searchParams.get("business")!
    return new Response(JSON.stringify(u.searchParams.has("check")?{userId:mock.userId,businessId:b,epoch:"verified-epoch"}:payload(b)),{status:200})
  }))
})
afterEach(()=>{act(()=>root.unmount());node.remove();vi.unstubAllGlobals()})

describe("private offline Settings switch",()=>{
  it("is opt-in only, never stores a phrase, renews explicitly, turns off only the encrypted device copy",async()=>{
    await act(async()=>root.render(<OfflineSnapshotSettings businessId="main"/>))
    await waitFor(()=>!!toggle())
    expect(toggle().getAttribute("aria-checked")).toBe("false")
    expect(requests.every(q=>q.includes("check=1"))).toBe(true)
    await click(toggle())
    expect(toggle().getAttribute("aria-checked")).toBe("false")
    expect(node.querySelectorAll('input[type="password"]').length).toBe(2)
    expect(button("Guardar copia cifrada").disabled).toBe(true)
    await click(button("Cancelar"))
    expect(node.querySelectorAll('input[type="password"]').length).toBe(0)
    expect(requests.every(q=>q.includes("check=1"))).toBe(true)
    await click(toggle())
    const [one,two]=Array.from(node.querySelectorAll<HTMLInputElement>('input[type="password"]'))
    await fill(one,phrase);await fill(two,phrase)
    expect(button("Guardar copia cifrada").disabled).toBe(false)
    await click(button("Guardar copia cifrada"))
    await waitFor(()=>toggle()?.getAttribute("aria-checked")==="true")
    expect(node.querySelectorAll('input[type="password"]').length).toBe(0)
    expect(await unlockSnapshot("main",phrase)).toMatchObject({recipes:[{name:"Private recipe"}]})
    expect(JSON.stringify(await snapshotStatus("main","owner"))).not.toContain(phrase)
    expect(mock.fact).toHaveBeenCalledWith("owner","main","offline-copy-opened")
    await click(button("Renovar copia"))
    expect(toggle().getAttribute("aria-checked")).toBe("true")
    expect(Array.from(node.querySelectorAll<HTMLInputElement>('input[type="password"]')).map(el=>el.value)).toEqual(["",""])
    await click(button("Cancelar"))
    await click(toggle())
    await waitFor(()=>toggle()?.getAttribute("aria-checked")==="false")
    expect(await snapshotStatus("main","owner")).toBeNull()
    await expect(unlockSnapshot("main",phrase)).rejects.toThrow("no_snapshot")
    expect(requests.filter(q=>!q.includes("check=1"))).toEqual(["?business=main"])
  })
  it("does not render a setting or request a snapshot for teammates or previews",async()=>{
    mock.member=true
    await act(async()=>root.render(<><OfflineSnapshotSettings businessId="named"/><OfflineSnapshotAdviceSignal businessId="named"/></>))
    expect(node.children).toHaveLength(0)
    expect(requests).toEqual([])
    expect(mock.signal).toHaveBeenLastCalledWith(expect.objectContaining({id:"cuenta-07",when:false}))
  })
  it("fails closed when the owner verification endpoint denies the workspace",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify({error:"forbidden"}),{status:403})))
    await act(async()=>root.render(<OfflineSnapshotSettings businessId="locked"/>))
    await act(async()=>{await new Promise(r=>setTimeout(r,50))})
    expect(node.children).toHaveLength(0)
    expect(await snapshotStatus("locked","owner")).toBeNull()
  })
  it("keeps the Dashboard quiet, registering only scoped optional guidance pointing to Settings",async()=>{
    await act(async()=>root.render(<OfflineSnapshotAdviceSignal businessId="named"/>))
    await waitFor(()=>mock.signal.mock.calls.some(([props])=>props.when))
    expect(node.children).toHaveLength(0)
    expect(mock.signal).toHaveBeenLastCalledWith({id:"cuenta-07",when:true,selector:"[data-offline-settings-link]"})
    expect(focalFor("cuenta-07","/dashboard")).toBe("[data-offline-settings-link]")
    expect(focalFor("cuenta-07","/business/named")).toBe("[data-offline-settings-link]")
    expect(requests).toEqual(["?business=named&check=1"])
    mock.seen=true
    await act(async()=>window.dispatchEvent(new Event("gm:contextual-guidance:changed")))
    expect(mock.signal).toHaveBeenLastCalledWith(expect.objectContaining({when:false}))
  })
})
