/** Completes real scanned receipts, supplier returns and manual sales against
 * a disposable synthetic Supabase. Run independently in both full suites. */
import {createClient} from "@supabase/supabase-js"
import {randomUUID} from "node:crypto"
import {test,expect,isLocal,localEnv} from "./fixtures"
import es from "../../lib/i18n/locales/es"
import {productRef} from "../../lib/products"
import {RECEIPT_REVIEW_COPY} from "../../lib/i18n/receipt-review-copy"

test("scanned standalone receipt, explicit review and partial return preserve stock and unknown valuation",async({page,errors})=>{
 test.skip(!isLocal(),"Disposable local Supabase only")
 test.setTimeout(120000)
 const env=localEnv(),db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
 const business="qa-scanned-receipt-"+randomUUID(),ingredient=business+"-oil",owner=env.E2E_OWNER_ID,label="Aceite QA recepción"
 const must=(r:{error:unknown})=>{if(r.error)throw r.error}
 const pricing={purchasePrice:10,netContent:500,pricePerUnit:.02,weightedAverageCost:.02}
 const stock=async()=>{const r=await db.from("inventory_items").select("data").eq("id",ingredient).single();must(r);return r.data?.data.currentStock}
 const receipts=async()=>{const r=await db.from("purchase_receipt_operations").select("id,lines,stock_applied,reference").eq("business_id",business);must(r);return r.data??[]}
 const returns=async()=>{const r=await db.from("purchase_receipt_returns").select("receipt_id,lines,stock_applied").eq("business_id",business);must(r);return r.data??[]}
 const api=async(body:Record<string,unknown>)=>{const r=await page.request.post("/api/barcode/catalog",{data:{context:"ingredients",businessId:business,...body}});expect(r.status()).toBe(200);return r.json()}
 try {
  must(await db.from("businesses").insert({id:business,owner_id:owner,name:"Recepción QA",data:{}}))
  must(await db.from("ingredients").insert({id:ingredient,owner_id:owner,business_id:business,name:label,category:"ACEITES",data:{unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing}}))
  must(await db.from("inventory_items").insert({id:ingredient,owner_id:owner,business_id:business,data:{name:label,unit:"mililitros",currentStock:500,minStock:0,price:10}}))
  const pack=await api({op:"createPresentation",operationId:randomUUID(),ingredientId:ingredient,label:"500 ml",unit:"mililitros",content:500})
  expect((await api({op:"link",ingredientId:ingredient,presentationId:pack.id,identity:{kind:"gtin",canonical:"04006381333931"}})).status).toBe("saved")
  await page.setViewportSize({width:390,height:844})
  await page.goto("/ordenes-compra?business="+business,{waitUntil:"networkidle"})
  await page.getByTestId("receipt-review-open").click()
  const review=page.getByTestId("receipt-ocr-review")
  await review.getByTestId("scanner-open-receiving").click()
  const d=page.getByTestId("scanner-dialog")
  await d.getByLabel(es.scanner_manual,{exact:true}).fill("4006381333931")
  await d.getByRole("button",{name:es.scanner_find,exact:true}).click()
  await expect(d.getByRole("heading",{name:label,exact:true})).toBeVisible()
  await d.getByLabel(es.scanner_quantity,{exact:true}).fill("2")
  await d.getByRole("button",{name:es.scanner_finish,exact:true}).click()
  await d.getByRole("button",{name:es.scanner_confirm,exact:true}).click()
  await expect(d).toHaveCount(0)
  const row=review.locator("[data-receipt-review-row]")
  await expect(row).toHaveCount(1)
  await expect(row.locator('input[id^="rec-q-"]')).toHaveValue("1000")
  await expect(row.locator('input[id^="rec-price-"]')).toHaveValue("")
  expect(await stock()).toBe(500);expect(await receipts()).toHaveLength(0)
  await review.locator("#receipt-review-reference").fill("QA-UNKNOWN-PRICE")
  await review.getByTestId("receipt-ocr-confirm").click()
  await expect(review.getByRole("alert")).toContainText(RECEIPT_REVIEW_COPY.es.reviewMissing)
  expect(await stock()).toBe(500);expect(await receipts()).toHaveLength(0)
  await review.getByLabel(RECEIPT_REVIEW_COPY.es.review,{exact:true}).check()
  await review.getByTestId("receipt-ocr-confirm").click()
  await expect(review).toHaveCount(0,{timeout:20000})
  await expect.poll(stock).toBe(1500)
  const saved=await receipts();expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({reference:"QA-UNKNOWN-PRICE",stock_applied:true,lines:[{ingredientId:ingredient,quantity:1000,unit:"mililitros",unitCost:null,presentationId:pack.id,packageContent:500,packageQuantity:2}]})
  const after=await db.from("ingredients").select("data").eq("id",ingredient).single();must(after);expect(after.data?.data.pricing).toEqual(pricing)
  await page.reload({waitUntil:"networkidle"})
  const history=page.getByTestId("standalone-receipts-history")
  await history.getByRole("button",{name:es.receipt_history_title}).click()
  const details=history.locator("details",{hasText:"QA-UNKNOWN-PRICE"})
  await details.locator("summary").click()
  await details.getByRole("button",{name:es.return_confirm,exact:true}).click()
  const draft=history.getByTestId("standalone-return-draft")
  await expect(draft).toBeVisible()
  await draft.locator("#receipt-return-0").fill("250")
  await draft.locator("#receipt-return-note").fill("QA devolución parcial")
  await draft.getByRole("button",{name:es.return_confirm,exact:true}).click()
  await expect(draft).toHaveCount(0,{timeout:20000})
  await expect.poll(stock).toBe(1250)
  const ret=await returns();expect(ret).toHaveLength(1)
  expect(ret[0]).toMatchObject({receipt_id:saved[0].id,stock_applied:true,lines:[{lineIndex:0,quantity:250,unitCost:null}]})
  expect(await receipts()).toEqual(saved)
  await page.reload({waitUntil:"networkidle"})
  expect(await stock()).toBe(1250);expect(await returns()).toEqual(ret)
  expect(errors).toEqual([])
 }finally{
  for(const name of ["purchase_receipt_returns","purchase_receipt_operations","barcode_aliases","barcode_presentations","inventory_items","ingredients"])await db.from(name).delete().eq("business_id",business)
  await db.from("businesses").delete().eq("id",business)
 }
})

