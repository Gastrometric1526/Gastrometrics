import {describe,it,expect} from "vitest"
import {snapshotEntitlement} from "./snapshot-entitlement"
const now=Date.parse("2026-12-24T12:00:00Z")
const row=(plan_slug:string,plan_expires_at:string|null=null)=>({plan_slug,plan_expires_at})
describe("Offline snapshot operational entitlements",()=>{
  it("keeps recipe access but never unlocks inventory or menus on Foodie, Home Cook, missing or unknown plans",()=>{
    for(const plan of [row("foodie"),row("home-cook"),row("unknown"),null]){
      expect(snapshotEntitlement(plan,now).capabilities).toEqual({recipes:true,inventory:false,menus:false})
    }
  })
  it("preserves paid operational capabilities only while effective",()=>{
    for(const plan of ["chef-de-partie","sous-chef","chef-ejecutivo"]){
      expect(snapshotEntitlement(row(plan),now).capabilities).toEqual({recipes:true,inventory:true,menus:true})
      expect(snapshotEntitlement(row(plan,"2026-12-24T11:00:00Z"),now).capabilities).toEqual({recipes:true,inventory:false,menus:false})
    }
  })
  it("clips paid snapshots to known end and fails closed on malformed or expired cancellation",()=>{
    expect(snapshotEntitlement(row("sous-chef","2026-12-24T14:00:00Z"),now).validUntil).toBe(Date.parse("2026-12-24T14:00:00Z"))
    expect(snapshotEntitlement({...row("sous-chef"),cancel_at_period_end:true,current_period_end:"2026-12-24T11:00:00Z"},now).capabilities.inventory).toBe(false)
    expect(snapshotEntitlement({...row("sous-chef"),cancel_at_period_end:true,current_period_end:null},now).capabilities.menus).toBe(false)
    expect(snapshotEntitlement(row("sous-chef","invalid"),now).capabilities.inventory).toBe(false)
  })
})
