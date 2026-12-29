import {afterEach,describe,expect,it,vi} from "vitest"
import {barcodeCatalog} from "./barcode-catalog"
import type {BarcodeCatalogRequest} from "@/lib/barcode-catalog-contract"

const request:BarcodeCatalogRequest={op:"list",context:"ingredients",businessId:"business",expectedUserId:"user",providersOnly:true}
afterEach(()=>vi.unstubAllGlobals())
describe("barcode catalog transport",()=>{
 it("forwards a read-only abort signal without changing the scoped request",async()=>{
  const controller=new AbortController(),fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({providers:[],businessId:"business"})))
  vi.stubGlobal("fetch",fetcher)
  await expect(barcodeCatalog(request,controller.signal)).resolves.toMatchObject({providers:[],businessId:"business"})
  expect(fetcher).toHaveBeenCalledWith("/api/barcode/catalog",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(request),cache:"no-store",signal:controller.signal})
 })
 it("retains existing unabortable mutation calls and response errors",async()=>{
  const mutation:BarcodeCatalogRequest={op:"createProvider",context:"ingredients",businessId:"business",expectedUserId:"user",name:"Supplier",operationId:"operation"}
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({error:"barcode_forbidden"}),{status:403}))
  vi.stubGlobal("fetch",fetcher)
  await expect(barcodeCatalog(mutation)).rejects.toThrow("barcode_forbidden")
  expect(fetcher).toHaveBeenCalledWith("/api/barcode/catalog",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(mutation),cache:"no-store",signal:undefined})
 })
})
