import {describe,expect,it} from "vitest"
import {ingredientProviderOperationId,ingredientProviderOptions,supplierIdentityKey} from "./provider-options"
import {DEFAULT_SUPPLIER_NAMES} from "@/lib/i18n/default-supplier"
import type {BarcodeProviderRow} from "@/lib/barcode-catalog-contract"

const row=(id:string,name:string,archived_at:string|null=null):BarcodeProviderRow=>({id,name,created_at:"2026-12-27T00:00:00Z",archived_at})
describe("scoped ingredient supplier options",()=>{
 it("uses supplier names from passed ingredients, deduplicates conservative names and excludes placeholders in all languages",()=>{
  const ingredients=[" Metro ","metro","METRO","Métrô","ACME  Co","ACME Co","ACME-Co","",...Object.values(DEFAULT_SUPPLIER_NAMES)].map(supplier=>({supplier}))
  const options=ingredientProviderOptions(ingredients,[])
  expect(options.map(o=>o.value).sort()).toEqual(["name:acme co","name:acme-co","name:metro","name:métrô"].sort())
  expect(options.every(o=>o.source==="ingredients"&&!o.providerId)).toBe(true)
  expect(ingredientProviderOptions([...ingredients].reverse(),[])).toEqual(options)
  expect(supplierIdentityKey("ACME-Co")).not.toBe(supplierIdentityKey("ACME Co"))
 })
 it("reuses existing canonical IDs and retains scoped historical providers without silently merging aliases",()=>{
  const options=ingredientProviderOptions([{supplier:"metro"},{supplier:"Local"},{supplier:"Archived"}],[row("first","Metro"),row("first","Metro"),row("second","LOCAL"),row("third","Local"),row("fourth","Legacy"),row("archived","Archived","2026-12-24")])
  expect(options.find(o=>o.value==="id:first")).toMatchObject({name:"Metro",source:"ingredients",providerId:"first"})
  expect(options).not.toContainEqual(expect.objectContaining({value:"name:metro"}))
  expect(options.filter(o=>o.providerId==="second"||o.providerId==="third").map(o=>o.value).sort()).toEqual(["id:second","id:third"])
  expect(options.filter(o=>o.value==="name:local")).toHaveLength(0)
  expect(new Set(options.filter(o=>o.providerId==="second"||o.providerId==="third").map(o=>o.label)).size).toBe(2)
  expect(options.find(o=>o.value==="id:fourth")).toMatchObject({source:"catalog"})
  expect(options.some(o=>o.value==="id:archived")).toBe(false)
 })
 it("has a stable operation ID for repeated names and business team users; personal and business scopes differ",async()=>{
  const one=await ingredientProviderOperationId("user-a","business-a"," Metro ")
  expect(one).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  expect(await ingredientProviderOperationId("user-b","business-a","metro")).toBe(one)
  expect(await ingredientProviderOperationId("user-a","business-b","Metro")).not.toBe(one)
  expect(await ingredientProviderOperationId("user-a",null,"Metro")).not.toBe(await ingredientProviderOperationId("user-b",null,"Metro"))
  expect(await ingredientProviderOperationId("user-a","main","Metro")).toBe(await ingredientProviderOperationId("user-a",null,"Metro"))
 })
})
