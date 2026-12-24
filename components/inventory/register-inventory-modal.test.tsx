import React, {act} from "react"
import {createRoot} from "react-dom/client"
import {beforeEach,test,expect,vi} from "vitest"
import {RegisterInventoryModal} from "@/components/inventory/register-inventory-modal"
import type { Ingredient } from "@/types/ingredient"
import type { BarcodeResolution, CatalogBarcodeIdentity } from "@/lib/barcode-catalog-contract"
const scanMocks=vi.hoisted(()=>({allowed:false,resolve:vi.fn(),session:vi.fn(),metric:vi.fn()}))
vi.mock("@/lib/plan-access",()=>({useFeatureAccess:()=>scanMocks.allowed,hasFeatureAccess:()=>scanMocks.allowed,hasActiveMembership:()=>false}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>({auth:{getUser:scanMocks.session}})}))
vi.mock("@/lib/storage/barcode-catalog",()=>({resolveCatalogBarcode:scanMocks.resolve}))
vi.mock("@/lib/scanner-metrics",()=>({recordScannerMetric:scanMocks.metric}))
vi.mock("@/lib/menus",()=>({fetchMenusForReport:async()=>[]}))
vi.mock("@/lib/storage/recipes",()=>({fetchRecipesForReport:async()=>[]}))
vi.mock("@/lib/storage/stations",()=>({fetchStationsForReport:async()=>({stations:[{id:"hot",name:"Hot",classifications:[],productIds:["onion"]}]})}))


const data = [
 {id:"bottle",name:"Vino de prueba",category:"VINOS",unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:450,purchasePrice:100,pricePerUnit:100/450}},
 {id:"onion",name:"Cebolla prueba",category:"VEGETAL",unit:"kilogramos",presentation:"Bolsa",pricing:{netContent:1,purchasePrice:20,pricePerUnit:20}},
 {id:"salt",name:"Sal prueba",category:"SAL",unit:"gramos",presentation:"Bolsa",pricing:{netContent:100,purchasePrice:10,pricePerUnit:0.1}},
] as Ingredient[]
const inv = data.map((i,n)=>({id:i.id,name:i.name,currentStock:[500,4,50][n]}))
const write = vi.fn(() => { throw new Error("Unexpected stock write before confirmation") })
const readText = vi.fn(async () => "Vino de prueba 1 botella\nCebolla prueba 2 kg\nSal prueba 0 g")

vi.mock("@/contexts/language-context",async()=>{
 const {default:es}=await import("@/lib/i18n/locales/es")
 return {useLanguage:()=>({language:"es",t:(key:keyof typeof es)=>es[key]||key})}
})
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>({user:{id:"test-user",email:"test@invalid.example"}})}))
vi.mock("@/lib/storage/ingredients",()=>({getIngredients:()=>data,saveIngredients:()=>write(),fetchIngredientsForReport:async()=>data}))
vi.mock("@/lib/storage/inventory",()=>({getInventory:()=>inv,getInventoryHistory:()=>[],saveInventory:()=>write(),addInventorySnapshot:()=>write()}))
vi.mock("@/lib/services/activity-log",()=>({logActivity:()=>{},logPriceRuleChanges:()=>{},importFormat:()=>"texto"}))
vi.mock("@/lib/activity-tracker",()=>({ActivityTracker:{addActivity:()=>{}}}))
vi.mock("@/lib/recalculate",()=>({updateIngredientPriceAndRecalculate:async()=>({}),requestSubRecipePricePrompt:()=>{}}))
vi.mock("@/lib/storage/tax-profile",()=>({useTaxProfile:()=>null}))
vi.mock("@/lib/ocr-usage",()=>({useOcrUsage:()=>()=>{}}))
vi.mock("@/lib/file-text",()=>({documentKind:()=>"text",documentText:()=>readText()}))
vi.mock("@/components/info-hint",()=>({InfoHint:()=>null}))
vi.mock("@/components/inventory/weigh-count-popover",()=>({WeighCountPopover:()=>null}))
vi.mock("@/lib/currency",()=>({formatCurrency:String}))
vi.mock("@/hooks/use-toast",()=>({useToast:()=>({toast:vi.fn()})}))

