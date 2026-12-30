import { describe, expect, it } from "vitest"
import { chooseWelcomeTarget, eligibleWelcome, terminalWelcomeClosed, WELCOME_REOFFER_CUTOFF } from "./welcome-eligibility"
import { EXAMPLE_RECIPE_NAMES } from "./example-seed"
import { WELCOME_DECISION_VERSION } from "./onboarding"

const old = "2026-12-01T10:00:00Z"
const after = "2026-12-31T10:00:00Z"
const base = { createdAt: old, history: [], member:false, recipes: [], operational:false, enabled:true, ownBusinessCount:0, hasIngredients:false }
const oldSkip = { status:"skipped" as const, at:old }

describe("second-chance cohort and terminal decisions",()=>{
  it("includes blank accounts and partial ingredients-only accounts, independent of plan and presence of owned business",()=>{
    expect(eligibleWelcome(base)).toBe(true)
    expect(eligibleWelcome({...base,createdAt:after})).toBe(true)
    expect(eligibleWelcome({...base,hasIngredients:true})).toBe(true)
    expect(eligibleWelcome({...base,ownBusinessCount:2,hasIngredients:true})).toBe(true)
  })
  it("reoffers a valid historical skip once, also when the account created ingredients",()=>{
    expect(eligibleWelcome({...base,state:oldSkip})).toBe(true)
    expect(eligibleWelcome({...base,state:oldSkip,hasIngredients:true,ownBusinessCount:1})).toBe(true)
    expect(eligibleWelcome({...base,history:[{event_name:"welcome:skipped:2",created_at:old}]})).toBe(true)
  })
  it("protects explicit done and versioned new skip, including event fallback when metadata failed",()=>{
    expect(eligibleWelcome({...base,state:{status:"done",at:old}})).toBe(false)
    expect(eligibleWelcome({...base,state:{...oldSkip,version:WELCOME_DECISION_VERSION}})).toBe(false)
    for (const event_name of ["welcome:done","welcome:v2:done","welcome:v2:skipped"]) expect(eligibleWelcome({...base,history:[{event_name,created_at:old}]})).toBe(false)
    expect(eligibleWelcome({...base,state:oldSkip,history:[{event_name:"welcome:done",created_at:old}]})).toBe(false)
  })
  it("never reopens a skip from a new, unknown, malformed or boundary-time cohort",()=>{
    for (const createdAt of [after, WELCOME_REOFFER_CUTOFF,undefined,"invalid"]) expect(terminalWelcomeClosed(oldSkip,createdAt,[])).toBe(true)
    for (const at of [after,WELCOME_REOFFER_CUTOFF,"invalid",""]) expect(terminalWelcomeClosed({status:"skipped",at},old,[])).toBe(true)
    expect(terminalWelcomeClosed({...oldSkip,version:"future-version"},old,[])).toBe(true)
    expect(terminalWelcomeClosed(oldSkip,old,[{event_name:"welcome:skipped:1",created_at:after}])).toBe(true)
  })
  it("preserves invite, active operational data and any real recipe including subrecipes; examples don't count",()=>{
    expect(eligibleWelcome({...base,member:true})).toBe(false)
    expect(eligibleWelcome({...base,operational:true})).toBe(false)
    expect(eligibleWelcome({...base,recipes:[{name:"House sauce"}]})).toBe(false)
    expect(eligibleWelcome({...base,recipes:EXAMPLE_RECIPE_NAMES.map(name=>({name}))})).toBe(true)
  })
  it("kill switch restores prior data restriction and never reopens a historical skip",()=>{
    expect(eligibleWelcome({...base,enabled:false})).toBe(true)
    expect(eligibleWelcome({...base,enabled:false,hasIngredients:true})).toBe(false)
    expect(eligibleWelcome({...base,enabled:false,ownBusinessCount:1})).toBe(false)
    expect(eligibleWelcome({...base,enabled:false,state:oldSkip})).toBe(false)
  })
})

describe("welcome scope never copies or unlocks workspaces",()=>{
 const businesses=[{id:"new",name:"New",created_at:after},{id:"old",name:"Old",created_at:old},{id:"middle",name:"Middle",created_at:"2026-12-02T00:00:00Z"}]
 it("prefers existing personal ingredients, then earliest active business containing ingredients",()=>{
  expect(chooseWelcomeTarget(businesses,new Set([null,"old"]),new Set())).toEqual({businessId:null,businessName:null,hasIngredients:true})
  expect(chooseWelcomeTarget(businesses,new Set(["new","middle"]),new Set()).businessId).toBe("middle")
 })
 it("selects only accessible businesses when Foodie retains one; locked ingredients are never used",()=>{
  expect(chooseWelcomeTarget(businesses,new Set(["new","middle"]),new Set(["new","middle"]))).toEqual({businessId:"old",businessName:"Old",hasIngredients:false})
  expect(chooseWelcomeTarget(businesses,new Set(["new"]),new Set(["old","new","middle"])) .businessId).toBeNull()
 })
 it("falls back to earliest active or personal and is deterministic",()=>{
  expect(chooseWelcomeTarget(businesses,new Set(),new Set()).businessId).toBe("old")
  expect(chooseWelcomeTarget([],new Set(),new Set()).businessId).toBeNull()
 })
})
