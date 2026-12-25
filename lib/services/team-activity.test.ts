import { describe, it, expect } from "vitest"
import { reduceTeamActivity, type ActivitySource } from "./team-activity"
const base: ActivitySource = { id: 1, business_id: "own", user_id: "employee", user_name: "Employee", module: "pdf", action: "exported", entity_label: "invoice", created_at: "2026-12-24T11:00:00Z" }
const businesses = [{ id: "own", name: "Kitchen" }]
const roster = [{ invited_user_id: "employee", name: "Chef Maria" }]
describe("team activity safe projection", () => {
  it("keeps recorded business actor/operation/timestamp, not document details", () => {
    const event = reduceTeamActivity([{ ...base, metadata: { name: "PRIVATE_CUSTOMER", invoice: "SECRET" } } as ActivitySource], businesses, roster, "owner")[0]
    expect(event).toEqual({ id: 1, actor: "Chef Maria", business: businesses[0], module: "pdf", action: "exported", pdfKind: "invoice", createdAt: base.created_at })
    expect(JSON.stringify(event)).not.toMatch(/PRIVATE_CUSTOMER|SECRET|metadata|user_id/)
  })
  it("excludes account/global, non-owned, owner, analytics, opens and unverified sends", () => {
    const rows = [ { ...base, business_id: null }, { ...base, business_id: "elsewhere" }, { ...base, user_id: "owner" }, { ...base, module: "encuesta", action:"created" }, { ...base, module: "inventario", action: "entered" }, { ...base, action: "sent" }, { ...base, module: "__proto__" } ]
    expect(reduceTeamActivity(rows, businesses, roster, "owner")).toEqual([])
  })
  it("keeps historical recorded names without exposing fallback emails; unknown PDFs stay generic", () => {
    const events = reduceTeamActivity([{ ...base, user_id:"former", user_name:"chef@example.org", entity_label:"CUSTOMER" }, { ...base, user_id:"former", user_name:"Former Chef", module:"ingredientes", action:"updated", entity_label:"private ingredient" }], businesses, roster, "owner")
    expect(events[0].actor).toBeNull()
    expect(events[0].pdfKind).toBeUndefined()
    expect(events[1].actor).toBe("Former Chef")
    expect(JSON.stringify(events)).not.toMatch(/example.org|CUSTOMER|private ingredient/)
  })
})

it("projects only bounded receipt audit counts and never raw IDs/prices/metadata",()=>{
  const base={id:1,business_id:"b",user_id:"team",user_name:"Chef",module:"ordenes_compra",action:"received",entity_label:null,created_at:"2026-12-24T10:00:00Z"}
  const rows=[
    {...base,receipt_line_count:4,receipt_unknown_prices:1,receipt_stock_applied:true,metadata:{receiptId:"private",price:99}},
    {...base,id:2,receipt_line_count:4,receipt_unknown_prices:5,receipt_stock_applied:true},
    {...base,id:3,module:"ingredientes",action:"updated",receipt_line_count:4,receipt_unknown_prices:1,receipt_stock_applied:true},
  ]
  const events=reduceTeamActivity(rows,[{id:"b",name:"Kitchen"}],[],"owner")
  expect(events[0].receipt).toEqual({lines:4,unknownPrices:1,stockApplied:true})
  expect(events[1].receipt).toBeUndefined()
  expect(events[2].receipt).toBeUndefined()
  expect(JSON.stringify(events)).not.toContain("private")
})