beforeEach(()=>{
 Object.defineProperty(globalThis,"IS_REACT_ACT_ENVIRONMENT",{value:true,writable:true,configurable:true})
 Object.defineProperty(window,"innerWidth",{value:360,writable:true,configurable:true})
 window.matchMedia=vi.fn().mockImplementation(()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}))
 localStorage.clear()
 write.mockClear()
 scanMocks.allowed=false
 scanMocks.resolve.mockReset()
 scanMocks.session.mockReset().mockResolvedValue({data:{user:{id:"test-user"}},error:null})
 scanMocks.metric.mockReset()
 readText.mockReset().mockResolvedValue("Vino de prueba 1 botella\nCebolla prueba 2 kg\nSal prueba 0 g")
})
test("mobile actual component count, parser review, draft reopen",async()=>{
 const rootEl=document.createElement("div");document.body.appendChild(rootEl)
 const root=createRoot(rootEl)
 function App(){const [open,setOpen]=React.useState(true);return <><button onClick={()=>setOpen(true)}>Open test count</button><RegisterInventoryModal open={open} onOpenChange={setOpen} ingredients={data} businessId="test"/></>}
 async function click(text:string){const b=[...document.querySelectorAll("button")].find(b=>b.textContent?.trim()===text);expect(b,text).toBeTruthy();await act(async()=>b!.click())}
 const row=(id:string)=>document.querySelector(`[data-count-mobile-row="${id}"]`) as HTMLElement
 const input=(id:string)=>row(id)?.querySelector("input") as HTMLInputElement
 async function fill(id:string,val:string){await act(async()=>{const el=input(id);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(el,val);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));el.dispatchEvent(new FocusEvent("focusout",{bubbles:true}))})}
 try {
  await act(async()=>root.render(<App/>))
  await click("Siguiente")
  expect(row("bottle").textContent).toContain("Botella")
  expect(input("bottle").value).toBe("")
  await fill("bottle","2");expect(row("bottle").textContent).toContain("1000")
  await fill("bottle","1.5");expect(row("bottle").textContent).toContain("750")
  await fill("bottle","2");await fill("onion","0")
  expect(input("salt").value).toBe("")
  expect(document.querySelector('[data-testid="inventory-count-progress"]')?.textContent).toContain("2 de 3 contados")
  await click("Pendientes");expect(row("bottle")).toBeNull();expect(row("onion")).toBeNull();expect(row("salt")).not.toBeNull()
  await click("Todos")
  const fileInput=document.querySelector('input[type="file"]') as HTMLInputElement
  await act(async()=>{Object.defineProperty(fileInput,"files",{value:[new File(["fixture"],"count.txt",{type:"text/plain"})],configurable:true});fileInput.dispatchEvent(new Event("change",{bubbles:true}))})
  expect(input("salt").value).toBe("")
  await click("Aplicar cantidades revisadas (1)")
  expect(input("salt").value).toBe("0")
  expect(input("bottle").value).toBe("2")
  expect(input("onion").value).toBe("0")
  await click("Guardar borrador")
  await click("Open test count")
  expect(input("bottle").value).toBe("2")
  expect(input("onion").value).toBe("0")
  await click("Revisar conteo")
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("1000")
  expect(write).not.toHaveBeenCalled()
 }finally{await act(async()=>root.unmount());rootEl.remove()}
})

test("large entry point pages all products, searches beyond the first page, and stores only edited IDs",async()=>{
 const rootEl=document.createElement("div");document.body.appendChild(rootEl)
 const root=createRoot(rootEl)
 const large=Array.from({length:1634},(_,i)=>({...data[1],id:`row-${i}`,name:`Producto ${i}`}))
 function App(){const [open,setOpen]=React.useState(true);return <RegisterInventoryModal open={open} onOpenChange={setOpen} ingredients={large} businessId="large"/>}
 const rows=()=>document.querySelectorAll("[data-count-mobile-row]")
 const click=async(text:string, attr=false)=>{const b=[...document.querySelectorAll("button")].find(b=>(attr?b.getAttribute("aria-label"):b.textContent?.trim())===text);expect(b,text).toBeTruthy();await act(async()=>b!.click())}
 const fill=async(el:HTMLInputElement,value:string)=>await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new FocusEvent("focusout",{bubbles:true}))})
 try {
  await act(async()=>root.render(<App/>));await click("Siguiente")
  expect(rows()).toHaveLength(40)
  expect(rows()[0].getAttribute("data-count-mobile-row")).toBe("row-0")
  await click("Página siguiente",true)
  expect(rows()[0].getAttribute("data-count-mobile-row")).toBe("row-40")
  const search=document.querySelector('input[type="search"]') as HTMLInputElement
  expect(search).not.toBeNull()
  await fill(search,"Producto 1633")
  expect(rows()).toHaveLength(1)
  expect(rows()[0].getAttribute("data-count-mobile-row")).toBe("row-1633")
  await fill(rows()[0].querySelector("input")!,"0")
  expect(document.querySelector('[data-testid="inventory-count-progress"]')?.textContent).toContain("1 de 1634 contados")
  await click("Guardar borrador")
  const stored=JSON.parse(localStorage.getItem("gm_form_draft:inventory:test-user:large")!).data
  expect(Object.keys(stored.entries)).toEqual(["row-1633"])
  expect(stored.entries["row-1633"]).toMatchObject({quantity:0,counted:true})
  expect(write).not.toHaveBeenCalled()
 }finally{await act(async()=>root.unmount());rootEl.remove()}
})

