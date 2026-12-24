import {randomUUID} from "node:crypto"
import {createClient} from "@supabase/supabase-js"
import {test,expect,isLocal,localEnv} from "./fixtures"

test("barcode catalog tenant, immutable presentation, exact links, Foodie trial and export roundtrip",async({page})=>{
 test.skip(!isLocal(),"Local Supabase only")
 const env=localEnv(),url=env.NEXT_PUBLIC_SUPABASE_URL,opts={auth:{persistSession:false,autoRefreshToken:false}}
 const admin=createClient(url,env.SUPABASE_SERVICE_ROLE_KEY,opts)
 const outsider=createClient(url,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,opts)
 const owner=env.E2E_OWNER_ID,business="test-barcode-"+randomUUID(),ing=business+"-ingredient"
 const trial=createClient(url,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,opts)
 const email=randomUUID()+"@example.test",password="TEST-"+randomUUID()
 let trialId:string|undefined
 const call=async(body:Record<string,unknown>,scope:string|null=business)=>{
  const response=await page.request.post("/api/barcode/catalog",{data:{context:"ingredients",businessId:scope,...body}})
  return {status:response.status(),data:await response.json()}
 }
 try{
  expect((await admin.from("businesses").insert({id:business,owner_id:owner,name:"Barcode E2E",data:{}})).error).toBeNull()
  expect((await admin.from("ingredients").insert({id:ing,business_id:business,owner_id:owner,name:"Synthetic bottle",category:"VINOS",data:{unit:"mililitros",pricing:{purchasePrice:12345}}})).error).toBeNull()
  const provider=(await call({op:"createProvider",operationId:randomUUID(),name:"Supplier A"})).data
  const pack=(await call({op:"createPresentation",operationId:randomUUID(),ingredientId:ing,label:"500ml",unit:"mililitros",content:500})).data
  const identity={kind:"gtin",canonical:"04006381333931"}
  const linked=await call({op:"link",ingredientId:ing,presentationId:pack.id,identity})
  expect(linked.status).toBe(200)
  expect((await call({op:"link",ingredientId:ing,presentationId:pack.id,identity})).data).toEqual(linked.data)
  const resolution=(await call({op:"resolve",context:"inventory",identity})).data
  expect(resolution.status).toBe("matched");expect(resolution.matches[0]).toMatchObject({ingredientId:ing,content:500,unit:"mililitros",archived:false})
  expect(JSON.stringify(resolution)).not.toContain("12345")
  await call({op:"associateProvider",ingredientId:ing,providerId:provider.id})
  const batchIdentity={kind:"gtin",canonical:"00012345678905"}
  const batch={op:"linkBatch",operationId:randomUUID(),lines:[{ingredientId:ing,identity:batchIdentity,presentationId:pack.id}]}
  expect((await call(batch)).data).toEqual({status:"confirmed",count:1})
  expect((await call(batch)).data).toEqual({status:"confirmed",count:1})
  const rollbackIdentity={kind:"gtin",canonical:"05901234123457"}
  expect((await call({op:"linkBatch",operationId:randomUUID(),lines:[{ingredientId:ing,identity:rollbackIdentity},{ingredientId:"not-in-scope",identity:batchIdentity}]})).status).toBe(400)
  expect((await call({op:"resolve",identity:rollbackIdentity})).data.status).toBe("unknown")
  const snapshot=(await call({op:"export"})).data
  expect((await call({op:"import",snapshot})).data.status).toBe("imported")
  expect((await call({op:"archivePresentation",id:pack.id})).data.status).toBe("archived")
  expect((await call({op:"resolve",context:"inventory",identity})).data.status).toBe("archived")
  // The original ingredient remains unchanged.
  expect((await admin.from("ingredients").select("data").eq("id",ing).single()).data?.data.pricing.purchasePrice).toBe(12345)
  expect((await outsider.auth.signInWithPassword({email:env.E2E_SECOND_EMAIL,password:env.E2E_SECOND_PASSWORD})).error).toBeNull()
  expect((await outsider.rpc("barcode_catalog",{p_request:{op:"resolve",context:"inventory",businessId:business,identity}})).error).not.toBeNull()
  expect((await outsider.from("barcode_aliases").select("*")).error).not.toBeNull()
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true});expect(created.error).toBeNull();trialId=created.data.user!.id
  expect((await trial.auth.signInWithPassword({email,password})).error).toBeNull()
  const ids=Array.from({length:11},()=>randomUUID())
  expect((await admin.from("ingredients").insert(ids.map(id=>({id,owner_id:trialId,business_id:null,name:id,category:"OTROS",data:{unit:"unidad"}})))).error).toBeNull()
  const resolveTrial=async(op:string,arg:Record<string,unknown>)=>(await trial.rpc("barcode_catalog",{p_request:{op,context:"ingredients",businessId:null,...arg}}))
  const codes=[]
  for(const id of ids){const result=await resolveTrial("ensureInternal",{ingredientId:id});expect(result.error).toBeNull();codes.push(result.data.canonical)}
  for(const code of codes.slice(0,10)){expect((await resolveTrial("resolve",{identity:{kind:"internal",canonical:code}})).data.status).toBe("matched")}
  expect((await resolveTrial("resolve",{identity:{kind:"internal",canonical:codes[0]}})).data.status).toBe("matched")
  expect((await resolveTrial("resolve",{identity:{kind:"internal",canonical:codes[10]}})).data.status).toBe("limit")
  const quotaCode={kind:"gtin",canonical:"00012345678905"}
  expect((await resolveTrial("linkBatch",{operationId:randomUUID(),lines:[{ingredientId:ids[10],identity:quotaCode}]})).error?.message).toContain("barcode_trial_limit")
  expect((await resolveTrial("resolve",{identity:quotaCode})).data.status).toBe("unknown")
 }finally{
  await outsider.auth.signOut()
  await trial.auth.signOut()
  if(trialId)await admin.auth.admin.deleteUser(trialId)
  await admin.from("businesses").delete().eq("id",business)
 }
})

