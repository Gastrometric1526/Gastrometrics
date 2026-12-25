import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import es from "@/lib/i18n/locales/es"
import { QuickScannedIngredient } from "./quick-scanned-ingredient"
import type { BarcodeIdentity } from "@/lib/barcode/identity"

const mock=vi.hoisted(()=>({catalog:vi.fn(),fetch:vi.fn(),save:vi.fn(),done:vi.fn(),close:vi.fn(),advanced:vi.fn()}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t:(k:keyof typeof es)=>es[k]??k,language:"es"})}))
vi.mock("@/lib/storage/barcode-catalog",()=>({barcodeCatalog:mock.catalog}))
vi.mock("@/lib/plan-access",()=>({hasFeatureAccess:()=>true}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>({auth:{getUser:async()=>({data:{user:{id:"owner"}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe:()=>{}}}})}})}))
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
const id:BarcodeIdentity={kind:"gtin",canonical:"04006381333931",format:"EAN13",requiresQuantity:false}
let host:HTMLElement,root:Root
const input=async(selector:string,value:string)=>{
 const field=document.querySelector<HTMLInputElement>(selector)
 expect(field).toBeTruthy()
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(field,value);field!.dispatchEvent(new Event("input",{bubbles:true}))})
}
const button=(label:string)=>[...document.querySelectorAll("button")].find(b=>b.textContent?.trim()===label)
const click=async(label:string)=>{const b=button(label);expect(b).toBeTruthy();expect(b?.disabled).toBe(false);await act(async()=>b!.click())}
const choose=async(selector:string,value:string)=>{const field=document.querySelector<HTMLSelectElement>(selector)!;await act(async()=>{field.value=value;field.dispatchEvent(new Event("change",{bubbles:true}))})}
const render=async(identity:BarcodeIdentity=id,provider?:{id:string;name:string})=>{
 await act(async()=>root.render(<QuickScannedIngredient pending={{identity,provider}} userId="owner" businessId="biz" ingredients={[]} onSave={mock.save} onAdvanced={mock.advanced} onClose={mock.close} onDone={mock.done}/>))
 await act(async()=>{await new Promise(r=>setTimeout(r,10))})
}
beforeEach(()=>{
 vi.resetAllMocks()
 vi.stubGlobal("fetch",mock.fetch)
 mock.fetch.mockResolvedValue({ok:true,json:async()=>({status:"found",hint:{source:"open-food-facts",code:id.canonical,name:"Test juice",brand:"Test",quantityLabel:"2 × 500 ml",content:{amount:1000,unit:"mililitros"}}})})
 mock.save.mockResolvedValue(undefined)
 mock.catalog.mockImplementation(async(req:any)=>req.op==="resolve"?{status:"unknown",matches:[]}:{status:"confirmed",count:1})
 host=document.createElement("div");document.body.appendChild(host);root=createRoot(host)
})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.unstubAllGlobals()})
describe("quick scanned ingredient",()=>{
 it("hints are separate, no writes before physical confirmation, then links and continues",async()=>{
  await render()
  expect(mock.fetch).toHaveBeenCalledOnce()
  expect(document.querySelector<HTMLInputElement>("#quick-scan-name")?.value).toBe("")
  expect(mock.save).not.toHaveBeenCalled()
  await click(es.quick_scan_use_verified)
  expect(button(es.quick_scan_review_hint)).toBeTruthy()
  expect(button(es.quick_scan_use_verified)).toBeFalsy()
  await click(es.quick_scan_review_hint)
  await click(es.quick_scan_use_verified)
  await input("#quick-scan-price","50")
  await input("#quick-scan-supplier","Actual supplier")
  await click(es.quick_scan_save_next)
  expect(mock.save).toHaveBeenCalledOnce()
  expect(mock.save.mock.calls[0][0]).toMatchObject({name:"Test juice",unit:"mililitros",supplier:"Actual supplier",pricing:{purchasePrice:50,netContent:1000,pricePerUnit:.05}})
  const line=mock.catalog.mock.calls[1][0].lines[0]
  expect(line.createPresentation).toMatchObject({unit:"mililitros",content:1000})
  expect(line.identity).toEqual({kind:"gtin",canonical:id.canonical})
  expect(mock.done).toHaveBeenCalledWith(true)
 })
 it("retries a link without duplicating an already confirmed ingredient or operation ID",async()=>{
  mock.catalog.mockImplementationOnce(async()=>({status:"unknown"})).mockRejectedValueOnce(Error("network"))
  await render()
  await click(es.quick_scan_use_verified);await input("#quick-scan-price","25")
  await click(es.quick_scan_save)
  expect(mock.save).toHaveBeenCalledOnce()
  expect(document.body.textContent).toContain(es.quick_scan_link_retry)
  const first=mock.catalog.mock.calls[1][0]
  await click(es.barcode_catalog_retry)
  expect(mock.save).toHaveBeenCalledOnce()
  expect(mock.catalog.mock.calls[2][0]).toEqual(first)
  expect(mock.done).toHaveBeenCalledWith(false)
 })
 it("manual fallback works without an API result, explicit unit and price required",async()=>{
  mock.fetch.mockResolvedValue({ok:true,json:async()=>({status:"disabled"})})
  await render()
  await input("#quick-scan-name","Manual product")
  await input("#quick-scan-content","300")
  expect(button(es.quick_scan_save)?.disabled).toBe(true)
  await choose("#quick-scan-unit","gramos")
  expect(button(es.quick_scan_save)?.disabled).toBe(true)
  const check=document.querySelector<HTMLInputElement>('input[type="checkbox"]')!
  await act(async()=>check.click())
  await click(es.quick_scan_save)
  expect(mock.save.mock.calls[0][0].pricing).toMatchObject({purchasePrice:0,netContent:300,pricePerUnit:0})
  expect(mock.done).toHaveBeenCalledWith(false)
 })
 it("preserves a manually chosen incompatible unit when using the optional hint",async()=>{
  await render()
  await choose("#quick-scan-unit","gramos")
  await click(es.quick_scan_use_verified)
  expect(document.querySelector<HTMLSelectElement>("#quick-scan-unit")?.value).toBe("gramos")
  expect(document.querySelector<HTMLInputElement>("#quick-scan-content")?.value).toBe("")
  expect(button(es.quick_scan_save)?.disabled).toBe(true)
 })
 it("private barcode never calls the public endpoint",async()=>{
  await render({kind:"private",canonical:"ABC",providerId:"private-provider",market:"DK",format:"private",requiresQuantity:true},{id:"private-provider",name:"Provider"})
  expect(mock.fetch).not.toHaveBeenCalled()
  expect(document.querySelector<HTMLInputElement>("#quick-scan-supplier")?.disabled).toBe(true)
 })
})
