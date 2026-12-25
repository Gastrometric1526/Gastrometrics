/** Real screenshots solely from the disposable integrated app. No production login,
 * mocked decoder, API route interception, or screenshot alteration. */
import fs from "node:fs"
import path from "node:path"
import { createHash, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { jsPDF } from "jspdf"
import type { Locator, Page, TestInfo } from "@playwright/test"
import { test, expect, isLocal, localEnv, restrictCaptureNetwork } from "./fixtures"
import es from "../../lib/i18n/locales/es"
import en from "../../lib/i18n/locales/en"
import da from "../../lib/i18n/locales/da"
import fr from "../../lib/i18n/locales/fr"
import pt from "../../lib/i18n/locales/pt"
import zh from "../../lib/i18n/locales/zh"
import {getUnitLabel} from "../../lib/ingredient-labels"

const dictionaries={es,en,da,fr,pt,zh}
type Locale=keyof typeof dictionaries
const names:Record<Locale,{business:string;ingredient:string;salt:string;product:string;order:string;supplier:string}>={
  es:{business:"Cocina de demostración",ingredient:"Aceite de oliva",salt:"Sal marina",product:"Jugo de naranja",order:"Pedido de prueba",supplier:"Proveedor de prueba"},
  en:{business:"Demonstration kitchen",ingredient:"Olive oil",salt:"Sea salt",product:"Orange juice",order:"Demo order",supplier:"Demonstration supplier"},
  da:{business:"Demonstrationskøkken",ingredient:"Olivenolie",salt:"Havsalt",product:"Appelsinjuice",order:"Prøvebestilling",supplier:"Demonstrationsleverandør"},
  fr:{business:"Cuisine de démonstration",ingredient:"Huile d’olive",salt:"Sel marin",product:"Jus d’orange",order:"Commande de démonstration",supplier:"Fournisseur de démonstration"},
  pt:{business:"Cozinha de demonstração",ingredient:"Azeite de oliva",salt:"Sal marinho",product:"Suco de laranja",order:"Pedido de demonstração",supplier:"Fornecedor de demonstração"},
  zh:{business:"演示厨房",ingredient:"橄榄油",salt:"海盐",product:"橙汁",order:"演示订单",supplier:"演示供应商"},
}
const captureRoot=path.resolve("test-results/manual-scanner-captures")
const code="4006381333931",identity={kind:"gtin",canonical:"04006381333931"}
const files=["scanner-catalog","scanner-inventory","scanner-receiving","scanner-receipt-review","scanner-sales","scanner-pos"] as const
type Capture=typeof files[number]
type Entry={file:string;sourceSha:string;fixtureId:string;locale:Locale;page:string;viewport:{width:number;height:number};smokeWidths:number[];sha256:string;result:"verified-before-commit"}
const local=(raw:string|undefined)=>{try {const u=new URL(raw||"");return u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash&&(u.pathname==="/"||u.pathname==="")}catch{return false}}
function guard(info:TestInfo){
  const env=localEnv()
  if(process.env.GM_CAPTURE_SCANNER_MANUALS!=="1"||!isLocal()||!local(env.NEXT_PUBLIC_SUPABASE_URL)||
    !local(typeof info.project.use.baseURL==="string"?info.project.use.baseURL:undefined)||env.E2E_EMAIL!=="e2e@gastrometrics.test"||
    !env.E2E_OWNER_ID||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error("Manual captures require the disposable local synthetic account and application")
  if(process.env.NEXT_PUBLIC_SUPABASE_URL!==env.NEXT_PUBLIC_SUPABASE_URL)throw Error("Capture runtime backend differs from the disposable fixture backend")
  return env
}
function demoReceiptPdf():Buffer{
  // A deliberately discrepant two-page digital invoice. Extract actual text
  // through the integrated PDF parser; never represent it as handwriting OCR.
  const doc=new jsPDF()
  doc.setFontSize(12)
  doc.text(["DEMO KITCHEN SUPPLY","Invoice No: DEMO-2026-001","Date: 2026-12-24","USD","OLIVE OIL 2 x 5.00 10.00"],18,20)
  doc.addPage()
  doc.text(["SEA SALT 1 x 3.00 3.00","SUBTOTAL 13.00","TOTAL 14.00"],18,20)
  return Buffer.from(doc.output("arraybuffer"))
}
async function assertViewport(page:Page,dialog:Locator,width:number,height:number){
  await page.setViewportSize({width,height})
  await expect(dialog).toBeVisible()
  await expect.poll(async()=>dialog.evaluate(e=>{const r=e.getBoundingClientRect();return e.scrollWidth<=e.clientWidth+2&&r.left>=-1&&r.right<=window.innerWidth+1&&document.documentElement.scrollWidth<=window.innerWidth+2}),{message:`Dialog must fit horizontally at ${width}px`}).toBe(true)
}
async function capture(page:Page,dialog:Locator,name:Capture,locale:Locale,fixtureId:string,sourceSha:string):Promise<Entry>{
  await assertViewport(page,dialog,360,780)
  await assertViewport(page,dialog,390,844)
  await assertViewport(page,dialog,1280,900)
  // Digital-receipt review is naturally taller; use a genuine larger viewport,
  // not a stitched or edited image. Ensure its confirmation controls are visible.
  if(name==="scanner-receipt-review"){
    const height=await dialog.evaluate(e=>Math.max(1100,Math.min(1600,e.scrollHeight+160)))
    await assertViewport(page,dialog,1280,height)
  }
  await dialog.evaluate(e=>{e.scrollTop=0})
  // Entire reviewed state must be visible in the selected genuine viewport.
  // Never crop/stretch screenshots to conceal a clipped control.
  await expect.poll(async()=>dialog.evaluate(e=>e.scrollHeight<=e.clientHeight+2),{message:`Complete ${name} review must fit the capture viewport`}).toBe(true)
  if(name==="scanner-receipt-review")await expect(dialog.getByTestId("receipt-ocr-confirm")).toBeInViewport()
  const destination=path.join(captureRoot,"manual","shots",locale,name+".jpg")
  fs.mkdirSync(path.dirname(destination),{recursive:true})
  const bytes=await page.screenshot({path:destination,type:"jpeg",quality:92,animations:"disabled",caret:"hide"})
  const address=new URL(page.url())
  return {file:path.relative(captureRoot,destination).replace(/\\/g,"/"),sourceSha,fixtureId,locale,page:address.pathname+address.search,viewport:page.viewportSize()!,smokeWidths:[360,390,1280],sha256:createHash("sha256").update(bytes).digest("hex"),result:"verified-before-commit"}
}

for(const locale of Object.keys(dictionaries) as Locale[]){
  test(`scanner manual captures: ${locale} (six real authenticated UI states)`,async({page,context,errors},info)=>{
    test.setTimeout(180_000)
    const env=guard(info),copy=dictionaries[locale],n=names[locale]
    const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
    const owner=env.E2E_OWNER_ID,business="manual-scan-"+locale+"-"+randomUUID(),oil=business+"-oil",salt=business+"-salt",product=business+"-product",orderId=randomUUID(),now=new Date().toISOString()
    const sourceSha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim()
    if(process.env.GITHUB_SHA&&sourceSha!==process.env.GITHUB_SHA)throw Error("Capture checkout differs from CI revision")
    const entries:Entry[]=[]
    const must=(r:{error:unknown})=>{if(r.error)throw r.error}
    const api=async(body:Record<string,unknown>)=>{const response=await page.request.post("/api/barcode/catalog",{maxRedirects:0,data:{context:"ingredients",businessId:business,...body}});expect(response.status()).toBe(200);return response.json()}
    const go=async(route:string)=>{await page.setViewportSize({width:1280,height:900});await page.goto(route,{waitUntil:"networkidle"});await expect(page.locator("html")).toHaveAttribute("lang",locale)}
    const openScanner=async(kind:"catalog"|"inventory"|"receiving"|"sale"|"pos",raw:string,label:string,quantity?:string)=>{
      const button=page.getByTestId("scanner-open-"+kind)
      await expect(button,`Actual implemented scanner entry point (${kind})`).toBeVisible()
      await expect(button).toHaveText(copy.scanner_open)
      await button.click()
      const d=page.getByTestId("scanner-dialog")
      await d.getByLabel(copy.scanner_manual,{exact:true}).fill(raw)
      await d.getByRole("button",{name:copy.scanner_find,exact:true}).click()
      // The exact fixture label proves the real scoped RPC selected the correct
      // item. No fallback to a fabricated review component.
      await expect(d.getByRole("heading",{name:label,exact:true})).toBeVisible({timeout:20_000})
      if(quantity!==undefined){
        await d.getByLabel(copy.scanner_quantity,{exact:true}).fill(quantity)
        const unit=kind==="sale"||kind==="pos"?"unidad":"mililitros"
        await expect(d.locator('#scanner-mode option[value="base"]')).toHaveText(getUnitLabel(unit,locale))
        if(kind==="receiving"||kind==="inventory")await expect(d.locator('#scanner-mode option[value="presentation"]')).toContainText(getUnitLabel("mililitros",locale))
      }
      await expect(d.getByRole("button",{name:copy.scanner_finish,exact:true})).toBeEnabled()
      return d
    }
    await restrictCaptureNetwork(context)
    await context.addInitScript(lang=>localStorage.setItem("app_language",lang),locale)
    try{
      const plan=await db.from("account_plans").select("plan_slug").eq("account_id",owner).single();must(plan);expect(plan.data?.plan_slug).toBe("chef-ejecutivo")
      must(await db.from("businesses").insert({id:business,owner_id:owner,name:n.business,data:{}}))
      must(await db.from("ingredients").insert([
        {id:oil,business_id:business,owner_id:owner,name:n.ingredient,category:"ACEITES",data:{unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:500,purchasePrice:5,pricePerUnit:0.01}}},
        {id:salt,business_id:business,owner_id:owner,name:n.salt,category:"SAL",data:{unit:"gramos",presentation:"Bolsa",pricing:{netContent:100,purchasePrice:3,pricePerUnit:0.03}}},
      ]))
      must(await db.from("inventory_items").insert([{id:oil,business_id:business,owner_id:owner,data:{name:n.ingredient,unit:"mililitros",currentStock:500,minStock:0,price:5}},{id:salt,business_id:business,owner_id:owner,data:{name:n.salt,unit:"gramos",currentStock:100,minStock:0,price:3}}]))
      must(await db.from("products").insert({id:product,business_id:business,owner_id:owner,name:n.product,data:{kind:"service",price:7,createdAt:now,updatedAt:now}}))
      must(await db.from("pos_data").insert({id:orderId,business_id:business,owner_id:owner,kind:"order",data:{tableId:null,tableLabel:n.order,areaName:null,channel:"takeaway",guests:1,waiter:null,openedAt:now,status:"open",items:[],updatedAt:now,rev:1}}))
      const p=await api({op:"createProvider",operationId:randomUUID(),name:n.supplier})
      const pack=await api({op:"createPresentation",operationId:randomUUID(),ingredientId:oil,label:"500 ml",unit:"mililitros",content:500})
      const binding=await api({op:"link",ingredientId:oil,presentationId:pack.id,identity})
      expect(binding.status).toBe("saved")
      expect((await api({op:"associateProvider",ingredientId:oil,providerId:p.id})).status).toBe("saved")
      const productCode=(await api({op:"ensureInternal",productId:product})).canonical as string
      expect(productCode).toMatch(/^GM-P-/)

      await go("/ingredientes?business="+business)
      const catalog=await openScanner("catalog",code,n.ingredient)
      entries.push(await capture(page,catalog,"scanner-catalog",locale,business,sourceSha))

      await go("/inventario?business="+business)
      await page.getByRole("button",{name:copy.inventario_count_button,exact:true}).filter({visible:true}).first().click()
      await page.getByRole("dialog").getByRole("button",{name:copy.tour_next,exact:true}).click()
      const inventory=await openScanner("inventory",code,n.ingredient,"2")
      entries.push(await capture(page,inventory,"scanner-inventory",locale,business,sourceSha))

      await go("/ordenes-compra?business="+business)
      await page.getByTestId("receipt-review-open").click()
      const receiving=await openScanner("receiving",code,n.ingredient,"2")
      entries.push(await capture(page,receiving,"scanner-receiving",locale,business,sourceSha))

      await go("/ordenes-compra?business="+business)
      await page.getByTestId("receipt-review-open").click()
      const review=page.getByTestId("receipt-ocr-review")
      await expect(review).toBeVisible()
      await review.getByTestId("receipt-ocr-file").setInputFiles({name:"demo-invoice.pdf",mimeType:"application/pdf",buffer:demoReceiptPdf()})
      await expect(review.getByTestId("receipt-ocr-pages")).toHaveAttribute("data-page-count","2",{timeout:60_000})
      await expect(review.locator("[data-receipt-review-row]")).toHaveCount(2)
      await expect(review.locator("[data-receipt-review-row]").first()).toContainText(/OLIVE OIL/i)
      await expect(review.locator("[data-receipt-review-row]").last()).toContainText(/SEA SALT/i)
      // Actual discrepancy shown for printed total 14 vs parsed sum 13.
      const discrepancy=review.getByTestId("receipt-ocr-discrepancy")
      await expect(discrepancy).toContainText("1")
      await expect(review.getByTestId("receipt-ocr-confirm")).toBeAttached()
      entries.push(await capture(page,review,"scanner-receipt-review",locale,business,sourceSha))

      await go("/ventas?business="+business+"&tab=registrar")
      await page.locator('[data-tour="ventas-register-button"]').click()
      const sale=await openScanner("sale",productCode,n.product,"2")
      entries.push(await capture(page,sale,"scanner-sales",locale,business,sourceSha))

      await go("/salon?business="+business)
      await page.getByRole("button",{name:new RegExp(n.order)}).click()
      const pos=await openScanner("pos",productCode,n.product,"2")
      entries.push(await capture(page,pos,"scanner-pos",locale,business,sourceSha))

      // All screenshots show pre-confirmation review; business writes never occur.
      const stock=await db.from("inventory_items").select("id,data").eq("business_id",business);must(stock)
      expect(stock.data?.find(i=>i.id===oil)?.data.currentStock).toBe(500)
      expect(stock.data?.find(i=>i.id===salt)?.data.currentStock).toBe(100)
      const purchases=await db.from("purchase_receipt_operations").select("id").eq("business_id",business);must(purchases);expect(purchases.data).toHaveLength(0)
      const sales=await db.from("sales_imports").select("id").eq("business_id",business);must(sales);expect(sales.data).toHaveLength(0)
      const posRow=await db.from("pos_data").select("data").eq("id",orderId).single();must(posRow);expect(posRow.data?.data.items).toHaveLength(0)
      expect(errors).toEqual([])
      expect(entries.map(e=>path.basename(e.file,".jpg"))).toEqual(files)
      fs.mkdirSync(path.join(captureRoot,"metadata"),{recursive:true})
      fs.writeFileSync(path.join(captureRoot,"metadata",locale+".json"),JSON.stringify(entries,null,2))
    }finally{
      await db.from("pos_data").delete().eq("id",orderId)
      await db.from("barcode_aliases").delete().eq("business_id",business)
      await db.from("barcode_ingredient_providers").delete().eq("business_id",business)
      await db.from("barcode_presentations").delete().eq("business_id",business)
      await db.from("barcode_providers").delete().eq("business_id",business)
      await db.from("inventory_items").delete().eq("business_id",business)
      await db.from("products").delete().eq("business_id",business)
      await db.from("ingredients").delete().eq("business_id",business)
      await db.from("businesses").delete().eq("id",business)
    }
  })
}
