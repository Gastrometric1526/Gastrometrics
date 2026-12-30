import { beforeEach, describe, expect, it, vi } from "vitest"
import { GET } from "./route"
const m = vi.hoisted(()=>({ authorized:true, rows:[] as any[], reads:vi.fn() }))
vi.mock("@/lib/admin-auth",()=>({hasAdminSession:async()=>m.authorized}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({
  auth:{admin:{listUsers:async()=>({data:{users:[{id:"a",email:"a@example.invalid"}]},error:null})}},
  from:(table:string)=>{ m.reads(table);let rows=[...m.rows];const q:any={ select:()=>q,or:()=>{rows=rows.filter(r=>r.action==="imported"||r.module==="manual");return q},eq:(k:string,v:string)=>{rows=rows.filter(r=>r[k]===v);return q},gte:()=>q,order:()=>q,range:(a:number,b:number)=>Promise.resolve({data:rows.slice(a,b+1),error:null}),limit:(n:number)=>Promise.resolve({data:rows.slice(0,n),error:null})};return q }
})}))
const base={user_id:"a",user_name:"Chef A",module:"recetas",created_at:new Date().toISOString()}
beforeEach(()=>{m.authorized=true;m.rows=[];m.reads.mockClear()})
describe("admin recipe origin records",()=>{
  it("fails closed without admin identity",async()=>{m.authorized=false;expect((await GET()).status).toBe(401);expect(m.reads).not.toHaveBeenCalled()})
  it("keeps historical imports distinct, excludes creations from import metrics and returns no private fields",async()=>{
    m.rows=[{...base,action:"created",entity_label:"Manual",metadata:{recipeSaved:true,source:"manual",recipeIds:["r1"],count:1}},
      {...base,action:"imported",entity_label:"Pan",metadata:{recipeSaved:true,source:"archivo",format:"word",recipeIds:["r2"],count:1,file:"PRIVATE_SOURCE",url:"PRIVATE_URL",author:"PRIVATE_AUTHOR",price:99}},
      {...base,action:"imported",entity_label:"Legacy",metadata:{format:"pdf",count:1,file:"PRIVATE_FILE"}}]
    const res=await GET();expect(res.status).toBe(200);const data=await res.json()
    expect(data.totals).toMatchObject({imports7:2,imports30:2,importRows30:2})
    expect(data.kinds30.recetas).toMatchObject({imports:2,rows:2})
    expect(data.events.find((e:any)=>e.file==="Pan")).toMatchObject({createdAt:base.created_at,recipeOrigin:{confirmed:true,source:"archivo",format:"word",action:"imported"}})
    expect(data.events.find((e:any)=>e.file==="Legacy")).toMatchObject({recipeOrigin:{confirmed:false,source:null,format:"pdf"}})
    expect(data.events.find((e:any)=>e.file==="Manual")).toMatchObject({recipeOrigin:{confirmed:true,source:"manual",format:null,action:"created"}})
    expect(JSON.stringify(data)).not.toContain("PRIVATE")
    expect(JSON.stringify(data)).not.toContain("recipeIds")
  })
})
