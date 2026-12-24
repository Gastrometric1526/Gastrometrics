import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv } from "./fixtures"
import { expectNoHorizontalOverflow } from "../helpers"

/** Actual Salón route and Supabase RPCs; this test only uses the disposable local DB. */
test("service: 12 covers, explicit menu alternatives, timed service, station/pass and public display without POS sales",async ({page,errors})=>{
  test.skip(!isLocal(),"Synthetic local backend only")
  const env=localEnv(),db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const owner=env.E2E_OWNER_ID, prefix="e2e-live-service", orderId=prefix+"-order", menuId=prefix+"-menu"
  const must=(r:{error:unknown})=>{if(r.error)throw r.error}
  const date=new Date().toISOString(),label="Servicio doce cubiertos E2E"
  const dishRows=[{id:prefix+"-starter",name:"Entrada de prueba"},{id:prefix+"-main-a",name:"Principal A de prueba"},{id:prefix+"-main-b",name:"Principal B de prueba"}]
  const order={tableId:null,tableLabel:label,areaName:null,channel:"takeaway",guests:12,waiter:null,openedAt:date,status:"open",items:[],updatedAt:date,rev:1}
  try {
    must(await db.from("live_service_cards").delete().eq("owner_id",owner).eq("order_id",orderId))
    must(await db.from("recipes").upsert(dishRows.map(r=>({...r,business_id:null,owner_id:owner,classification:"Línea caliente",is_sub_recipe:false,data:{yieldAmount:1,yieldUnit:"porciones",totalCost:5,costPerServing:5,unitPrice:15,ingredients:[],procedure:["Preparar"]}}))))
    must(await db.from("menus").upsert({id:menuId,business_id:null,owner_id:owner,name:"Menú degustación prueba",data:{name:"Menú degustación prueba",steps:[{id:"starter",name:"Entrada",order:1},{id:"main",name:"Fuerte",order:2,choice:"one"}],items:[{id:"item-s",recipeId:dishRows[0].id,stepId:"starter",section:"entrada",enabled:true},{id:"item-a",recipeId:dishRows[1].id,stepId:"main",section:"fuerte",enabled:true},{id:"item-b",recipeId:dishRows[2].id,stepId:"main",section:"fuerte",enabled:true}],createdAt:date,updatedAt:date}}))
    must(await db.from("pos_data").upsert({id:orderId,business_id:null,owner_id:owner,kind:"order",data:order}))
    const before=(await db.from("sales_imports").select("id,data").eq("owner_id",owner).is("business_id",null).order("id")).data
    await page.setViewportSize({width:360,height:780})
    await page.goto("/salon?business=main",{waitUntil:"networkidle"})
    const serviceTab=page.getByRole("tab",{name:"Servicio en vivo",exact:true})
    await expect(serviceTab).toHaveAttribute("id","salon-tab-servicio")
    await serviceTab.click()
    await expect(serviceTab).toHaveAttribute("aria-selected","true")
    const panel=page.getByTestId("live-service-panel"), editor=page.getByTestId("live-service-editor")
    await panel.getByRole("button",{name:"Nueva ficha",exact:true}).click()
    await editor.getByRole("combobox",{name:"Vincular pedido existente (opcional)",exact:true}).selectOption(orderId)
    await expect(editor.getByLabel("Mesa o evento")).toHaveValue(label)
    await expect(editor.getByLabel("Comensales",{exact:true})).toHaveValue("12")
    const menuSelect=editor.getByRole("combobox",{name:"Menú",exact:true})
    await expect(menuSelect.getByRole("option",{name:"Menú degustación prueba",exact:true})).toHaveCount(1)
    await menuSelect.selectOption(menuId)
    await expect(menuSelect).toHaveValue(menuId)
    await expect(editor.getByRole("button",{name:"Agregar tiempos"})).toBeEnabled()
    await editor.getByRole("button",{name:"Agregar tiempos"}).click()
    await expect(editor.getByRole("alert")).toBeVisible() // choice required, no auto estimate
    const mainChoice=editor.getByRole("combobox",{name:"Fuerte",exact:true})
    await expect(mainChoice.getByRole("option",{name:dishRows[2].name,exact:true})).toHaveCount(1)
    await mainChoice.selectOption("item-b")
    await expect(mainChoice).toHaveValue("item-b")
    await editor.getByRole("button",{name:"Agregar tiempos"}).click()
    await expect(editor.getByText("Tiempos en espera · 24",{exact:true})).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await editor.getByRole("button",{name:"Guardar ficha"}).click()
    const card=page.getByTestId("live-service-card")
    await expect(card).toBeVisible({timeout:20000}); await expect(card.getByTestId("live-service-ticket")).toHaveCount(24)
    await expectNoHorizontalOverflow(page)
    await card.getByTestId("live-service-time-arrivedAt").getByRole("button",{name:"Marcar"}).click()
    await card.getByTestId("live-service-time-seatedAt").getByRole("button",{name:"Marcar"}).click()
    await card.getByRole("button",{name:"Llamado · 24",exact:true}).click()
    await panel.getByRole("button",{name:"Partidas",exact:true}).click()
    await expect(panel.getByTestId("live-service-ticket")).toHaveCount(24)
    await expectNoHorizontalOverflow(page)
    await panel.getByRole("button",{name:"Fichas",exact:true}).click()
    await card.getByRole("button",{name:"En marcha · 24",exact:true}).click()
    await card.getByRole("button",{name:"Listo · 24",exact:true}).click()
    await panel.getByRole("button",{name:"Pase",exact:true}).click();await expect(panel.getByTestId("live-service-ticket")).toHaveCount(24)
    await panel.getByRole("button",{name:"Fichas",exact:true}).click();await card.getByRole("button",{name:"Enviado · 24",exact:true}).click()
    await card.getByRole("button",{name:"Entregado · 24",exact:true}).click()
    await expect(card.getByRole("button",{name:"Entregado · 24",exact:true})).toHaveCount(0)
    const publicPagePromise=page.context().waitForEvent("page")
    await card.getByRole("button",{name:"Pantalla cliente",exact:true}).click()
    const publicPage=await publicPagePromise;await expect(publicPage.locator("#count")).toHaveText("100%",{timeout:10000});await expect(publicPage.locator("body")).not.toContainText(label);await expect(publicPage.locator("body")).not.toContainText(dishRows[2].name);await publicPage.close()
    const departure=card.getByTestId("live-service-time-departedAt")
    await departure.getByRole("button",{name:"Marcar"}).click()
    await expect(departure.getByRole("button",{name:"Marcar"})).toHaveCount(0)
    const {data:stored,error}=await db.from("live_service_cards").select("data,revision").eq("order_id",orderId).single();expect(error).toBeNull()
    expect(stored?.data.tickets).toHaveLength(24);expect(stored?.data.tickets.filter((t:{state:string})=>t.state==="delivered")).toHaveLength(24);expect(stored?.data.tickets.filter((t:{dish:string})=>t.dish===dishRows[2].name)).toHaveLength(12)
    expect(stored?.data.arrivedAt).toBeTruthy();expect(stored?.data.seatedAt).toBeTruthy();expect(stored?.data.departedAt).toBeTruthy();expect(String(stored?.data.arrivedAt)<=String(stored?.data.seatedAt)).toBe(true);expect(String(stored?.data.seatedAt)<=String(stored?.data.departedAt)).toBe(true)
    expect((await db.from("pos_data").select("data").eq("id",orderId).single()).data?.data).toEqual(order)
    expect((await db.from("sales_imports").select("id,data").eq("owner_id",owner).is("business_id",null).order("id")).data).toEqual(before)
    await card.getByRole("button",{name:"Archivar servicio",exact:true}).click();await expect(card).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await db.from("live_service_cards").delete().eq("owner_id",owner).eq("order_id",orderId)
    await db.from("pos_data").delete().eq("id",orderId).eq("owner_id",owner)
    await db.from("menus").delete().eq("id",menuId).eq("owner_id",owner)
    await db.from("recipes").delete().in("id",dishRows.map(r=>r.id)).eq("owner_id",owner)
  }
})
