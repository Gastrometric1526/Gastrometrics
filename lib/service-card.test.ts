import { describe, expect, it } from "vitest"
import type { Menu } from "@/lib/types/menus"
import { createServiceCardDraft, moveServiceCardRow, updateServiceCardRow, validateServiceCard, withServiceCardPax } from "./service-card"

const menu: Menu = {
  id:"test", businessId:"main", name:"Tasting", menuType:"Degustación", plannedServings:12, serviceDate:"2026-12-24",
  createdAt:"", updatedAt:"",
  steps:[{id:"b",name:"Dessert",order:2,choice:"one"},{id:"a",name:"Starter",order:1}],
  items:[
    {id:"x", recipeId:"r1", stepId:"a", section:"entrada", enabled:true, plannedQuantity:5},
    {id:"y", recipeId:"r2", stepId:"b", section:"postre", enabled:true},
    {id:"z", recipeId:"r3", stepId:"b", section:"postre", enabled:true},
    {id:"disabled",recipeId:"r4", stepId:"a", section:"entrada", enabled:false},
  ]
}
const recipes = [{id:"r1",name:"Soup"},{id:"r2",name:"Cake"},{id:"r3",name:"Fruit"},{id:"r4",name:"Disabled"}]
describe("service card editable working copy", () => {
  it("uses enabled items in step order, one grouped choice with total PAX, and explicit quantities",()=>{
    const draft=createServiceCardDraft(menu,recipes,"en")
    expect(draft.rows.map(r=>r.quantity)).toEqual(["5","12"])
    expect(draft.rows[0].label).toContain("Soup")
    expect(draft.rows[1]).toMatchObject({choice:true, quantityFromPax:true})
    expect(draft.rows[1].label).toContain("Cake / Fruit")
    expect(validateServiceCard(draft)).toBeNull()
  })
  it("keeps manual quantity after PAX changes and row edits and reorder cannot alter originals",()=>{
    const before=JSON.stringify(menu)
    const draft=createServiceCardDraft(menu,recipes,"en")
    const updated=withServiceCardPax(draft,"16")
    expect(updated.rows.map(r=>r.quantity)).toEqual(["5","16"])
    const edited=updateServiceCardRow(updated,updated.rows[1].id,{quantity:"8",label:"Actual fruit",sent:true,dispatchTime:"20:35"})
    const moved=moveServiceCardRow(withServiceCardPax(edited,"20"),1,-1)
    expect(moved.rows[0]).toMatchObject({label:"Actual fruit",quantity:"8",sent:true,dispatchTime:"20:35"})
    expect(draft.rows[1].quantity).toBe("12")
    expect(JSON.stringify(menu)).toBe(before)
  })
  it("validates dates, times and quantities; supports a blank card",()=>{
    const blank=createServiceCardDraft(null,[],"en","2026-12-24")
    expect(blank.rows).toHaveLength(3)
    expect(validateServiceCard(blank)).toBeNull()
    expect(validateServiceCard({...blank,date:"2026-02-31"})).toBe("fields")
    expect(validateServiceCard({...blank,arrival:"25:01"})).toBe("fields")
    expect(validateServiceCard(updateServiceCardRow(blank,blank.rows[0].id,{quantity:"-1"}))).toBe("rows")
  })
})
