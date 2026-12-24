import React, {act} from "react"
import {createRoot} from "react-dom/client"
import {beforeEach,test,expect,vi} from "vitest"
import {RegisterInventoryModal} from "@/components/inventory/register-inventory-modal"
import type { Ingredient } from "@/types/ingredient"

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
vi.mock("@/lib/storage/ingredients",()=>({getIngredients:()=>data,saveIngredients:()=>write()}))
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
