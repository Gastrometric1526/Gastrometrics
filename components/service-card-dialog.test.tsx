import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"

const access=vi.hoisted(()=>({canMenu:true,canPdf:true}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({language:"es",t:(key:string)=>key})}))
vi.mock("@/lib/plan-access",()=>({useFeatureAccess:()=>access.canMenu,usePdfAccess:()=>access.canPdf,hasFeatureAccess:()=>access.canMenu,hasPdfAccess:()=>access.canPdf,hasPart:()=>true}))
vi.mock("@/hooks/use-toast",()=>({useToast:()=>({toast:vi.fn()})}))
vi.mock("@/components/ui/date-field",()=>({DateField:({id,value,onChange}:{id:string,value:string,onChange:(s:string)=>void})=><input id={id} value={value} onChange={e=>onChange(e.target.value)}/>}))
import { ServiceCardDialog } from "./service-card-dialog"
import type { Menu } from "@/lib/types/menus"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT:boolean }).IS_REACT_ACT_ENVIRONMENT=true
let node:HTMLElement;let root:Root
const menu:Menu={id:"menu",businessId:"main",name:"Sample menu",plannedServings:4,steps:[{id:"s",name:"Main",order:1}],items:[{id:"a",stepId:"s",recipeId:"r",section:"fuerte",enabled:true},{id:"b",stepId:"s",recipeId:"q",section:"fuerte",enabled:true,plannedQuantity:2}],createdAt:"",updatedAt:""}
const recipes=[{id:"r",name:"Fish"},{id:"q",name:"Rice"}]
beforeEach(()=>{access.canMenu=true;access.canPdf=true;node=document.createElement("div");document.body.appendChild(node);root=createRoot(node)})
afterEach(()=>{act(()=>root.unmount());node.remove()})
const dialog=()=>document.querySelector<HTMLElement>('[data-testid="service-card-dialog"]')!
const rows=()=>Array.from(dialog().querySelectorAll<HTMLElement>("[data-service-card-row]"))
const byLabel=(label:string)=>dialog().querySelector<HTMLButtonElement>('[aria-label="'+label+'"]')!
const button=(label:string)=>Array.from(dialog().querySelectorAll<HTMLButtonElement>("button")).find(b=>b.textContent===label)!
const setInput=async(input:HTMLInputElement,value:string)=>{
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}))})
}
const render=(entry:"menus"|"salon"="menus")=>act(()=>root.render(<ServiceCardDialog businessId="main" userId="acct" entry={entry} initialMenu={entry==="menus"?menu:null} menus={[menu,{...menu,id:"other",name:"Other business",businessId:"other"}]} recipes={recipes} onClose={()=>{}}/>))
describe("editable service card editor",()=>{
  it("can edit row quantities, move and remove or append courses independently",async()=>{
    render()
    expect(rows()).toHaveLength(2)
    expect(rows()[0].querySelector<HTMLInputElement>("input[id$='-label']")?.value).toContain("Fish")
    const pax=dialog().querySelector<HTMLInputElement>("input[id$='-pax']")!
    await setInput(pax,"8")
    expect(rows()[0].querySelector<HTMLInputElement>("input[id$='-qty']")?.value).toBe("8")
    expect(rows()[1].querySelector<HTMLInputElement>("input[id$='-qty']")?.value).toBe("2")
    await act(async()=>byLabel("service_card_move_down").click())
    expect(rows()[0].querySelector<HTMLInputElement>("input[id$='-label']")?.value).toContain("Rice")
    await act(async()=>byLabel("service_card_remove").click())
    expect(rows()).toHaveLength(1)
    await act(async()=>button("service_card_add_row").click())
    expect(rows()).toHaveLength(2)
    expect(menu.items).toHaveLength(2)
    expect(menu.plannedServings).toBe(4)
  })
  it("allows manual or existing scoped menu selection from salon and denies export without role",async()=>{
    render("salon")
    expect(rows()).toHaveLength(3)
    const prefill=dialog().querySelector<HTMLSelectElement>("select[id$='-prefill']")!
    expect(Array.from(prefill.options).map(o=>o.value)).toEqual(["","menu"])
    await act(async()=>{prefill.value="menu";prefill.dispatchEvent(new Event("change",{bubbles:true}))})
    expect(rows()).toHaveLength(2)
    access.canPdf=false
    render("salon")
    expect(dialog().textContent).toContain("pdf_not_allowed_title")
    expect(rows()).toHaveLength(0)
    expect(button("dish_labels_download")).toBeUndefined()
  })
})