test("manual-sale scan stages twice, edits and saves exactly one synthetic sale",async({page,errors})=>{
 test.skip(!isLocal(),"Disposable local Supabase only")
 const env=localEnv(),db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
 const business="qa-scanned-sale-"+randomUUID(),product=business+"-product",owner=env.E2E_OWNER_ID,label="Servicio QA venta por código",now=new Date().toISOString()
 const must=(r:{error:unknown})=>{if(r.error)throw r.error}
 const sales=async()=>{const r=await db.from("sales_imports").select("id,data").eq("business_id",business);must(r);return r.data??[]}
 try{
  must(await db.from("businesses").insert({id:business,owner_id:owner,name:"Venta QA",data:{}}))
  must(await db.from("products").insert({id:product,owner_id:owner,business_id:business,name:label,data:{kind:"service",price:7,createdAt:now,updatedAt:now}}))
  const r=await page.request.post("/api/barcode/catalog",{data:{op:"ensureInternal",context:"ingredients",businessId:business,productId:product}})
  expect(r.status()).toBe(200);const code=(await r.json()).canonical as string;expect(code).toMatch(/^GM-P-/)
  await page.setViewportSize({width:1280,height:900})
  await page.goto("/ventas?business="+business+"&tab=registrar",{waitUntil:"networkidle"})
  await page.locator('[data-tour="ventas-register-button"]').click()
  const sale=page.getByRole("dialog",{name:es.manual_sales_dialog_title,exact:true})
  for(const qty of ["2","1"]){
   await sale.getByTestId("scanner-open-sale").click()
   const d=page.getByTestId("scanner-dialog")
   await d.getByLabel(es.scanner_manual,{exact:true}).fill(code)
   await d.getByRole("button",{name:es.scanner_find,exact:true}).click()
   await expect(d.getByRole("heading",{name:label,exact:true})).toBeVisible()
   await d.getByLabel(es.scanner_quantity,{exact:true}).fill(qty)
   await d.getByRole("button",{name:es.scanner_finish,exact:true}).click()
   await d.getByRole("button",{name:es.scanner_confirm,exact:true}).click()
   await expect(d).toHaveCount(0)
   expect(await sales()).toHaveLength(0)
  }
  const quantity=sale.getByLabel(es.manual_sales_quantity_label,{exact:true})
  await expect(quantity).toHaveValue("3")
  await quantity.fill("4");await expect(quantity).toHaveValue("4")
  await quantity.fill("3");await expect(quantity).toHaveValue("3")
  await sale.getByRole("button",{name:es.manual_sales_save_button,exact:true}).click()
  await expect(sale).toHaveCount(0,{timeout:20000})
  await expect.poll(async()=> (await sales()).length).toBe(1)
  const saved=await sales();expect(saved[0].data.lines).toHaveLength(1)
  expect(saved[0].data.lines[0]).toMatchObject({quantity:3,unitPrice:7,recipeId:productRef(product),rawDishName:label})
  await page.reload({waitUntil:"networkidle"});expect(await sales()).toEqual(saved)
  expect(errors).toEqual([])
 }finally{
  await db.from("sales_imports").delete().eq("business_id",business)
  await db.from("barcode_aliases").delete().eq("business_id",business)
  await db.from("products").delete().eq("business_id",business)
  await db.from("businesses").delete().eq("id",business)
 }
})
