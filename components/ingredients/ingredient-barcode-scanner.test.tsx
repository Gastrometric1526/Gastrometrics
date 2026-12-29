import {act} from "react"
import {createRoot,type Root} from "react-dom/client"
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import es from "@/lib/i18n/locales/es"
import {SCANNER_PROVIDER_COPY} from "@/lib/i18n/scanner-provider-copy"
import type {Ingredient} from "@/types/ingredient"
import type {BarcodeCatalogRequest,BarcodeProviderRow} from "@/lib/barcode-catalog-contract"
const state=vi.hoisted(()=>({call:vi.fn(),providers:[] as BarcodeProviderRow[],businessId:"business",allowed:true,authEvent:undefined as undefined|((_event:string,session:{user:{id:string}}|null)=>void)}))
const t=(key:keyof typeof es)=>es[key]??key
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t,language:"es"})}))
vi.mock("@/lib/storage/barcode-catalog",()=>({barcodeCatalog:state.call}))
vi.mock("@/lib/plan-access",()=>({hasFeatureAccess:()=>state.allowed}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>({auth:{onAuthStateChange:(fn:typeof state.authEvent)=>{state.authEvent=fn;return {data:{subscription:{unsubscribe:vi.fn()}}}}}})}))
vi.mock("@/hooks/use-toast",()=>({useToast:()=>({toast:vi.fn()})}))
import {IngredientBarcodeScanner} from "./ingredient-barcode-scanner"
;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
let host:HTMLElement,root:Root
const ingredient=(name:string,supplier:string)=>({id:name,name,supplier,unit:"gramos",pricing:{purchasePrice:10,netContent:100,pricePerUnit:.1}} as Ingredient)
const ingredients=[ingredient("A","Metro"),ingredient("B","metro"),ingredient("C","Local"),ingredient("D","Proveedor general")]
const row=(id:string,name:string):BarcodeProviderRow=>({id,name,created_at:"2026-12-27T00:00:00Z",archived_at:null})
const render=(props:Partial<Parameters<typeof IngredientBarcodeScanner>[0]>={})=>act(()=>root.render(<IngredientBarcodeScanner key={props.businessId??"business"} userId="user" businessId="business" ingredients={ingredients} {...props}/>))
const dialog=()=>document.querySelector('[data-testid="ingredient-scanner-provider-dialog"]')
const selector=()=>dialog()?.querySelector<HTMLSelectElement>("select")
const click=async(el:HTMLElement|null|undefined)=>{expect(el).toBeTruthy();await act(async()=>el!.click())}
const button=(name:string)=>Array.from(dialog()?.querySelectorAll<HTMLButtonElement>("button")??[]).find(b=>b.textContent?.trim()===name)
const open=async()=>click(host.querySelector<HTMLElement>('[data-testid="ingredient-scanner-provider"]'))
const select=async(value:string)=>{expect(selector()).toBeTruthy();await act(async()=>{selector()!.value=value;selector()!.dispatchEvent(new Event("change",{bubbles:true}))})}
const apply=async()=>click(button(SCANNER_PROVIDER_COPY.es.apply))
beforeEach(()=>{
 host=document.createElement("div");document.body.appendChild(host);root=createRoot(host)
 state.providers=[];state.businessId="business";state.allowed=true;state.call.mockReset();state.authEvent=undefined
 state.call.mockImplementation(async(req:BarcodeCatalogRequest)=>{
  if(req.op==="list")return {providers:state.providers,presentations:[],aliases:[],associations:[],version:1,businessId:state.businessId}
  if(req.op==="createProvider"){state.providers=[...state.providers,row(req.operationId,req.name)];return {status:"saved",id:req.operationId,archived:false}}
  throw Error("unexpected call")
 })
})
afterEach(()=>{act(()=>root.unmount());host.remove()})
describe("optional supplier modal in the ingredient scanner",()=>{
 it("shows deduplicated supplier values from ingredient rows and reuses an existing scoped canonical id on confirmation",async()=>{
  state.providers=[row("canonical","Metro")]
  render();expect(state.call).not.toHaveBeenCalled();await open()
  expect(dialog()).not.toBeNull();expect(Array.from(selector()!.options).map(o=>o.value)).toEqual(["","name:local","id:canonical"])
  expect(state.call.mock.calls.every(([req])=>req.businessId==="business"&&req.expectedUserId==="user")).toBe(true)
  await select("id:canonical");expect(state.call.mock.calls.some(([req])=>req.op==="createProvider")).toBe(false)
  await apply();expect(dialog()).toBeNull();expect(host.querySelector('[data-testid="ingredient-scanner-provider-name"]')?.textContent).toBe("Metro")
  expect(state.call.mock.calls.some(([req])=>req.op==="createProvider")).toBe(false)
 })
 it("only creates a canonical provider for an ingredient supplier after explicit apply, then reuses that ID",async()=>{
  render();await open();await select("name:local");expect(state.providers).toHaveLength(0)
  await click(button(t("common_cancel")));expect(state.providers).toHaveLength(0)
  await open();await select("name:local");await apply()
  expect(state.providers).toHaveLength(1);const id=state.providers[0].id
  expect(state.providers[0].name).toBe("Local");expect(host.querySelector('[data-testid="ingredient-scanner-provider-name"]')?.textContent).toBe("Local")
  await open();expect(selector()!.value).toBe(`id:${id}`);await apply();expect(state.providers).toHaveLength(1)
 })
 it("closes on Escape during a slow provider list, aborts it, and ignores a late reply on reopen",async()=>{
  let firstResolve!:(value:unknown)=>void,secondResolve!:(value:unknown)=>void
  state.call.mockImplementationOnce(()=>new Promise(resolve=>{firstResolve=resolve}))
  state.call.mockImplementationOnce(()=>new Promise(resolve=>{secondResolve=resolve}))
  render();await open()
  const firstSignal=state.call.mock.calls[0][1] as AbortSignal
  expect(selector()?.disabled).toBe(true)
  await act(async()=>document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true})))
  expect(dialog()).toBeNull();expect(firstSignal.aborted).toBe(true)
  await open();const secondSignal=state.call.mock.calls[1][1] as AbortSignal
  expect(secondSignal.aborted).toBe(false)
  await act(async()=>firstResolve({providers:[row("stale","Old")],businessId:"business"}))
  expect(selector()?.disabled).toBe(true);expect(Array.from(selector()!.options).map(o=>o.value)).not.toContain("id:stale")
  await act(async()=>secondResolve({providers:[row("fresh","New")],businessId:"business"}))
  expect(selector()?.disabled).toBe(false);expect(Array.from(selector()!.options).map(o=>o.value)).toContain("id:fresh")
  expect(state.call.mock.calls.every(([req])=>req.op==="list")).toBe(true)
 })
 it("allows Cancel while loading and suppresses canceled request failures",async()=>{
  let reject!:(reason:Error)=>void
  state.call.mockImplementationOnce(()=>new Promise((_resolve,fail)=>{reject=fail}))
  render();await open();const signal=state.call.mock.calls[0][1] as AbortSignal
  expect(button(t("common_cancel"))?.disabled).toBe(false)
  await click(button(t("common_cancel")));expect(dialog()).toBeNull();expect(signal.aborted).toBe(true)
  await open();expect(selector()?.disabled).toBe(false)
  await act(async()=>reject(Error("aborted")))
  expect(dialog()?.querySelector('[role="alert"]')).toBeNull();expect(selector()?.disabled).toBe(false)
 })
 it("also closes with the X during read-only loading",async()=>{
  state.call.mockImplementationOnce(()=>new Promise(()=>{}));render();await open()
  const signal=state.call.mock.calls[0][1] as AbortSignal
  await click(button(t("common_close")));expect(dialog()).toBeNull();expect(signal.aborted).toBe(true)
 })
 it("blocks dismissal and duplicate applying only during an explicitly confirmed save",async()=>{
  state.providers=[row("canonical","Metro")];render();await open();await select("id:canonical")
  let resolveSave!:(value:unknown)=>void
  state.call.mockImplementationOnce(()=>new Promise(resolve=>{resolveSave=resolve}))
  await apply();expect(button(t("common_cancel"))?.disabled).toBe(true)
  expect(button(SCANNER_PROVIDER_COPY.es.apply)?.disabled).toBe(true)
  await act(async()=>document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true})))
  expect(dialog()).not.toBeNull();expect(state.call.mock.calls).toHaveLength(2)
  await act(async()=>resolveSave({providers:state.providers,businessId:"business"}))
  expect(dialog()).toBeNull();expect(host.querySelector('[data-testid="ingredient-scanner-provider-name"]')?.textContent).toBe("Metro")
 })
 it("aborts a pending list if the authorization state or availability changes",async()=>{
  let resolve!:(value:unknown)=>void
  state.call.mockImplementationOnce(()=>new Promise(done=>{resolve=done}))
  render();await open();const signal=state.call.mock.calls[0][1] as AbortSignal
  render({disabled:true});expect(dialog()).toBeNull();expect(signal.aborted).toBe(true)
  render({disabled:false});await open();expect(selector()?.disabled).toBe(false)
  await act(async()=>resolve({providers:[row("stale","Old")],businessId:"business"}))
  expect(Array.from(selector()!.options).map(o=>o.value)).not.toContain("id:stale")
  await click(button(t("common_cancel")))
  state.call.mockImplementationOnce(()=>new Promise(()=>{}));await open();const authSignal=state.call.mock.calls.at(-1)![1] as AbortSignal
  await act(async()=>state.authEvent?.("SIGNED_OUT",null));expect(dialog()).toBeNull();expect(authSignal.aborted).toBe(true)
 })
 it("fails closed if the provider list belongs to another business or supplier disappears before confirmation",async()=>{
  render();state.businessId="other";await open();expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(t("barcode_catalog_error"));expect(selector()).toBeNull()
  await act(async()=>state.authEvent?.("SIGNED_OUT",null));expect(dialog()).toBeNull();expect(state.providers).toHaveLength(0)
  // New mount under the authorized scope, not the previous catalog.
  state.businessId="business";render({businessId:"business-two"});state.businessId="business-two";await open();await select("name:local")
  render({businessId:"business-two",ingredients:[ingredients[0]]});await apply()
  expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(SCANNER_PROVIDER_COPY.es.unavailable);expect(state.providers).toHaveLength(0)
 })
})
