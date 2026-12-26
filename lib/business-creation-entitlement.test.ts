import { describe, expect, it } from "vitest"
import { getBusinessCreationLimit, getPlanBySlug, plans } from "./plans"
import { lockedBusinessIds } from "./plan-locks"
import { PLAN_COMPARISON } from "./plan-comparison"
import { diffPlanCapabilities } from "./plan-capabilities"
import { GUIDE_BY_ID, guideAllowed, minimumGuidePlan } from "./contextual-guidance/catalog"

describe("named business creation is paid-tier only, separate from retention", () => {
  it("keeps existing paid limits, free personal space, and existing Foodie retention", () => {
    expect(plans.map(p=>getBusinessCreationLimit(p))).toEqual([0,1,1,2,5])
    expect(plans.map(p=>p.maxBusinesses)).toEqual([1,1,1,2,5])
    expect(getBusinessCreationLimit(getPlanBySlug(null),9)).toBe(0)
    expect(getBusinessCreationLimit(getPlanBySlug("foodie"),9)).toBe(0)
    expect(getBusinessCreationLimit(getPlanBySlug("not-a-plan"),9)).toBe(0)
    expect(getBusinessCreationLimit(getPlanBySlug("home-cook"),2)).toBe(3)
    const existing = [{id:"first",created_at:"2026-01-01"},{id:"second",created_at:"2026-01-02"}]
    expect(lockedBusinessIds(existing, getPlanBySlug("foodie").maxBusinesses)).toEqual(["second"])
  })
  it("publishes the new creation quota and lists creation as gained/lost",()=>{
    const businessRow=PLAN_COMPARISON.flatMap(g=>g.rows).find(r=>r.id==="businesses")!
    expect(plans.map(p=>businessRow.value(p))).toEqual([0,1,1,2,5])
    expect(diffPlanCapabilities("foodie","home-cook","es").gained).toContain("Creación de 1 negocio")
    expect(diffPlanCapabilities("home-cook","foodie","es").lost).toContain("Creación de 1 negocio")
  })
  it("the help catalogue marks the creation guide as paid and does not gate existing navigation",()=>{
    const access={feature:()=>true,part:()=>true,pdf:()=>true,member:false,admin:false}
    expect(guideAllowed(GUIDE_BY_ID.get("cuenta-03")!,{...access,businessCreation:false})).toBe(false)
    expect(guideAllowed(GUIDE_BY_ID.get("cuenta-03")!,{...access,businessCreation:true})).toBe(true)
    expect(guideAllowed(GUIDE_BY_ID.get("cuenta-03")!,{...access,businessCreation:true,member:true})).toBe(false)
    expect(guideAllowed(GUIDE_BY_ID.get("cuenta-04")!,{...access,businessCreation:false})).toBe(true)
    expect(minimumGuidePlan(GUIDE_BY_ID.get("cuenta-03")!)).toBe("Home Cook")
  })
})
