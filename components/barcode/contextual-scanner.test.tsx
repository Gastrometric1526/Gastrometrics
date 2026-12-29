import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import es from "@/lib/i18n/locales/es"
import { ContextualScannerButton, type ScannerAdapter, type ScannerCandidate, type ScannerCommitResult } from "./contextual-scanner"
import type { BarcodeIdentity } from "@/lib/barcode/identity"
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t:(k:keyof typeof es)=>es[k]??k,language:"es"})}))
;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
const id:BarcodeIdentity={kind:"gtin",canonical:"00040063813339",format:"manual",requiresQuantity:false}
const candidate:ScannerCandidate={id:"oil",label:"Aceite",presentation:"Botella 500 ml",presentationId:"bottle",baseUnit:"ml",factor:500}
let root:Root,host:HTMLElement
const findButton=(name:string)=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent?.trim()===name)
const click=async(name:string)=>{const b=findButton(name);expect(b).toBeTruthy();expect(b?.disabled).toBe(false);await act(async()=>b!.click())}
const input=async(selector:string,value:string)=>{
  const field=document.querySelector<HTMLInputElement>(selector)
  expect(field).toBeTruthy()
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(field,value);field!.dispatchEvent(new Event("input",{bubbles:true}))})
}
const submitCode=async()=>{await input("#scanner-code","4006381333931");await act(async()=>document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})))}
const dialog=()=>document.querySelector('[data-testid="scanner-dialog"]')
let adapter:ScannerAdapter, decoder:NonNullable<Parameters<typeof ContextualScannerButton>[0]["decoder"]>, cameraStart:ReturnType<typeof vi.fn<(video:HTMLVideoElement)=>Promise<void>>>, cameraStop:ReturnType<typeof vi.fn<()=>void>>, cameraEmit:((v:BarcodeIdentity)=>void)|undefined
function render(props:Partial<Parameters<typeof ContextualScannerButton>[0]>={}){act(()=>root.render(<ContextualScannerButton adapter={adapter} decoder={decoder} {...props}/>))}
beforeEach(()=>{
  host=document.createElement("div");document.body.appendChild(host);root=createRoot(host)
  cameraStart=vi.fn<(video:HTMLVideoElement)=>Promise<void>>(async()=>{});cameraStop=vi.fn<()=>void>()
  decoder={normalize:vi.fn(async()=>id),photo:vi.fn(async()=>id),camera:vi.fn<typeof decoder.camera>(async cb=>{cameraEmit=cb;return {start:cameraStart,pause:vi.fn(),resume:vi.fn(),stop:cameraStop}})}
  adapter={kind:"inventory",scopeKey:"a:main:global",label:"Inventario global",lookup:vi.fn<ScannerAdapter["lookup"]>(async()=>({kind:"matched",candidates:[candidate]})),confirm:vi.fn(async()=>({status:"confirmed"} as ScannerCommitResult))}
})
afterEach(()=>{act(()=>root.unmount());host.remove();cameraEmit=undefined})
describe("contextual barcode dialog",()=>{
  it("a confirmed quick-entry next request reopens the picker, even after a brief disabled load, without turning on camera",async()=>{
    render({openRequest:0});expect(dialog()).toBeNull()
    render({openRequest:1,disabled:true});expect(dialog()).toBeNull()
    render({openRequest:1,disabled:false});expect(dialog()).not.toBeNull()
    expect(decoder.camera).not.toHaveBeenCalled()
  })
  it("only requests camera after explicit click; lookup and summary never commit, physical quantity and inventory duplicate replacement confirmed once",async()=>{
    render();expect(decoder.camera).not.toHaveBeenCalled();await click(es.scanner_open)
    expect(decoder.camera).not.toHaveBeenCalled();await click(es.scanner_camera);expect(cameraStart).toHaveBeenCalledOnce()
    await act(async()=>cameraEmit!(id));expect(cameraStop).toHaveBeenCalledOnce()
    await input("#scanner-qty","2");expect(dialog()?.textContent).toContain("1000")
    await click(es.scanner_next);expect(adapter.confirm).not.toHaveBeenCalled()
    await submitCode();await input("#scanner-qty","3")
    expect(findButton(es.scanner_finish)?.disabled).toBe(true)
    await click(es.scanner_replace);await click(es.scanner_finish)
    expect(dialog()?.textContent).toContain("1500");expect(adapter.confirm).not.toHaveBeenCalled()
    await click(es.scanner_confirm)
    expect(adapter.confirm).toHaveBeenCalledWith([expect.objectContaining({quantity:3,unitMode:"presentation",baseQuantity:1500})],expect.any(String))
    expect(dialog()).toBeNull()
  })
  it("opens a dedicated scan workspace, shows the guide only while camera is active and stops without losing the draft",async()=>{
    render();await click(es.scanner_open)
    expect(dialog()?.getAttribute("data-scanner-screen")).toBe("scan")
    expect(dialog()?.getAttribute("data-camera-active")).toBe("false")
    expect(decoder.camera).not.toHaveBeenCalled()
    await click(es.scanner_camera)
    expect(dialog()?.getAttribute("data-camera-active")).toBe("true")
    expect(dialog()?.querySelector('[data-testid="scanner-viewfinder"]')?.className).toBe("gm-scanner-viewfinder")
    expect(dialog()?.querySelector('[data-testid="scanner-frame"]')?.getAttribute("aria-hidden")).toBe("true")
    expect(dialog()?.textContent).toContain(es.scanner_frame_hint)
    await click(es.scanner_stop_camera)
    expect(cameraStop).toHaveBeenCalledOnce()
    expect(dialog()?.getAttribute("data-camera-active")).toBe("false")
    expect(dialog()?.querySelector('[data-testid="scanner-viewfinder"]')?.className).toBe("hidden")
    await submitCode();await click(es.scanner_finish)
    expect(dialog()?.getAttribute("data-scanner-screen")).toBe("review")
    expect(adapter.confirm).not.toHaveBeenCalled()
  })
  it("requires a real choice, handles unknown/archived without auto-creation and locks variable quantity until input",async()=>{
    adapter.lookup=vi.fn<ScannerAdapter["lookup"]>(async()=>({kind:"ambiguous",candidates:[candidate,{...candidate,id:"other",label:"Otro"}]}))
    decoder.normalize=vi.fn(async()=>({...id,requiresQuantity:true}))
    render();await click(es.scanner_open);await submitCode()
    expect(findButton(es.scanner_finish)).toBeUndefined()
    const select=Array.from(document.querySelectorAll("button")).find(b=>b.textContent?.includes("Aceite"))
    await act(async()=>select!.click())
    expect(findButton(es.scanner_finish)?.disabled).toBe(true)
    expect(document.querySelector<HTMLSelectElement>("#scanner-mode")?.value).toBe("base")
    await input("#scanner-qty","0");await click(es.scanner_finish)
    await click(es.scanner_confirm)
    expect(adapter.confirm).toHaveBeenCalledWith([expect.objectContaining({quantity:0,baseQuantity:0,unitMode:"base"})],expect.any(String))
  })
  it("preserves uncertain operation ID and edited summary for idempotent retry; closes camera on scope change",async()=>{
    const confirm=vi.fn<ScannerAdapter["confirm"]>().mockResolvedValueOnce({status:"uncertain"}).mockResolvedValueOnce({status:"confirmed"})
    adapter.confirm=confirm
    render();await click(es.scanner_open);await submitCode();await click(es.scanner_finish)
    await input("#scanner-summary-0","3");await click(es.scanner_confirm)
    expect(dialog()?.textContent).toContain(es.scanner_error_uncertain)
    expect(document.querySelector<HTMLInputElement>("#scanner-summary-0")?.disabled).toBe(true)
    await click(es.scanner_retry)
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1])
    expect(confirm.mock.calls[0][0][0].baseQuantity).toBe(1500)
    await click(es.scanner_open);await click(es.scanner_camera)
    render({adapter:{...adapter,scopeKey:"other:global"}})
    expect(cameraStop).toHaveBeenCalledOnce();expect(dialog()).toBeNull()
  })
  it("omits a scanner entry point with no authorized adapter; unknown and archived codes cannot apply",async()=>{
    render({adapter:null});expect(findButton(es.scanner_open)).toBeUndefined()
    adapter.lookup=vi.fn<ScannerAdapter["lookup"]>(async()=>({kind:"unknown"}));render();await click(es.scanner_open);await submitCode()
    expect(dialog()?.textContent).toContain(es.scanner_unknown)
    expect(findButton(es.scanner_link)).toBeUndefined();expect(findButton(es.scanner_confirm)).toBeUndefined()
    await click(es.scanner_skip)
    adapter.lookup=vi.fn<ScannerAdapter["lookup"]>(async()=>({kind:"unavailable",reason:"archived"}))
    await submitCode();expect(dialog()?.textContent).toContain(es.scanner_unavailable_archived)
    expect(adapter.confirm).not.toHaveBeenCalled()
  })
  it("parks an unknown code for the real creation form without committing and never loses a nonempty scan draft",async()=>{
    adapter={...adapter,kind:"catalog",unknownActions:["link","create"],parkCreate:vi.fn(()=>true),resolveUnknown:vi.fn(async()=>({kind:"unknown" as const})),lookup:vi.fn<ScannerAdapter["lookup"]>(async()=>({kind:"unknown"}))}
    render();await click(es.scanner_open);await submitCode()
    await click(es.scanner_create)
    expect(adapter.parkCreate).toHaveBeenCalledWith(id,"manual")
    expect(adapter.confirm).not.toHaveBeenCalled();expect(dialog()).toBeNull()
    adapter.lookup=vi.fn<ScannerAdapter["lookup"]>().mockResolvedValueOnce({kind:"matched",candidates:[candidate]}).mockResolvedValueOnce({kind:"unknown"})
    await click(es.scanner_open);await submitCode();await click(es.scanner_next);await submitCode()
    expect(findButton(es.scanner_create)).toBeUndefined()
    expect(adapter.confirm).not.toHaveBeenCalled()
  })
  it("preserves camera as the read method for an unknown barcode and does not commit it", async()=>{
    const parkCreate=vi.fn(()=>true)
    adapter={...adapter,kind:"catalog",unknownActions:["create"],parkCreate,lookup:vi.fn<ScannerAdapter["lookup"]>(async()=>({kind:"unknown"}))}
    render();await click(es.scanner_open);await click(es.scanner_camera)
    await act(async()=>cameraEmit!(id));await click(es.scanner_create)
    expect(parkCreate).toHaveBeenCalledWith(id,"camera")
    expect(adapter.confirm).not.toHaveBeenCalled()
  })
  it("preserves photo as the read method for an unknown barcode", async()=>{
    const parkCreate=vi.fn(()=>true)
    adapter={...adapter,kind:"catalog",unknownActions:["create"],parkCreate,lookup:vi.fn<ScannerAdapter["lookup"]>(async()=>({kind:"unknown"}))}
    render();await click(es.scanner_open)
    const file=dialog()!.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(file,"files",{value:[new File(["sample"],"scan.png",{type:"image/png"})]})
    await act(async()=>file.dispatchEvent(new Event("change",{bubbles:true})))
    await click(es.scanner_create)
    expect(parkCreate).toHaveBeenCalledWith(id,"photo")
    expect(adapter.confirm).not.toHaveBeenCalled()
  })
  it("searches all 1,634 explicitly offered candidates without rendering a giant list or guessing",async()=>{
    adapter.lookup=vi.fn<ScannerAdapter["lookup"]>(async()=>({kind:"ambiguous",candidates:Array.from({length:1634},(_,i)=>({...candidate,id:"i"+i,label:"Ingrediente "+String(i).padStart(4,"0")}))}))
    render();await click(es.scanner_open);await submitCode()
    expect(dialog()?.textContent).toContain("1634 resultados")
    expect(Array.from(document.querySelectorAll("button")).filter(b=>b.textContent?.startsWith("Ingrediente "))).toHaveLength(12)
    await input("#scanner-candidate-query","1633")
    expect(dialog()?.textContent).toContain("1 resultados")
    const matching=Array.from(document.querySelectorAll("button")).filter(b=>b.textContent?.startsWith("Ingrediente "))
    expect(matching).toHaveLength(1);expect(matching[0].textContent).toContain("1633")
    await act(async()=>matching[0].click());expect(adapter.confirm).not.toHaveBeenCalled()
  })
})
