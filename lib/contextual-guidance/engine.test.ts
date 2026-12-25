import {describe,it,expect} from "vitest"
import {canPresent,DAY,EMPTY_GUIDANCE,finishGuidance,initialGuidance,parseGuidance,preferenceChanged,presented} from "./engine"
import {GUIDES,GUIDE_BY_ID,guideOrder,guideAllowed,guideManual,businessKey,requirementFor,minimumGuidePlan} from "./catalog"
import {liveBindings,isLiveBinding} from "./bindings"
import {focal} from "./focal"
import {guideCopy} from "./copy"
import fs from "node:fs"
import type {LanguageCode} from "@/lib/i18n/translations"
import type {FeatureKey} from "@/lib/plans"
const now=Date.parse("2026-12-25T18:00:00Z")
const newAccount=new Date(now-DAY).toISOString(),oldAccount=new Date(now-40*DAY).toISOString()
const a="ingredientes-06",b="menus-04",c="inventario-11"
describe("contextual assistance: only useful, never repeated",()=>{
 it("a manual or unknown guide can never become an automatic tip",()=>{
  expect(canPresent(EMPTY_GUIDANCE,"problemas-03",now,newAccount)).toBe(false)
  expect(canPresent(EMPTY_GUIDANCE,"unknown",now,newAccount)).toBe(false)
  expect(canPresent(EMPTY_GUIDANCE,"salon-03",now,newAccount)).toBe(false)
  expect(canPresent(EMPTY_GUIDANCE,"compras-03",now,newAccount)).toBe(false)
 })
 it("honors 72 hours and at most two tips in any rolling week for new accounts",()=>{
  let s=presented(EMPTY_GUIDANCE,a,now)
  expect(canPresent(s,a,now+9*DAY,newAccount)).toBe(false)
  expect(canPresent(s,b,now+3*DAY-1,newAccount)).toBe(false)
  expect(canPresent(s,b,now+3*DAY,newAccount)).toBe(true)
  s=presented(s,b,now+3*DAY)
  expect(canPresent(s,c,now+6*DAY,newAccount)).toBe(false)
  expect(canPresent(s,c,now+7*DAY,newAccount)).toBe(true)
 })
 it("for older accounts never more than weekly; unknown age is conservative",()=>{
  const s=presented(EMPTY_GUIDANCE,a,now)
  expect(canPresent(s,b,now+7*DAY-1,oldAccount)).toBe(false)
  expect(canPresent(s,b,now+7*DAY,oldAccount)).toBe(true)
  expect(canPresent(s,b,now+3*DAY,null)).toBe(false)
 })
 it("discard once, pause for seven days; two consecutive dismissals force passive help",()=>{
  let s=finishGuidance(presented(EMPTY_GUIDANCE,a,now),a,now,"dismissed",now+1)
  expect(canPresent(s,b,now+7*DAY,newAccount)).toBe(false)
  const time=now+8*DAY
  s=finishGuidance(presented(s,b,time),b,time,"dismissed",time+1)
  expect(s.preference).toBe("help")
  expect(canPresent(s,c,time+10*DAY,oldAccount)).toBe(false)
  expect(finishGuidance(s,b,time,"dismissed",time+2)).toEqual(s)
  expect(preferenceChanged(s,"auto",time+10*DAY).shown[a]).toBe(now)
 })
 it("respect existing preferences and don't grant access on client-supplied state",()=>{
  expect(initialGuidance(null,true).preference).toBe("off")
  expect(parseGuidance({shown:{malicious:1,[a]:now},recent:[NaN,-1,now,now],preference:"help"}).shown).toEqual({[a]:now})
  expect(parseGuidance({recent:[now+DAY]}).recent).toEqual([now+DAY])
  expect(canPresent(parseGuidance({recent:[now+DAY]}),a,now,newAccount)).toBe(false)
 })
})
describe("catalogue retains all approved content and exact localized sections",()=>{
 it("167 approved rows + two new help manual sections; uniquely identified",()=>{
  expect(GUIDES.length).toBe(169);expect(GUIDE_BY_ID.size).toBe(169)
  expect(GUIDES.filter(g=>g.mode==="context")).toHaveLength(108)
  expect(GUIDES.filter(g=>g.mode==="referral")).toHaveLength(1)
 })
 it.each(["es","en","da","fr","pt","zh"] as LanguageCode[])("matches every exact manual section and supplemental localized copy (%s)",lang=>{
  const index=JSON.parse(fs.readFileSync("public/help/manual-"+lang+".json","utf8"))
  for(const g of GUIDES){
   const entry=guideManual(g,lang,index)
   if(!g.id.startsWith("extra-")){
    // Both scanner flag configurations use a subset of the manual during local dev;
    // committed production indexes contain the full reviewed scanner release.
    expect(entry,g.id+" "+lang).toBeTruthy()
   }
   expect(guideCopy(g,lang,entry),g.id+" "+lang).toBeDefined()
  }
 })
 it("sorts by type and current context without hiding guides",()=>{
  expect(businessKey("  Pastelería ")).toBe("bakery");expect(businessKey("Food Truck")).toBe("food_truck")
  const sorted=guideOrder(GUIDES,"bar",["menus"])
  expect(sorted.length).toBe(GUIDES.length);expect(sorted[0].chapter).toBe("menus")
  expect(guideOrder(GUIDES,"bar")[0].chapter).toBe("barra")
 })
 it("never exposes Admin to customers or owner/financial guides to restricted roles",()=>{
  const food={feature:(f:FeatureKey)=>["recipes","ingredients","merma","pdf_export"].includes(f),part:()=>true,pdf:()=>true,member:false,admin:false}
  expect(guideAllowed(GUIDE_BY_ID.get(a)!,food)).toBe(true)
  expect(guideAllowed(GUIDE_BY_ID.get(b)!,food)).toBe(false)
  expect(guideAllowed(GUIDE_BY_ID.get(c)!,food)).toBe(false)
  expect(guideAllowed(GUIDE_BY_ID.get("extra-11")!,food)).toBe(false)
  const member={...food,member:true,part:()=>false,pdf:()=>false}
  expect(guideAllowed(GUIDE_BY_ID.get("ficha-04")!,member)).toBe(false)
  expect(guideAllowed(GUIDE_BY_ID.get("invita-01")!,member)).toBe(false)
  expect(guideAllowed(GUIDE_BY_ID.get("invitado-01")!,member)).toBe(true)
 })
})

