import { describe, expect, it } from "vitest"
import { canConfirmRestriction, draftFromCard, menuChoiceGroups, menuChoiceKey, menuTicketsForSeats, nextServiceStates, parseLiveServiceRow, publicServiceProgress, serviceCardSummary, serviceTransitionCommand, stationTickets, ticketTransitionAllowed, validPublicServiceProgress, validServiceDraft, type LiveServiceCard, type ServiceTicket, type ServiceTicketDraft } from "@/lib/live-service"
import { printableLiveCard } from "@/lib/live-service-print"
import { validateServiceCard } from "@/lib/service-card"
import type { Menu } from "@/lib/types/menus"
import { randomUUID } from "node:crypto"

const date="2026-12-24",at=date+"T18:00:00Z"
const menu:Menu={id:"menu",businessId:"biz",name:"Degustation",steps:[{id:"s1",name:"Starter",order:1},{id:"s2",name:"Main",order:2,choice:"one"}],items:[{id:"i1",recipeId:"r1",stepId:"s1",section:"entrada",enabled:true},{id:"i2",recipeId:"r2",stepId:"s2",section:"fuerte",enabled:true},{id:"i3",recipeId:"r3",stepId:"s2",section:"fuerte",enabled:true}],createdAt:at,updatedAt:at}
const recipes=[{id:"r1",name:"Salad",classification:"Cold"},{id:"r2",name:"Fish",classification:"Hot"},{id:"r3",name:"Beef",classification:"Hot"}]
const stations=[{id:"cold",name:"Cold pass",classifications:["Cold"],productIds:[]},{id:"hot",name:"Hot pass",classifications:["Hot"],productIds:[]}]
const seats=Array.from({length:12},(_,i)=>i+1)
const choices=Object.fromEntries(seats.map(n=>[menuChoiceKey(n,"s2"),n%2===0?"i2":"i3"]))
const withStatus=(d:ServiceTicketDraft,state:ServiceTicket["state"]="hold",confirmed=false):ServiceTicket=>({...d,state,confirmedAt:confirmed?at:null,confirmedBy:confirmed?"cook":null,events:[{state,at,by:"owner"}]})
const card=(tickets:ServiceTicket[]):LiveServiceCard=>({id:randomUUID(),orderId:"pos-private-id",revision:1,updatedAt:at,archivedAt:null,label:"Table private label",mode:"restaurant",covers:12,date,notes:"private allergy and guest details",arrivedAt:at,seatedAt:at,departedAt:null,tickets})
const options={seat:(n:number)=>`Seat ${n}`,state:(s:string)=>s,review:"Review",confirmed:"Confirmed"}