test("business switch flushes only previous scope, and draft failure keeps the count open",async()=>{
 const el=document.createElement("div");document.body.appendChild(el)
 const root=createRoot(el)
 function App({business}:{business:string}){const [open,setOpen]=React.useState(true);return <RegisterInventoryModal open={open} onOpenChange={setOpen} ingredients={data} businessId={business}/>}
 const click=async(text:string)=>{const b=[...document.querySelectorAll("button")].find(b=>b.textContent?.trim()===text);expect(b,text).toBeTruthy();await act(async()=>b!.click())}
 const input=()=>document.querySelector('[data-count-mobile-row="bottle"] input') as HTMLInputElement
 const fill=async(value:string)=>await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input(),value);input().dispatchEvent(new Event("input",{bubbles:true}));input().dispatchEvent(new FocusEvent("focusout",{bubbles:true}))})
 try {
  await act(async()=>root.render(<App business="a"/>));await click("Siguiente");await fill("2")
  // Let the restoration effect initialize, then force a quota failure during explicit save.
  await act(async()=>new Promise(r=>setTimeout(r,5)))
  const failed=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new DOMException("quota","QuotaExceededError")})
  try {
    await click("Guardar borrador")
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("No se pudo guardar")
    expect(input().value).toBe("2")
  }finally{failed.mockRestore()}
  // Switch while still open. Cleanup must save only A's counted row under A.
  await act(async()=>root.render(<App business="b"/>))
  expect(JSON.parse(localStorage.getItem("gm_form_draft:inventory:test-user:a")!).data.entries.bottle.quantity).toBe(1000)
  await click("Siguiente")
  expect(input().value).toBe("")
  await act(async()=>root.render(<App business="a"/>))
  expect(input().value).toBe("2")
  expect(write).not.toHaveBeenCalled()
 }finally{await act(async()=>root.unmount());el.remove()}
})

test("cancel blocks a late count file result, not manual inputs",async()=>{
 const el=document.createElement("div");document.body.appendChild(el)
 const root=createRoot(el)
 let finish!: (value:string)=>void
 readText.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 const click=async(text:string)=>{const b=[...document.querySelectorAll("button")].find(b=>b.textContent?.trim()===text);expect(b,text).toBeTruthy();await act(async()=>b!.click())}
 try{
  await act(async()=>root.render(<RegisterInventoryModal open onOpenChange={()=>{}} ingredients={data} businessId="cancel"/>));await click("Siguiente")
  const fileInput=document.querySelector('input[type="file"]') as HTMLInputElement
  await act(async()=>{Object.defineProperty(fileInput,"files",{value:[new File(["fixture"],"cancel.txt",{type:"text/plain"})],configurable:true});fileInput.dispatchEvent(new Event("change",{bubbles:true}))})
  await click("Cancelar lectura")
  await act(async()=>finish("Sal prueba 0 g"))
  expect(document.querySelector('[data-count-mobile-row="salt"] input')).toHaveProperty("value","")
  expect([...document.querySelectorAll("button")].some(b=>b.textContent?.includes("Aplicar cantidades revisadas"))).toBe(false)
  expect(write).not.toHaveBeenCalled()
 }finally{await act(async()=>root.unmount());el.remove()}
})


