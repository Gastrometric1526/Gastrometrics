import {describe,it,expect} from "vitest"
import {buildServiceTimingReport,projectTimingCard,timingStats,timingMinutes,type TimingCard,type TimingTicket} from "./service-timing-report"
const range={from:"2026-12-01",to:"2026-12-31"}
const at=(m:number)=>new Date(Date.UTC(2026,11,15,12,m)).toISOString()
const ticket=(id:string,course:number,start:number,menuId:string|null="menu",overrides:Partial<TimingTicket>={}):TimingTicket=>({
 id,course,seat:1,recipeId:id,dish:"Dish "+id,menuId,menuLabel:menuId??"",station:"Hot",state:"delivered",
 events:["hold","called","fire","ready","sent","delivered"].map((state,i)=>({state:state as TimingTicket["state"],at:at(start+[0,1,2,12,15,17][i])})),...overrides
})
const card=(overrides:Partial<TimingCard>={}):TimingCard=>({id:"a",mode:"restaurant",date:"2026-12-15",arrivedAt:at(0),seatedAt:at(1),departedAt:at(80),tickets:[ticket("a",1,5),ticket("b",2,30)],...overrides})
describe("recorded service timing analytics",()=>{
 it("computes only recorded lifecycle intervals and sample counts",()=>{
  const [g]=buildServiceTimingReport([card()],range)
  expect(g.stats.first).toMatchObject({count:1,median:22})
  expect(g.stats.prep).toMatchObject({count:2,median:10})
  expect(g.stats.pass).toMatchObject({count:2,median:3})
  expect(g.stats.readyDelivered).toMatchObject({count:2,median:5})
  expect(g.stats.transfer).toMatchObject({count:2,median:2})
  expect(g.stats.courses).toMatchObject({count:1,median:25})
  expect(g.stats.duration).toMatchObject({count:1,median:80})
  expect(g.days[0].fired).toBe(2)
  expect(g.weeks[0]).toMatchObject({date:"2026-12-14",fired:2})
  expect(g.hours.reduce((s,x)=>s+x.fired,0)).toBe(2)
 })
 it("does not merge service modes, distinct named menus, unspecified or mixed cards",()=>{
  const groups=buildServiceTimingReport([card(),card({id:"b",mode:"catering"}),card({id:"c",tickets:[ticket("z",1,1,"other")]}),card({id:"d",tickets:[ticket("d",1,1,null)]}),card({id:"e",tickets:[ticket("e",1,1),ticket("f",2,30,"other")]})],range)
  expect(groups).toHaveLength(5)
 })
 it("omits card metrics for dish and station filters",()=>{
  const [g]=buildServiceTimingReport([card()],range,{dish:JSON.stringify(["recipe","a"])})
  expect(g.stats.prep.count).toBe(1)
  expect(g.stats.first.count).toBe(0)
  expect(g.stats.duration.median).toBeNull()
  expect(g.stats.courses.median).toBeNull()
 })
 it("rejects malformed or out-of-sequence histories; does not report phantom zeros",()=>{
  const bad=ticket("bad",1,5)
  bad.events![3].at=at(2)
  const [g]=buildServiceTimingReport([card({tickets:[bad],arrivedAt:null,departedAt:null})],range)
  expect(g.stats.prep).toMatchObject({count:0,median:null,mean:null,p90:null,outliers:null})
  expect(g.stats.first.count).toBe(0)
  expect(g.days).toHaveLength(0)
  expect(timingMinutes(0)).toBe("0")
  expect(timingMinutes(1.235)).toBe("1.24")
  expect(timingMinutes(null)).toBe("—")
 })
 it("excludes nonexistent consecutive intervals and invalid dates, retains verified same-time intervals",()=>{
  const a=ticket("a",1,1),b=ticket("b",3,30)
  const [g]=buildServiceTimingReport([card({tickets:[a,b]})],range)
  expect(g.stats.courses.count).toBe(0)
  a.events![3].at=a.events![2].at
  const [h]=buildServiceTimingReport([card({tickets:[a],arrivedAt:"2026-02-31T12:00:00Z"})],range)
  expect(h.stats.prep.median).toBe(0);expect(h.stats.first.count).toBe(0)
 })
 it("only identifies upper outliers with at least four samples",()=>{
  expect(timingStats([1,1,1,100])).toMatchObject({count:4,median:1,outliers:1})
  expect(timingStats([1,1,100]).outliers).toBeNull()
 })
 it("omits private service details from projection",()=>{
  const t={...ticket("a",1,1),restriction:"PRIVATE",events:ticket("a",1,1).events!.map(e=>({...e,by:"ACTOR"}))}
  const result=projectTimingCard({id:"a",data:{...card({tickets:[t]}),label:"TABLE",notes:"PRIVATE",orderId:"SECRET"}})
  expect(JSON.stringify(result)).not.toMatch(/PRIVATE|ACTOR|TABLE|SECRET/)
 })
})