test("unknown barcode opens the complete ingredient form; only a separate confirmation links it",async({page})=>{
 test.skip(!isLocal(),"Local Supabase only")
 const env=localEnv(),admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 const business="test-barcode-create-"+randomUUID(),owner=env.E2E_OWNER_ID
 const identity={kind:"gtin",canonical:"07351353712342"}
 const resolve=async()=>await (await page.request.post("/api/barcode/catalog",{data:{op:"resolve",context:"ingredients",businessId:business,identity}})).json()
 try{
  expect((await admin.from("businesses").insert({id:business,owner_id:owner,name:"Scanner create E2E",data:{}})).error).toBeNull()
  await page.goto("/ingredientes?business="+business)
  await page.getByTestId("scanner-open-catalog").click()
  const scanner=page.getByTestId("scanner-dialog")
  await scanner.locator("#scanner-code").fill("7351353712342")
  await scanner.getByRole("button",{name:"Buscar código",exact:true}).click()
  await scanner.getByRole("button",{name:"Crear nuevo",exact:true}).click()
  const dialog=page.getByRole("dialog",{name:/Agregar nuevo ingrediente/})
  await expect(dialog).toBeVisible()
  expect((await resolve()).status).toBe("unknown")
  await dialog.locator("#name").fill("Synthetic scanner ingredient")
  await dialog.locator('[data-journey="ing-next"]').click()
  await dialog.locator("#purchasePrice").fill("100")
  await dialog.locator("#netContent").fill("1000")
  await dialog.locator('[data-journey="ing-next"]').click()
  await dialog.locator('[data-journey="ing-next"]').click()
  await dialog.locator('[data-journey="ing-submit"]').click()
  const review=page.getByTestId("scanner-created-ingredient-review")
  await expect(review).toBeVisible()
  expect((await resolve()).status).toBe("unknown")
  const ingredient=(await admin.from("ingredients").select("id,data").eq("business_id",business).eq("name","Synthetic scanner ingredient").single())
  expect(ingredient.error).toBeNull()
  await review.getByRole("button",{name:"Sin presentación confirmada",exact:true}).click()
  await review.getByRole("button",{name:"Confirmar vínculo",exact:true}).click()
  await expect(review).toBeHidden()
  const linked=await resolve()
  expect(linked.status).toBe("matched")
  expect(linked.matches[0]).toMatchObject({ingredientId:ingredient.data!.id,presentationId:null})
  const after=await admin.from("ingredients").select("data").eq("id",ingredient.data!.id).single()
  expect(after.data?.data).toEqual(ingredient.data!.data)
 }finally{await admin.from("businesses").delete().eq("id",business)}
})
