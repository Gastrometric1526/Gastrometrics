import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
import { GET, POST } from "./route"
import { EXAMPLE_INGREDIENT_NAMES, EXAMPLE_RECIPE_NAMES } from "@/lib/example-seed"
const old="2026-12-01T00:00:00Z"
const m=vi.hoisted(()=>({user:null as any,tables:{} as Record<string,any[]>,failing:new Set<string>(),calls:[] as {table:string;filter?:unknown}[],insert:vi.fn(),updateUser:vi.fn()}))
vi.mock("@/lib/supabase/server",()=>({getSupabaseServerClient:()=>({auth:{getUser:async()=>({data:{user:m.user}}),updateUser:m.updateUser}})}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({from:(table:string)=>{
 m.calls.push({table});let rows=[...(m.tables[table]??[])],limit=Infinity;const apply=()=>({data:rows.slice(0,limit),count:rows.length,error:m.failing.has(table)?new Error("offline"):null});
 const q:any={select:()=>q,eq:(k:string,v:unknown)=>{m.calls.push({table,filter:[k,v]});rows=rows.filter(x=>x[k]===v);return q},neq:(k:string,v:unknown)=>{rows=rows.filter(x=>x[k]!==v);return q},is:(k:string,v:unknown)=>{rows=rows.filter(x=>x[k]===v);return q},in:(k:string,vs:unknown[])=>{rows=rows.filter(x=>vs.includes(x[k]));return q},not:(k:string,op:string,v:string)=>{if(op==="in")rows=rows.filter(x=>!v.includes(JSON.stringify(x[k])));return q},limit:(n:number)=>{limit=n;return q},maybeSingle:async()=>({...apply(),data:rows[0]??null}),insert:m.insert,then:(resolve:(x:any)=>void)=>resolve(apply())};return q
}})}))
const owner=(table:string,value:Record<string,unknown>)=>(m.tables[table]??=[]).push({id:`${table}-${m.tables[table]?.length??0}`,owner_id:"me",business_id:null,...value})
const read=async()=>await (await GET()).json()
beforeEach(()=>{m.user={id:"me",created_at:old,user_metadata:{}};m.tables={};m.calls=[];m.failing.clear();m.insert.mockReset().mockResolvedValue({error:null});m.updateUser.mockReset().mockResolvedValue({error:null});vi.stubEnv("GM_WELCOME_REOFFER_ENABLED","true")})
afterEach(()=>vi.unstubAllEnvs())
describe("GET /api/account/onboarding second chance",()=>{
 it("uses session identity only, no reads when unauthenticated or already completed",async()=>{
  m.user=null;expect(await read()).toMatchObject({due:false,known:false});expect(m.calls).toHaveLength(0)
  m.user={id:"me",created_at:old,user_metadata:{gm_onboarding:{status:"done",at:old}}};expect(await read()).toMatchObject({due:false,known:true});expect(m.calls).toHaveLength(0)
 })
 it("historical skipped/partial owner reopens; new skip or terminal backup closes",async()=>{
  m.user.user_metadata={gm_onboarding:{status:"skipped",at:old}};owner("ingredients",{name:"Flour",category:"OTHER"});expect(await read()).toMatchObject({due:true,known:true,target:{businessId:null,hasIngredients:true}})
  m.tables.product_events=[{business_id:"me",event_name:"welcome:v2:skipped",created_at:old}];expect(await read()).toMatchObject({due:false,known:true})
 })
 it("does not mistake another account's records or sample seed for activity",async()=>{
  owner("ingredients",{owner_id:"other",name:"Flour"});owner("ingredients",{name:EXAMPLE_INGREDIENT_NAMES[0]});owner("recipes",{name:EXAMPLE_RECIPE_NAMES[0]});owner("recipes",{owner_id:"other",name:"Real"});expect(await read()).toMatchObject({due:true,target:{hasIngredients:false}})
 })
 it("stops for own real recipe in any business / subrecipe and current or legacy invited member",async()=>{
  owner("recipes",{name:"Stock",business_id:"another",is_sub_recipe:true});expect(await read()).toMatchObject({due:false,known:true});m.tables.recipes=[]
  m.tables.team_members=[{id:"member",invited_user_id:"me"}];expect(await read()).toMatchObject({due:false,known:true});m.tables.team_members=[]
  m.tables.business_members=[{user_id:"me",business_id:"foreign",role:"member"}];expect(await read()).toMatchObject({due:false,known:true})
 })
 it("protects operational records (not the business row itself or automatically configured floor)",async()=>{
  owner("businesses",{id:"kitchen",name:"Kitchen",created_at:old});owner("pos_data",{kind:"floor"});expect(await read()).toMatchObject({due:true,target:{businessId:"kitchen"}})
  for(const tbl of ["products","menus","purchase_orders","sales_imports","invoices","inventory_snapshots","pos_data"]){owner(tbl,tbl==="pos_data"?{kind:"order"}:{});expect(await read(),tbl).toMatchObject({due:false,known:true});m.tables[tbl]=[]}
  m.tables.activity_log=[{id:1,user_id:"me",module:"inventario",action:"created"}];expect(await read()).toMatchObject({due:false,known:true})
 })
 it("selects owner business with ingredients but never locked or another person's data; expired plan Foodie retention",async()=>{
  owner("businesses",{id:"first",name:"Oldest",created_at:old});owner("businesses",{id:"second",name:"Second",created_at:"2026-12-02T00:00:00Z"});owner("businesses",{id:"foreign",owner_id:"other",name:"Foreign",created_at:old})
  owner("ingredients",{business_id:"second",name:"Tomato",category:"VEG"});owner("ingredients",{business_id:"foreign",owner_id:"other",name:"Private"})
  m.tables.account_plans=[{account_id:"me",plan_slug:"chef-ejecutivo",plan_expires_at:old,extra_businesses:0}]
  expect(await read()).toMatchObject({due:true,target:{businessId:"first",hasIngredients:false}})
  m.tables.account_plans[0].plan_expires_at=null;expect(await read()).toMatchObject({due:true,target:{businessId:"second",hasIngredients:true}})
 })
 it("fail closed on any unavailable read and marks unknown (not a false 'no data')",async()=>{
  m.failing.add("products");expect(await read()).toEqual({due:false,known:false})
 })
 it("kill switch prevents historical retry and owner-business expansion",async()=>{
  vi.stubEnv("GM_WELCOME_REOFFER_ENABLED","false");m.user.user_metadata={gm_onboarding:{status:"skipped",at:old}};expect(await read()).toMatchObject({due:false,known:true});m.user.user_metadata={};owner("businesses",{id:"kitchen",name:"Kitchen",created_at:old});expect(await read()).toMatchObject({due:false,known:true})
 })
})
describe("POST terminal decision backup",()=>{
 it("records versioned skip only for authenticated account; deduplicates",async()=>{
  const request=()=>new Request("http://localhost/api/account/onboarding",{method:"POST",body:JSON.stringify({event:"v2:skipped",userId:"me"})})
  expect((await POST(request())).status).toBe(200);expect(m.insert).toHaveBeenCalledWith({event_name:"welcome:v2:skipped",business_id:"me"});expect(m.updateUser).toHaveBeenCalledWith({data:{gm_onboarding:expect.objectContaining({status:"skipped",version:"2026-12-30-v2"})}})
  m.tables.product_events=[{business_id:"me",event_name:"welcome:v2:skipped"}];m.user.user_metadata={gm_onboarding:{status:"skipped",at:old,version:"2026-12-30-v2"}};m.insert.mockClear();m.updateUser.mockClear();expect((await POST(request())).status).toBe(200);expect(m.insert).not.toHaveBeenCalled();expect(m.updateUser).not.toHaveBeenCalled()
 })
})

  // Otra cuenta abierta en el mismo navegador no puede cerrar la decisión de la anterior.
  it("rejects terminal action after account switch, keeps historical done",async()=>{
    const request=(userId:string)=>new Request("http://localhost/api/account/onboarding",{method:"POST",body:JSON.stringify({event:"v2:skipped:2",userId})})
    expect((await POST(request("other"))).status).toBe(409);expect(m.insert).not.toHaveBeenCalled();expect(m.updateUser).not.toHaveBeenCalled()
    m.user.user_metadata={gm_onboarding:{status:"done",at:old}};expect((await POST(request("me"))).status).toBe(200);expect(m.updateUser).not.toHaveBeenCalled()
  })
  it("keeps terminal backup if auth metadata fails; reports failure only if both fail",async()=>{
    const request=()=>new Request("http://localhost/api/account/onboarding",{method:"POST",body:JSON.stringify({event:"v2:done",userId:"me"})})
    m.updateUser.mockResolvedValue({error:new Error("auth unavailable")});expect((await POST(request())).status).toBe(200);expect(m.insert).toHaveBeenCalledWith({event_name:"welcome:v2:done",business_id:"me"})
    m.failing.add("product_events");expect((await POST(request())).status).toBe(503)
  })

it("rejects new telemetry after switching accounts, while tolerating old clients non-v2 requests", async () => {
  const request=(body:unknown)=>new Request("http://localhost/api/account/onboarding",{method:"POST",body:JSON.stringify(body)})
  expect((await POST(request({event:"v2:shown",userId:"other"}))).status).toBe(409)
  expect((await POST(request({event:"v2:shown"}))).status).toBe(409)
  expect((await POST(request({event:"manual:2",userId:"other"}))).status).toBe(409)
  expect(m.insert).not.toHaveBeenCalled()
  expect((await POST(request({event:"shown"}))).status).toBe(200)
  expect((await POST(request({event:"v2:shown",userId:"me"}))).status).toBe(200)
})
