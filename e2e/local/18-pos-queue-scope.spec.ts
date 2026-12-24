/** Real Salon route, local Supabase only; synthetic outbox rows never reach another account. */
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv } from "./fixtures"

test("Salon replays only the signed-in account and business outbox, preserving other and legacy records",async({page})=>{
  test.skip(!isLocal(),"Local Supabase only")
  const env=localEnv()
  const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const business="test-scoped-pos-"+randomUUID(),uid=env.E2E_OWNER_ID,otherUid=randomUUID()
  const ids=[randomUUID(),randomUUID(),randomUUID()]
  const scope={userId:uid,businessId:business}
  const otherScope={userId:otherUid,businessId:business}
  const queueKey=(s:{userId:string;businessId:string})=>"gm_pos_queue:v2:"+encodeURIComponent(s.userId)+":"+encodeURIComponent(s.businessId)
  const order=(id:string)=>({id,tableId:null,tableLabel:"Synthetic queue test",areaName:null,channel:"takeaway",guests:1,waiter:null,openedAt:new Date().toISOString(),status:"open",items:[],updatedAt:new Date().toISOString()})
  const envelope=(s:typeof scope,id:string)=>JSON.stringify({schema:2,scope:s,orders:{[id]:{base:null,mine:order(id),queuedAt:new Date().toISOString(),version:randomUUID(),attempt:null}}})
  const own=envelope(scope,ids[0]),other=envelope(otherScope,ids[1]),legacy=JSON.stringify({[ids[2]]:{base:null,mine:order(ids[2])}})
  try{
    expect((await db.from("businesses").insert({id:business,owner_id:uid,name:"POS queue E2E",data:{}})).error).toBeNull()
    await page.goto("/dashboard")
    await page.evaluate(({ownKey,own,otherKey,other,legacyKey,legacy})=>{
      localStorage.setItem(ownKey,own);localStorage.setItem(otherKey,other);localStorage.setItem(legacyKey,legacy)
    },{ownKey:queueKey(scope),own,otherKey:queueKey(otherScope),other,legacyKey:"gm_pos_queue:"+business,legacy})
    await page.goto("/salon?business="+business)
    await expect(page.locator('[data-tour="salon-header"]')).toBeVisible()
    const pending=page.getByTestId("pos-queue-pending")
    await expect(pending).toContainText("1")
    await pending.getByRole("button").click()
    await expect.poll(async()=>{const r=await db.from("pos_data").select("id").in("id",ids);return r.data?.map(x=>x.id)??[]},{timeout:20000}).toEqual([ids[0]])
    await expect(pending).toHaveCount(0)
    // The other-account and unscoped legacy bytes remain untouched.
    const stored=await page.evaluate(({otherKey,legacyKey})=>[localStorage.getItem(otherKey),localStorage.getItem(legacyKey)],{otherKey:queueKey(otherScope),legacyKey:"gm_pos_queue:"+business})
    expect(stored).toEqual([other,legacy])
  } finally{
    await db.from("pos_data").delete().eq("business_id",business)
    await db.from("businesses").delete().eq("id",business)
  }
})
