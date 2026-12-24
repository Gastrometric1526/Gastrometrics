import { describe, expect, it } from "vitest"
import { countPage, editedLegacyEntries, inventoryDraftScope, sparseCountEntries, type InventoryDraftEntry } from "./inventory-count-view"

const fixture = (n: number) => Array.from({length:n}, (_,i) => ({
  id: `product-${i}`, quantity: i, counted: false, countTouched: false, calculatedQuantity: i, price: 4.5, presentation: "Botella",
}))
describe("count paging and sparse drafts", () => {
  for (const size of [1634,10000]) {
    it(`paginates all ${size} products and persists only changed rows, including zero and cleared values`, () => {
      const rows = fixture(size)
      rows[0] = {...rows[0],counted:true,countTouched:true,quantity:0,calculatedQuantity:0}
      rows[size-1] = {...rows[size-1],counted:false,countTouched:true}
      const edited = new Set([rows[0].id,rows[size-1].id])
      const pages = countPage(rows,0,40).pages
      const all = Array.from({length:pages},(_,i)=>countPage(rows,i,40).items).flat()
      expect(all.map(r=>r.id)).toEqual(rows.map(r=>r.id))
      const persisted=sparseCountEntries(rows,edited)
      expect(Object.keys(persisted)).toEqual([...edited])
      expect(persisted[rows[0].id]).toMatchObject({quantity:0,counted:true})
      expect(persisted[rows[size-1].id]).toMatchObject({counted:false,countTouched:true})
      expect(countPage(rows,99999,40).end).toBe(size)
    })
  }
  it("legacy draft restores touched zero and purchase price edits but not untouched stock",()=>{
    const rows=fixture(4)
    const entries = Object.fromEntries(rows.map(row=>[row.id,{...row}])) as Record<string,InventoryDraftEntry>
    entries[rows[0].id].countTouched=true
    entries[rows[0].id].counted=true
    entries[rows[0].id].quantity=0
    entries[rows[1].id].price=7
    expect(Object.keys(editedLegacyEntries(entries,rows,{},true))).toEqual([rows[0].id,rows[1].id])
    expect(Object.keys(editedLegacyEntries(entries,rows,{},false))).toEqual([rows[0].id])
  })
  it("keeps global legacy key and creates independent station keys",()=>{
    expect(inventoryDraftScope(null)).toBe("main")
    expect(inventoryDraftScope("b1","bar")).not.toBe(inventoryDraftScope("b1","kitchen"))
    expect(inventoryDraftScope("b1","bar")).not.toBe(inventoryDraftScope("b2","bar"))
  })
})
