// Disposable Supabase only; tests real RLS, versioned updates and lost acknowledgement.
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { test, expect,isLocal,localEnv } from "./fixtures"

test("POS offline receipts are atomic, immutable, scoped and survive later edits or closure",async()=>{
  test.skip(!isLocal(),"Local Supabase only")
  const env=localEnv(), auth={persistSession:false,autoRefreshToken:false}
  const admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth})
  const owner=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth})
  const other=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth})
  const id=randomUUID(),attempt=randomUUID(),uid=env.E2E_OWNER_ID
  expect((await owner.auth.signInWithPassword({email:env.E2E_EMAIL,password:env.E2E_PASSWORD})).error).toBeNull()
  expect((await other.auth.signInWithPassword({email:env.E2E_SECOND_EMAIL,password:env.E2E_SECOND_PASSWORD})).error).toBeNull()
  try{
    expect((await owner.from("pos_data").insert({id,owner_id:uid,business_id:null,kind:"order",data:{rev:1,items:[]},sync_attempt_id:attempt})).error).toBeNull()
    const receipt=await owner.from("pos_sync_receipts").select("attempt_id,order_id,revision").eq("attempt_id",attempt).single()
    expect(receipt.error).toBeNull()
    expect(receipt.data).toEqual({attempt_id:attempt,order_id:id,revision:1})
    const duplicate=await owner.from("pos_data").update({data:{rev:2,items:[{quantity:2}]},sync_attempt_id:attempt}).eq("id",id)
    expect(duplicate.error?.code).toBe("23505")
    const row=await owner.from("pos_data").select("data").eq("id",id).single()
    expect(row.data?.data).toEqual({rev:1,items:[]})
    expect((await owner.from("pos_data").update({data:{rev:2,items:[]},sync_attempt_id:null}).eq("id",id)).error).toBeNull()
    expect((await owner.from("pos_data").delete().eq("id",id)).error).toBeNull()
    expect((await owner.from("pos_sync_receipts").select("revision").eq("attempt_id",attempt).single()).data).toEqual({revision:1})
    expect((await other.from("pos_sync_receipts").select("revision").eq("attempt_id",attempt)).data).toEqual([])
    expect((await owner.from("pos_sync_receipts").delete().eq("attempt_id",attempt)).error).not.toBeNull()
  } finally{
    await admin.from("pos_data").delete().eq("id",id)
    await admin.from("pos_sync_receipts").delete().eq("attempt_id",attempt)
  }
})
