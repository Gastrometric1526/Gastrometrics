import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv } from "./fixtures"

// The actual Planning route, dialogs and DB round-trip, only in disposable CI.
test("presupuesto real: carga, cancela borrador, guarda y vuelve a abrir", async ({ page, errors }) => {
  test.skip(!isLocal(), "Solo Supabase sintético")
  const env = localEnv()
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const id = `test-budget-${randomUUID()}`, owner = env.E2E_OWNER_ID
  const budget = { sales: 12000, foodCostPercent: 28, labor: 1000, otherExpenses: 2000 }
  const must=(r:{error:unknown})=>{if(r.error) throw r.error}
  try {
    must(await db.from("businesses").insert({id,name:"Presupuesto sintético",owner_id:owner,data:{budget}}))
    must(await db.from("ingredients").insert({id:id+"-ingredient",name:"Harina sintética",category:"OTROS",business_id:id,owner_id:owner,data:{unit:"gramos",presentation:"Bolsa",pricing:{netContent:1000,purchasePrice:50,pricePerUnit:.05}}}))
    await page.setViewportSize({width:360,height:780})
    await page.goto(`/estadisticas?business=${id}&tab=planear`)
    const edit = page.getByTestId("budget-edit")
    await expect(edit).toHaveText("Cambiar presupuesto")
    await edit.click()
    const dialog = page.getByRole("dialog", {name:"Presupuesto del mes"})
    const input=dialog.getByLabel("Cuánto quieres vender en el mes")
    await expect(input).toHaveValue("12000")
    await expect(dialog.getByLabel("Costo de comida y bebida objetivo (%)")).toHaveValue("28")
    await input.fill("7000")
    await dialog.getByRole("button",{name:"Cancelar",exact:true}).click()
    await expect(dialog).toBeHidden()
    await edit.click()
    await expect(input).toHaveValue("12000")
    await input.fill("15000")
    await dialog.getByRole("button",{name:"Guardar presupuesto",exact:true}).click()
    await expect(dialog).toBeHidden()
    const result = await db.from("businesses").select("data").eq("id",id).single()
    must(result)
    expect(result.data?.data.budget).toEqual({...budget,sales:15000})
    await page.reload()
    await edit.click()
    await expect(input).toHaveValue("15000")
    await expect(dialog.getByLabel("Personal del mes")).toHaveValue("1000")
    await dialog.getByRole("button",{name:"Cancelar",exact:true}).click()
    expect(errors).toEqual([])
  } finally { await db.from("businesses").delete().eq("id",id) }
})
