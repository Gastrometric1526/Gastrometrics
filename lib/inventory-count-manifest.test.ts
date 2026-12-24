import {describe,it,expect} from "vitest"
import {createCountManifestRows,manifestCountProposals,countSheetId,validateManifestRows} from "./inventory-count-manifest"
import type {Ingredient} from "@/types/ingredient"
const item=(id:string)=>({id,name:"Bottle",unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:400,purchasePrice:99}} as Ingredient)
describe("persisted count manifest",()=>{
 it("stable row codes and explicit physical factor convert 2 bottles to 1000 ml, zero remains zero, blank stays blank",()=>{
  const list=[item("first"),item("second"),item("third")]
  const rows=createCountManifestRows(list,"pack")
  expect(JSON.stringify(rows)).not.toContain("purchasePrice")
  expect(validateManifestRows(rows)).toEqual(rows)
  expect(manifestCountProposals("R00001 | 2\nR00002 | 0\nR00003 | ",rows,list).matched.map(m=>[m.ingredientId,m.quantity])).toEqual([["first",1000],["second",0]])
  expect(countSheetId("GMCOUNT:12345678-1234-1234-1234-123456789abc")).toBe("12345678-1234-1234-1234-123456789abc")
 })
 it("never guesses printed content, duplicate codes, changed container or unavailable row",()=>{
  const list=[item("first"),item("second")]
  const rows=createCountManifestRows(list,"pack")
  expect(manifestCountProposals("R00001 Bottle (500ml) 2\nR00001 | 2\nR00001 | 3\nR00002 | 1",rows,[{...list[0],originalNetContent:500},{...list[1],originalNetContent:250}]).matched).toEqual([])
  expect(()=>validateManifestRows([...rows,rows[0]])).toThrow()
 })
})
