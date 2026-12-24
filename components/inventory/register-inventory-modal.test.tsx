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
vi.mock("@/lib/file-text",()=>({documentKind:()=>"text",documentText:async()=>"Vino de prueba 1 botella\nCebolla prueba 2 kg\nSal prueba 0 g"}))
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
  await click("Aplicar cantidades revisadas")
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
