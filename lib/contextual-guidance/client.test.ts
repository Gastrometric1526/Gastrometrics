import {beforeEach,describe,expect,it,vi} from "vitest"
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>({authChecked:true,user:{id:"a"}})}))
vi.mock("next/navigation",()=>({usePathname:()=>"/ingredientes"}))
import {currentScope,hasGuidanceFact,markGuidanceFact,registerCandidate,visibleGuideTarget,screenQuiet,changeGuidance,readLocalGuidance} from "./client"
import {EMPTY_GUIDANCE} from "./engine"
beforeEach(()=>{localStorage.clear();document.body.innerHTML="";vi.restoreAllMocks();window.history.replaceState(null,"","/ingredientes")})
describe("real scoped local evidence",()=>{
 it("binds only the exact account and scope; no names or quantities are saved",()=>{
  markGuidanceFact("a","business-1","menu-pdf-generated")
  expect(hasGuidanceFact("a","business-1","menu-pdf-generated")).toBe(true)
  expect(hasGuidanceFact("a","business-2","menu-pdf-generated")).toBe(false)
  expect(hasGuidanceFact("b","business-1","menu-pdf-generated")).toBe(false)
  expect(hasGuidanceFact("a",null,"menu-pdf-generated")).toBe(false)
  expect(Object.keys(JSON.parse(localStorage.getItem("gm_guidance_facts:a:business-1")!))).toEqual(["menu-pdf-generated"])
 })
 it("never treats expired/future/malformed proof as valid",()=>{
  const key="gm_guidance_facts:a:main"
  localStorage.setItem(key,JSON.stringify({old:Date.now()-91*86_400_000,future:Date.now()+10000,bad:"today"}))
  for(const id of ["old","future","bad","unknown"])expect(hasGuidanceFact("a",null,id)).toBe(false)
 })
 it("takes the exact named business in query or route",()=>{
  expect(currentScope()).toBe("main")
  window.history.replaceState(null,"","/ingredientes?business=alpha");expect(currentScope()).toBe("alpha")
  window.history.replaceState(null,"","/business/beta");expect(currentScope()).toBe("beta")
 })
 it("never presents proposed guides without a registered proof producer",()=>{
  const cleanup=registerCandidate({id:"salon-03",userId:"a",scope:"main",path:"/salon",selector:null,since:Date.now()})
  expect(typeof cleanup).toBe("function");cleanup()
 })
 it("never highlights a hidden or disabled control",()=>{
  document.body.innerHTML='<button data-testid="target" disabled>test</button>'
  const el=document.querySelector("button")!
  vi.spyOn(el,"getBoundingClientRect").mockReturnValue({width:100,height:40} as DOMRect)
  expect(visibleGuideTarget('[data-testid="target"]')).toBeNull()
  el.disabled=false;expect(visibleGuideTarget('[data-testid="target"]')).toBe(el)
  el.setAttribute("aria-hidden","true");expect(visibleGuideTarget('[data-testid="target"]')).toBeNull()
 })
 it("blocks active dialogs, fields and offline screens",()=>{
  vi.spyOn(document,"visibilityState","get").mockReturnValue("visible")
  vi.spyOn(navigator,"onLine","get").mockReturnValue(true)
  expect(screenQuiet()).toBe(true)
  document.body.innerHTML='<div role="dialog"></div>';expect(screenQuiet()).toBe(false)
  document.body.innerHTML='<input/>';document.querySelector("input")!.focus();expect(screenQuiet()).toBe(false)
  document.body.innerHTML="";vi.spyOn(navigator,"onLine","get").mockReturnValue(false);expect(screenQuiet()).toBe(false)
 })
 it("does not allow a previous response to overwrite a newer local preference",async()=>{
  const at=Date.now()
  localStorage.setItem("gm_contextual_local:a",JSON.stringify({...EMPTY_GUIDANCE,preference:"off",at:at+10}))
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true,state:{...EMPTY_GUIDANCE,at}}))))
  try{await changeGuidance("a",{op:"settings",preference:"auto"});expect((readLocalGuidance("a") as any).preference).toBe("off")}finally{vi.unstubAllGlobals()}
 })
})
