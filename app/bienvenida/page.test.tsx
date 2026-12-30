import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import WelcomePage from "./page"
import es from "@/lib/i18n/locales/es"
import { readOnboardingActive, readOnboardingScope } from "@/lib/onboarding"
const m=vi.hoisted(()=>({user:{id:"me",user_metadata:{}},search:"",push:vi.fn(),replace:vi.fn(),updateUser:vi.fn(),readIngredients:vi.fn(),get:vi.fn(),post:vi.fn()}))
vi.mock("next/navigation",()=>({useRouter:()=>({push:m.push,replace:m.replace}),useSearchParams:()=>new URLSearchParams(m.search)}))
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>({user:m.user,userProfile:{fullName:"Chef"},authChecked:true})}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({language:"es",t:(k:string)=>(es as Record<string,string>)[k]??k})}))
vi.mock("@/lib/storage/ingredients",()=>({ensureIngredientsLoaded:async()=>{},useIngredients:(scope:string|null)=>{m.readIngredients(scope);return []}}))
vi.mock("@/lib/storage/recipes",()=>({ensureRecipesLoaded:async()=>{},isSubRecipe:()=>false,useRecipes:()=>[]}))
vi.mock("@/components/global-file-drop",()=>({usePageFileDrop:()=>{}}))
vi.mock("@/lib/plan-access",()=>({hasFeatureAccess:()=>true}))
vi.mock("@/lib/journey",()=>({readJourney:()=>null,writeJourney:()=>{},journeyAfterWelcome:()=>null}))
vi.mock("next/dynamic",()=>({default:()=>()=>null}))
vi.mock("@/components/recipe-import-dialog",()=>({RecipeImportDialog:()=>null}))
vi.mock("@/components/ingredients/ingredient-import-dialog",()=>({IngredientImportDialog:()=>null}))
vi.mock("@/components/quick-first-recipe",()=>({QuickFirstRecipe:()=>null}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>({auth:{updateUser:m.updateUser}})}))
;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
let container:HTMLDivElement;let root:Root
const target={businessId:"own-kitchen",businessName:"Kitchen A",hasIngredients:true}
const button=(name:string)=>[...container.querySelectorAll("button")].find(b=>b.textContent===name)!
const mount=async()=>{await act(async()=>{root.render(<WelcomePage/>)});await act(async()=>{})}
beforeEach(()=>{
 vi.clearAllMocks();m.user={id:"me",user_metadata:{}};m.search="";sessionStorage.clear();m.get.mockResolvedValue({due:true,known:true,target});m.updateUser.mockResolvedValue({error:null});m.post.mockResolvedValue({ok:true});
 vi.stubGlobal("fetch",vi.fn(async(_url:string,options?:RequestInit)=>({ok:true,json:async()=>options?.method==="POST"?m.post(JSON.parse(String(options.body))):m.get()})))
 container=document.createElement("div");document.body.appendChild(container);root=createRoot(container)
})
afterEach(()=>{act(()=>root.unmount());container.remove();vi.unstubAllGlobals()})
describe("welcome scope and partial resume",()=>{
 it("resumes at recipes in the owned kitchen; no repeated ingredient import; manual route and session scope match",async()=>{
  await mount();expect(container.textContent).toContain("Kitchen A")
  await act(async()=>button(es.welcome_start).click());expect(m.push).toHaveBeenLastCalledWith("/bienvenida?paso=2&business=own-kitchen")
  m.search="paso=2&business=own-kitchen";await mount()
  expect(container.textContent).toContain(es.welcome_step2_title);expect(button(es.welcome_step2_manual)).toBeTruthy();expect(button(es.quick_recipe_open)).toBeFalsy()
  await act(async()=>button(es.welcome_step2_manual).click());expect(m.push).toHaveBeenLastCalledWith("/ficha-tecnica?business=own-kitchen")
  expect(readOnboardingScope()).toBe("own-kitchen");expect(readOnboardingActive("me")).toBe(2);expect(readOnboardingActive("other")).toBeNull()
 })
 it("rejects a foreign scope in a direct link, never reads it or renders the wizard",async()=>{
  m.search="paso=2&business=foreign-kitchen";await mount();expect(m.replace).toHaveBeenCalledWith("/dashboard");expect(m.readIngredients).not.toHaveBeenCalledWith("foreign-kitchen");expect(container.textContent).not.toContain(es.welcome_step2_title)
 })
 it("versioned skip stores the new decision and exits; next login with closed server answer never shows it again",async()=>{
  await mount();await act(async()=>button(es.welcome_skip).click());await act(async()=>{})
  // Fetch is used both for the best-effort event and for the gate; check the terminal event was sent.
  const requests=(fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
  expect(requests.some(([,opts])=>opts?.method==="POST"&&String(opts.body).includes("v2:skipped")&&JSON.parse(String(opts.body)).userId==="me")).toBe(true)
  expect(requests.filter(([,opts])=>opts?.method==="POST").every(([,opts])=>JSON.parse(String(opts.body)).userId==="me")).toBe(true)
  expect(requests.some(([,opts])=>opts?.method==="POST"&&/^skipped:/.test(JSON.parse(String(opts.body)).event))).toBe(false)
  expect(m.replace).toHaveBeenCalledWith("/dashboard")
  act(()=>root.unmount());root=createRoot(container);m.get.mockResolvedValue({due:false,known:true});await mount();expect(container.textContent).not.toContain(es.welcome_hello_title)
 })
})