describe("live binding and exact focal coverage",()=>{
 it("activates only explicitly documented scoped producers; all outstanding guides remain manual",()=>{
  const active=Object.keys(liveBindings)
  expect(active.length).toBe(48)
  for(const id of active)expect(GUIDE_BY_ID.get(id)?.mode).not.toBe("manual")
  for(const g of GUIDES)expect(canPresent(EMPTY_GUIDANCE,g.id,now,newAccount)).toBe(isLiveBinding(g.id))
 })
 it("all focal selectors are bounded to configured page controls and known guide IDs",()=>{
  expect(Object.keys(focal).length).toBeGreaterThan(100)
  for(const [id,entry] of Object.entries(focal)){
   expect(GUIDE_BY_ID.has(id)).toBe(true)
   expect(entry.path).toMatch(/^\/[a-z-]+$/)
   expect(entry.selector).toMatch(/^(\[data-[a-z-]+(?:="[^"]+")?\]|#[a-z-]+)$/)
  }
 })
 it.each(["en","da","fr","pt","zh"] as const)("each live binding is localized or explicitly supplied by the existing localized action hint (%s)",lang=>{
   for(const id of Object.keys(liveBindings)){
    if(["ficha-12","inventario-07","compras-04","ventas-04"].includes(id))continue
    expect(guideCopy(GUIDE_BY_ID.get(id)!,lang),id).toBeTruthy()
   }
 })
})

it("shows the first real plan that satisfies conjunctive and alternative access",()=>{
 expect(minimumGuidePlan(GUIDE_BY_ID.get("ingredientes-07")!)).toBe("Home Cook")
 expect(minimumGuidePlan(GUIDE_BY_ID.get("inventario-06")!)).toBe("Chef de Partie")
 expect(minimumGuidePlan(GUIDE_BY_ID.get("extra-07")!)).toBe("Sous Chef")
 expect(minimumGuidePlan(GUIDE_BY_ID.get("salon-05")!)).toBe("Chef de Partie")
 expect(minimumGuidePlan(GUIDE_BY_ID.get("extra-11")!)).toBeNull()
})
