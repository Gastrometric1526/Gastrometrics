import { act } from "react"
import { createRoot,type Root } from "react-dom/client"
import { beforeEach,afterEach,describe,it,expect,vi } from "vitest"
import es from "@/lib/i18n/locales/es"
import { receiptScannerCopy } from "./purchase-receive-scanner-copy"
import { PurchaseReceiveDialog,type PurchaseScannerContext } from "./purchase-receive-dialog"
import type { PurchaseOrder,PurchaseReceipt } from "@/types/purchase-order"
const mocks=vi.hoisted(()=>({getUser:vi.fn(),resolve:vi.fn(),active:true}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>({auth:{getUser:mocks.getUser}})}))
vi.mock("@/lib/storage/barcode-catalog",()=>({resolveCatalogBarcode:mocks.resolve}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({language:"es",t:(k:keyof typeof es)=>es[k]??k})}))
;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
const order:PurchaseOrder={id:"purchase",name:"Synthetic order",number:3,date:"2026-12-24",recipes:[],total:100,status:"ordered",items:[
  {id:"line-a",ingredientId:"oil",name:"Aceite",unit:"litros",totalQuantity:3,costPerUnit:10,purchaseCost:30,quantityToBuy:3,supplier:"A"},
  {id:"line-b",ingredientId:"oil",name:"Aceite",unit:"litros",totalQuantity:4,costPerUnit:10,purchaseCost:40,quantityToBuy:4,supplier:"A"},
  {id:"line-c",ingredientId:"flour",name:"Harina",unit:"kilogramos",totalQuantity:3,costPerUnit:10,purchaseCost:30,quantityToBuy:3,supplier:"A"}
]}
const match={aliasId:"alias-1",label:"Aceite",ingredientId:"oil",productId:null,recipeId:null,presentationId:"pack-1",unit:"mililitros",content:500,ingredientUnit:"litros",requiresQuantity:false,archived:false,kind:"gtin",canonical:"04006381333931"}
const context:PurchaseScannerContext={userId:"owner",businessId:"business-1",active:()=>mocks.active}
let root:Root,host:HTMLDivElement
const onConfirm=vi.fn<(receipt:PurchaseReceipt,operationId?:string)=>Promise<void>>(),onOpenChange=vi.fn()
function render(ctx:PurchaseScannerContext|null=context,nextOrder=order){act(()=>root.render(<PurchaseReceiveDialog order={nextOrder} open onOpenChange={onOpenChange} onConfirm={onConfirm} scannerContext={ctx??undefined}/>))}
const receiver=()=>document.querySelector('[data-testid="receive-dialog"]')
const scanner=()=>document.querySelector('[data-testid="scanner-dialog"]')
const lines=()=>[...document.querySelectorAll('[data-testid="receive-line"]')]
const btn=(container:Element|null,text:string)=>[...(container?.querySelectorAll("button")??[])].find(b=>b.textContent?.trim()===text)
const click=async(element:HTMLElement|undefined|null)=>{expect(element).toBeTruthy();await act(async()=>element!.click())}
const input=async(field:HTMLInputElement|null|undefined,value:string)=>{expect(field).toBeTruthy();await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(field,value);field!.dispatchEvent(new Event("input",{bubbles:true}))})}
const review=()=>[...receiver()!.querySelectorAll("label")].find(l=>l.textContent?.includes(receiptScannerCopy.es.reviewCheck))?.querySelector("input")
const submitAndWaitForReview=async()=>{
  await act(async()=>{scanner()?.querySelector("form")?.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))})
  await vi.waitFor(async()=>{await act(async()=>{});expect(scanner()?.getAttribute("data-scanner-screen")).toBe("review");expect(scanner()?.textContent).not.toContain(es.scanner_working)},{timeout:2500,interval:25})
}
const lookup=async()=>{await click(document.querySelector<HTMLButtonElement>('[data-testid="scanner-open-receiving"]'));await input(document.querySelector<HTMLInputElement>("#scanner-code"),"4006381333931");await submitAndWaitForReview()}
const choose=async(which:number)=>{const b=[...scanner()!.querySelectorAll("button")].find(b=>b.textContent?.includes("Línea "+which+" ·"));await click(b)}
const finish=async(q:string)=>{await input(document.querySelector<HTMLInputElement>("#scanner-qty"),q);await click(btn(scanner(),es.scanner_finish));await click(btn(scanner(),es.scanner_confirm))}
beforeEach(()=>{
  vi.resetAllMocks();mocks.active=true;mocks.getUser.mockResolvedValue({data:{user:{id:"owner"}},error:null});mocks.resolve.mockResolvedValue({status:"matched",matches:[match]});onConfirm.mockResolvedValue(undefined)
  host=document.createElement("div");document.body.appendChild(host);root=createRoot(host)
})
afterEach(()=>{act(()=>root.unmount());host.remove()})
describe("actual purchase receipt dialog with contextual scanner",()=>{
  it("stages only an explicitly selected duplicate order line; preserves untouched manual quantity, invoice and exact physical pack without inventing price",async()=>{
    render()
    await input(lines()[2].querySelectorAll("input")[0],"7")
    await input(document.querySelector<HTMLInputElement>("#receive-invoice"),"INV-001")
    await lookup();expect(scanner()?.textContent).toContain("Línea 1 · Aceite");expect(scanner()?.textContent).toContain("Línea 2 · Aceite")
    await choose(2);expect(document.querySelector<HTMLSelectElement>("#scanner-mode")?.value).toBe("presentation")
    await finish("2")
    expect(onConfirm).not.toHaveBeenCalled();expect(scanner()).toBeNull()
    expect(lines()[0].querySelectorAll("input")[0].value).toBe("3")
    expect(lines()[1].querySelectorAll("input")[0].value).toBe("1")
    expect(lines()[2].querySelectorAll("input")[0].value).toBe("7")
    expect(lines()[1].querySelectorAll("input")[1].value).toBe("")
    expect(lines()[1].querySelector<HTMLInputElement>('input[type=checkbox]')?.checked).toBe(false)
    expect(receiver()?.querySelector('[data-testid="receipt-unpriced-warning"]')).toBeTruthy()
    expect(receiver()?.querySelector<HTMLButtonElement>('[data-testid="receive-confirm"]')?.disabled).toBe(true)
    await click(review());await click(receiver()?.querySelector('[data-testid="receive-confirm"]') as HTMLButtonElement)
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({invoiceNumber:"INV-001",lines:[
      {key:"line-a",quantity:3,unitCost:10},
      {key:"line-b",quantity:1,unitCost:0,priceKnown:false,presentationSnapshot:{id:"pack-1",unit:"mililitros",content:500,packs:2}},
      {key:"line-c",quantity:7,unitCost:10},
    ]}),expect.any(String))
    expect(mocks.resolve).toHaveBeenCalledWith(expect.objectContaining({context:"purchase",businessId:"business-1",op:"resolve"}))
  })
  it("manual editing after a scan clears pack inference, confirmed actual price is stored and uncertain retry preserves exact payload",async()=>{
    render();await lookup();await choose(1);await finish("2")
    await input(lines()[0].querySelectorAll("input")[0],"1.5")
    await input(lines()[0].querySelectorAll("input")[1],"12.5")
    expect(lines()[0].textContent).toContain(receiptScannerCopy.es.mixed)
    expect(receiver()?.querySelector('[data-testid="receipt-unpriced-warning"]')).toBeNull()
    await click(review())
    onConfirm.mockRejectedValueOnce(Error("receipt_uncertain")).mockResolvedValueOnce(undefined)
    await click(receiver()?.querySelector('[data-testid="receive-confirm"]') as HTMLButtonElement)
    expect(receiver()?.textContent).toContain(receiptScannerCopy.es.retry)
    expect(lines()[0].querySelectorAll("input")[0].disabled).toBe(true)
    expect(document.querySelector<HTMLInputElement>("#receive-invoice")?.disabled).toBe(true)
    await click(receiver()?.querySelector('[data-testid="receive-confirm"]') as HTMLButtonElement)
    expect(onConfirm.mock.calls[0]).toEqual(onConfirm.mock.calls[1])
    expect(onConfirm.mock.calls[0][0].lines[0]).toEqual({key:"line-a",quantity:1.5,unitCost:12.5})
  })
  it("rejects a name-only/foreign ingredient or incompatible unit without a receipt mutation",async()=>{
    render()
    mocks.resolve.mockResolvedValue({status:"matched",matches:[{...match,ingredientId:"foreign",label:"Aceite"}]})
    await lookup();expect(scanner()?.textContent).toContain(es.scanner_unavailable_scope);expect(btn(scanner(),es.scanner_finish)).toBeUndefined()
    expect(onConfirm).not.toHaveBeenCalled()
  })
  it("rechecks alias/unit and current user on final scanner stage, and never mutates stale scope",async()=>{
    render();await lookup();await choose(1)
    await input(document.querySelector<HTMLInputElement>("#scanner-qty"),"2");await click(btn(scanner(),es.scanner_finish))
    mocks.resolve.mockResolvedValue({status:"matched",matches:[{...match,content:1000}]})
    await click(btn(scanner(),es.scanner_confirm))
    expect(scanner()?.textContent).toContain(es.scanner_error_commit)
    expect(lines()[0].querySelectorAll("input")[0].value).toBe("3");expect(onConfirm).not.toHaveBeenCalled()
  })
  it("does not infer a single pack from mixed presentations on one selected line",async()=>{
    render();await lookup();await choose(1)
    await input(document.querySelector<HTMLInputElement>("#scanner-qty"),"2");await click(btn(scanner(),es.scanner_next))
    mocks.resolve.mockResolvedValueOnce({status:"matched",matches:[{...match,aliasId:"alias-2",presentationId:"pack-2",content:1000,canonical:"05901234123457"}]})
    await input(document.querySelector<HTMLInputElement>("#scanner-code"),"5901234123457")
    await submitAndWaitForReview()
    await choose(1);await input(document.querySelector<HTMLInputElement>("#scanner-qty"),"1")
    await click(btn(scanner(),es.scanner_finish))
    // Revalidation must return each original alias by its own exact canonical code.
    mocks.resolve.mockImplementation(async(req)=>({status:"matched",matches:[req.identity.canonical==="05901234123457"?{...match,aliasId:"alias-2",presentationId:"pack-2",content:1000,canonical:"05901234123457"}:match]}))
    await click(btn(scanner(),es.scanner_confirm))
    expect(scanner()).toBeNull()
    expect(lines()[0].querySelectorAll("input")[0].value).toBe("2")
    expect(lines()[0].textContent).toContain(receiptScannerCopy.es.mixed)
    await click(review());await click(receiver()?.querySelector('[data-testid="receive-confirm"]') as HTMLButtonElement)
    expect(onConfirm.mock.calls[0][0].lines[0]).toEqual({key:"line-a",quantity:2,unitCost:0,priceKnown:false})
  })
  it("blocks scanner staging and final receipt after the authenticated user changes",async()=>{
    render();await lookup();await choose(1)
    await input(document.querySelector<HTMLInputElement>("#scanner-qty"),"2");await click(btn(scanner(),es.scanner_finish))
    mocks.getUser.mockResolvedValue({data:{user:{id:"other"}},error:null})
    await click(btn(scanner(),es.scanner_confirm))
    expect(scanner()?.textContent).toContain(es.scanner_error_commit)
    expect(lines()[0].querySelectorAll("input")[0].value).toBe("3")
    expect(onConfirm).not.toHaveBeenCalled()
  })
  it("preserves legacy manual receipt without scanner context",async()=>{
    render(null);expect(document.querySelector('[data-testid="scanner-open-receiving"]')).toBeNull()
    expect(lines()[0].querySelector('input[type=checkbox]')).toBeNull()
    await input(lines()[0].querySelectorAll("input")[0],"2")
    await click(receiver()?.querySelector('[data-testid="receive-confirm"]') as HTMLButtonElement)
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({lines:[{key:"line-a",quantity:2,unitCost:10},{key:"line-b",quantity:4,unitCost:10},{key:"line-c",quantity:3,unitCost:10}]}),undefined)
  })
})
