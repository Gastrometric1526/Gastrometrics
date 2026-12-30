import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
import { recordSavedRecipe, recordSavedRecipeBatch } from "./saved-activity"
import { readOnboardingActive, setOnboardingActive, onboardingCheckedKey } from "@/lib/onboarding"
import type { Recipe } from "@/types/recipe"
import { eligibleWelcome } from "@/lib/welcome-eligibility"
const m = vi.hoisted(()=>({ log:vi.fn() }))
vi.mock("@/lib/services/activity-log",()=>({logActivity:m.log}))
const user={id:"me",email:"me@example.invalid"}
const at="2026-12-30T12:00:00Z"
const recipe={id:"imported-id",name:"Tomato soup",classification:"DISH",metadata:{createdAt:at,updatedAt:at,version:1,importedFrom:{method:"texto",source:"pegado",importedAt:at}}} as Recipe
const args=()=>({recipe,user,businessId:"owned",isUpdate:false,newRecipe:true,source:"manual" as const,loggedCreation:new Set<string>()})
beforeEach(()=>{sessionStorage.clear();m.log.mockClear();vi.stubGlobal("fetch",vi.fn(async()=>({ok:true})))})
afterEach(()=>vi.unstubAllGlobals())
describe("confirmed imported recipe integrates with welcome",()=>{
  it("one imported event, one versioned welcome completion, no duplicate event on retry",()=>{
    setOnboardingActive(2,"owned","me");const a=args();recordSavedRecipe(a);recordSavedRecipe(a)
    expect(m.log).toHaveBeenCalledOnce();expect(m.log).toHaveBeenLastCalledWith(expect.objectContaining({module:"recetas",action:"imported",businessId:"owned",metadata:expect.objectContaining({recipeSaved:true,source:"pegado",format:"texto"})}))
    expect(readOnboardingActive("me")).toBeNull();expect(sessionStorage.getItem(onboardingCheckedKey("me"))).toBe("1")
    expect(fetch).toHaveBeenCalledOnce();expect(fetch).toHaveBeenCalledWith("/api/account/onboarding",expect.objectContaining({body:JSON.stringify({userId:"me",event:"v2:done"})}))
  })
  it("does not close welcome for an unrelated business, another account, or an edit",()=>{
    for (const [scope,uid,isUpdate] of [["different","me",false],["owned","other",false],["owned","me",true]] as const) {
      setOnboardingActive(2,scope,uid);recordSavedRecipe({...args(),isUpdate});expect(readOnboardingActive(uid)).toBe(2)
    }
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe("bulk recipe persistence and welcome",()=>{
  const batch=()=>({user,businessId:"owned",saved:[{id:"saved1",name:"One"},{id:"saved2",name:"Two"}],origin:{method:"excel",source:"archivo" as const,importedAt:at},newIngredients:2,loggedCreation:new Set<string>()})
  it("only saved recipes in a partial batch produce one event, close same scope and cannot replay",()=>{
    setOnboardingActive(2,"owned","me");const a=batch();recordSavedRecipeBatch({...a,saved:[]});expect(m.log).not.toHaveBeenCalled();expect(fetch).not.toHaveBeenCalled()
    recordSavedRecipeBatch(a);recordSavedRecipeBatch(a);expect(m.log).toHaveBeenCalledOnce();expect(m.log).toHaveBeenLastCalledWith(expect.objectContaining({action:"imported",entityLabel:"One, Two",metadata:expect.objectContaining({recipeIds:["saved1","saved2"],count:2,format:"excel",recipeSaved:true})}));expect(fetch).toHaveBeenCalledOnce();expect(readOnboardingActive("me")).toBeNull()
  })
  it("a recipe persisted in another business does not close the active welcome but excludes next login from reoffer",()=>{
    setOnboardingActive(2,"different","me");recordSavedRecipeBatch(batch());expect(fetch).not.toHaveBeenCalled();expect(readOnboardingActive("me")).toBe(2)
    expect(eligibleWelcome({createdAt:"2026-12-01T00:00:00Z",history:[],member:false,recipes:[{name:"One"}],operational:false,enabled:true,ownBusinessCount:2,hasIngredients:true})).toBe(false)
  })
})