describe("digital service with existing menu and POS separate",()=>{
  it("12 covers choose 6 fish/6 beef, 24 actual course tasks instead of estimating mix or adding sales",()=>{
    const groups=menuChoiceGroups(menu);expect(groups).toHaveLength(1)
    expect(()=>menuTicketsForSeats(menu,recipes,stations,seats,{},"",randomUUID)).toThrow("choice-required")
    const tasks=menuTicketsForSeats(menu,recipes,stations,seats,choices,"",randomUUID)
    expect(tasks).toHaveLength(24);expect(tasks.filter(t=>t.dish==="Fish")).toHaveLength(6);expect(tasks.filter(t=>t.dish==="Beef")).toHaveLength(6)
    expect(tasks.filter(t=>t.station==="Cold pass").reduce((n,t)=>n+t.quantity,0)).toBe(12)
    expect(tasks.every(t=>t.quantity===1&&!Object.hasOwn(t,"price")&&!Object.hasOwn(t,"cost"))).toBe(true)
    expect(menu.items).toHaveLength(3);expect(validServiceDraft({label:"Table 12",date,mode:"restaurant",covers:12,notes:"",tickets:tasks})).toBe(true)
    expect(validServiceDraft({label:"Table 12",date,mode:"restaurant",covers:11,notes:"",tickets:tasks})).toBe(false)
  })
  it("does not skip orphan recipe steps or missing references",()=>{
    expect(()=>menuTicketsForSeats({...menu,items:[...menu.items,{...menu.items[0],id:"orphan",stepId:"missing"}]},recipes,stations,[1],choices,"",randomUUID)).toThrow("menu-step-missing")
    expect(()=>menuTicketsForSeats(menu,recipes.slice(0,1),stations,[1],choices,"",randomUUID)).toThrow("missing-recipe")
  })
  it("requires kitchen restriction confirmation before fire, preserves stage and role distinctions",()=>{
    const d=menuTicketsForSeats(menu,recipes,stations,[1],choices,"No nuts",randomUUID)[0]
    const roles={orders:true,kitchen:false},kit={orders:false,kitchen:true}
    const called=withStatus(d,"called")
    expect(nextServiceStates(withStatus(d),roles)).toEqual(["called"])
    expect(ticketTransitionAllowed(called,"fire",kit)).toBe(false);expect(canConfirmRestriction(called,roles)).toBe(false);expect(canConfirmRestriction(called,kit)).toBe(true)
    expect(serviceTransitionCommand([called],"fire",kit)).toBeNull()
    expect(ticketTransitionAllowed(withStatus(d,"called",true),"fire",kit)).toBe(true)
    expect(ticketTransitionAllowed(withStatus(d,"fire",true),"ready",kit)).toBe(true)
    expect(ticketTransitionAllowed(withStatus(d,"ready",true),"sent",kit)).toBe(true)
    expect(ticketTransitionAllowed(withStatus(d,"sent",true),"delivered",roles)).toBe(true)
    expect(ticketTransitionAllowed(withStatus(d,"sent",true),"delivered",kit)).toBe(false)
    expect(ticketTransitionAllowed(withStatus(d,"hold"),"delivered",roles)).toBe(false)
  })
  it("projects KDS per station/pass, edits held tickets only, customer sees only numeric progress independent of payment",()=>{
    const tasks=menuTicketsForSeats(menu,recipes,stations,seats,choices,"private restriction",randomUUID).map((d,i)=>withStatus(d,i<4?"delivered":i<12?"ready":"hold"))
    const c=card(tasks);expect(stationTickets([c],"Cold pass")).toHaveLength(4);expect(stationTickets([c],"Hot pass")).toHaveLength(4)
    expect(draftFromCard(c).tickets).toHaveLength(12);expect(serviceCardSummary(c).byState.delivered).toBe(4)
    const pub=publicServiceProgress(c);expect(pub).toEqual({active:true,total:24,delivered:4});expect(validPublicServiceProgress(pub)).toBe(true)
    expect(JSON.stringify(pub)).not.toMatch(/private|pos-|restriction|Table|Fish|owner/)
    expect(validPublicServiceProgress({...pub,notes:"secret"})).toBe(false)
    expect(publicServiceProgress({...c,departedAt:at})).toEqual({active:false,total:0,delivered:0})
    expect(parseLiveServiceRow({id:c.id,order_id:c.orderId,revision:c.revision,updated_at:c.updatedAt,archived_at:null,data:{...c}}).tickets).toHaveLength(24)
  })
  it("reuses approved printable template, retains adaptations, refuses oversized print instead of clipping",()=>{
    const tasks=menuTicketsForSeats(menu,recipes,stations,seats,choices,"No nuts",randomUUID).map(d=>withStatus(d,"sent",true))
    const c=card(tasks),d=printableLiveCard(c,null,options)
    expect(d).not.toBeNull();expect(d!.rows).toHaveLength(24);expect(d!.rows[0].label).toContain("Confirmed: No nuts");expect(validateServiceCard(d!)).toBeNull()
    expect(printableLiveCard({...c,tickets:[...tasks,...tasks,...tasks,...tasks]},null,options)).toBeNull()
    expect(printableLiveCard({...c,tickets:[...tasks,...tasks,...tasks,...tasks]},1,options)).not.toBeNull()
  })
})