test("actual modal scanner stages exact physical packages, requires duplicate decision and never adds previous stock or writes before Save",async()=>{
 scanMocks.allowed=true
 const codeMatch=(identity:CatalogBarcodeIdentity,ingredientId="bottle",content=500):BarcodeResolution=>({status:"matched",matches:[{aliasId:"alias-"+ingredientId,label:"Vino de prueba",ingredientId,productId:null,recipeId:null,presentationId:"pkg-"+ingredientId,unit:ingredientId==="salt"?"gramos":"mililitros",content,ingredientUnit:ingredientId==="salt"?"gramos":"mililitros",requiresQuantity:false,archived:false,kind:identity.kind,canonical:identity.canonical}]})
 scanMocks.resolve.mockImplementation(async(req)=>codeMatch(req.identity))
 const host=document.createElement("div");document.body.appendChild(host);const root=createRoot(host)
 const find=(text:string)=>[...document.querySelectorAll("button")].find(b=>b.textContent?.trim()===text)
 const click=async(text:string)=>{const b=find(text);expect(b,text).toBeTruthy();expect(b?.disabled).toBe(false);await act(async()=>b!.click())}
 const input=async(selector:string,value:string)=>{const el=document.querySelector<HTMLInputElement>(selector)!;expect(el).toBeTruthy();await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new FocusEvent("focusout",{bubbles:true}))})}
 const scan=async()=>{await click("Escanear");await input("#scanner-code","4006381333931");await act(async()=>document.querySelector('[data-testid="scanner-dialog"] form')!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));for(let i=0;i<30&&!document.querySelector("#scanner-qty");i++)await act(async()=>new Promise(r=>setTimeout(r,10)));expect(document.querySelector("#scanner-qty"),document.querySelector('[data-testid="scanner-dialog"]')?.textContent||"missing dialog").toBeTruthy()}
 const amount=(id:string)=>document.querySelector<HTMLInputElement>(`[data-count-mobile-row="${id}"] input`)!
 try{
   await act(async()=>root.render(<RegisterInventoryModal open onOpenChange={()=>{}} ingredients={data} businessId="barcode-count"/>));await click("Siguiente")
   // Reference stock is 500 ml; first scan counts 2 packages = 1000, not 1500.
   await scan();await input("#scanner-qty","2");await click("Finalizar lectura");await click("Confirmar borrador")
   expect(amount("bottle").value).toBe("2")
   // A second session sees previously counted draft, not old physical stock.
   await scan();expect(find("Finalizar lectura")?.disabled).toBe(true)
   await click("Acumular conteo");await click("Finalizar lectura");await click("Confirmar borrador")
   expect(amount("bottle").value).toBe("3")
   // Explicit replacement including zero is valid.
   await scan();await input("#scanner-qty","0");await click("Sustituir conteo");await click("Finalizar lectura");await click("Confirmar borrador")
   expect(amount("bottle").value).toBe("0")
   // A changed server presentation must block the whole batch, retaining draft.
   await scan();await input("#scanner-qty","2");await click("Sustituir conteo");await click("Finalizar lectura")
   scanMocks.resolve.mockImplementation(async(req)=>codeMatch(req.identity,"bottle",1000))
   await click("Confirmar borrador")
   expect(document.querySelector('[data-testid="scanner-dialog"] [role="alert"]')?.textContent).toContain("No se aplicó")
   expect(amount("bottle").value).toBe("0")
   expect(write).not.toHaveBeenCalled()
   expect(scanMocks.metric.mock.calls.filter(([event])=>event.outcome==="confirmed")).toHaveLength(3)
   expect(scanMocks.metric.mock.calls.some(([event])=>event.outcome==="error")).toBe(true)
   expect(scanMocks.metric.mock.calls.every(([x])=>!JSON.stringify(x).includes("400638"))).toBe(true)
 }finally{await act(async()=>root.unmount());host.remove()}
})

test("station scope mismatch never offers a count for another ingredient",async()=>{
 scanMocks.allowed=true
 scanMocks.resolve.mockImplementation(async(req)=>({status:"matched",matches:[{aliasId:"alias",label:"Vino",ingredientId:"bottle",productId:null,recipeId:null,presentationId:"pkg",unit:"mililitros",content:500,ingredientUnit:"mililitros",requiresQuantity:false,archived:false,kind:req.identity.kind,canonical:req.identity.canonical}]}))
 const host=document.createElement("div");document.body.appendChild(host);const root=createRoot(host)
 const click=async(text:string)=>{const b=[...document.querySelectorAll("button")].find(b=>b.textContent?.trim()===text);expect(b,text).toBeTruthy();await act(async()=>b!.click())}
 try{
   await act(async()=>root.render(<RegisterInventoryModal open onOpenChange={()=>{}} ingredients={data} businessId="barcode-station" initialStationId="hot" stations={[{id:"hot",name:"Hot",classifications:[],productIds:["onion"]}]}/>))
   await click("Siguiente");await click("Escanear")
   const el=document.querySelector<HTMLInputElement>("#scanner-code")!
   await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(el,"4006381333931");el.dispatchEvent(new Event("input",{bubbles:true}))})
   await act(async()=>document.querySelector('[data-testid="scanner-dialog"] form')!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})))
   for(let i=0;i<30&&!document.querySelector('[data-testid="scanner-dialog"] [role="alert"]');i++)await act(async()=>new Promise(r=>setTimeout(r,10)))
   expect(document.querySelector('[data-testid="scanner-dialog"]')?.textContent).toContain("alcance seleccionado")
   expect(document.querySelector("#scanner-qty")).toBeNull();expect(write).not.toHaveBeenCalled()
 }finally{await act(async()=>root.unmount());host.remove()}
})
