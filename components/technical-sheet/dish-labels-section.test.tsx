import {act,useState} from "react"
import {createRoot,type Root} from "react-dom/client"
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import es from "@/lib/i18n/locales/es"
import en from "@/lib/i18n/locales/en"
import da from "@/lib/i18n/locales/da"
import fr from "@/lib/i18n/locales/fr"
import pt from "@/lib/i18n/locales/pt"
import zh from "@/lib/i18n/locales/zh"
import type {Ingredient} from "@/types/ingredient"
import type {Recipe} from "@/types/recipe"
import type {DietClaims} from "@/lib/diet"
const locale=vi.hoisted(()=>({value:"es" as "es"|"en"|"da"|"fr"|"pt"|"zh"}))
const locales={es,en,da,fr,pt,zh}
const t=(key:keyof typeof es)=>locales[locale.value][key]??key
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t,language:locale.value})}))
import {DishLabelsSection,DISH_LABELS_OPEN_KEY} from "./dish-labels-section"
;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
let host:HTMLElement,root:Root
const milk={id:"milk",name:"Milk",allergens:["milk"],category:"LÁCTEOS Y DERIVADOS"} as Ingredient
const recipe={id:"recipe",ingredients:[{ingredientId:"milk",quantity:1}]} as Recipe
function Harness(){const [claims,setClaims]=useState<DietClaims|undefined>({glutenFree:true});return <DishLabelsSection recipe={{...recipe,dietClaims:claims}} ingredients={[milk]} recipes={[]} onChange={setClaims}/>}
const button=(section:string,label:string)=>Array.from(host.querySelectorAll<HTMLButtonElement>(`[data-testid="${section}"] button`)).find(b=>b.textContent?.trim().includes(label))
const click=(el:HTMLElement|undefined)=>{expect(el).toBeTruthy();act(()=>el!.click())}
beforeEach(()=>{localStorage.setItem(DISH_LABELS_OPEN_KEY,"1");host=document.createElement("div");document.body.appendChild(host);root=createRoot(host)})
afterEach(()=>{act(()=>root.unmount());host.remove();localStorage.clear()})
describe("cross contact traces picker",()=>{
 for(const language of Object.keys(locales) as (keyof typeof locales)[])it(`keeps contained allergens separate and updates dietary safety in ${language}`,()=>{
  locale.value=language;act(()=>root.render(<Harness/>));const traces="dish-traces",suitable="dish-suitable"
  const add=button(traces,t("dish_labels_traces_add"));expect(add?.getAttribute("aria-expanded")).toBe("false");click(add)
  const done=button(traces,t("dish_labels_traces_done"));expect(done?.getAttribute("aria-expanded")).toBe("true")
  expect(host.querySelectorAll('[data-testid="dish-traces"] button[aria-pressed]')).toHaveLength(13)
  expect(button(traces,t("allergen_milk"))).toBeUndefined()
  const gluten=button(traces,t("allergen_gluten"));expect(gluten?.getAttribute("aria-pressed")).toBe("false");click(gluten)
  expect(button(traces,t("allergen_gluten"))?.getAttribute("aria-pressed")).toBe("true")
  const glutenFree=button(suitable,t("diet_gluten_free"));expect(glutenFree?.disabled).toBe(true);expect(glutenFree?.getAttribute("aria-checked")).toBe("false")
  expect(button(suitable,t("diet_allergen_free"))?.disabled).toBe(true)
  click(done);expect(button(traces,t("dish_labels_traces_change"))?.getAttribute("aria-expanded")).toBe("false")
  expect(host.querySelectorAll('[data-testid="dish-traces"] button[aria-pressed]')).toHaveLength(1)
  click(button(traces,t("allergen_gluten")));expect(host.querySelectorAll('[data-testid="dish-traces"] button[aria-pressed]')).toHaveLength(0)
 })
})
