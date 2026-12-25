// @vitest-environment node
import {describe,it,expect} from "vitest"
import ExcelJS from "exceljs"
import {buildBarcodeCatalogWorkbook,parseBarcodeCatalogWorkbook} from "./barcode-catalog-transfer"
import type {BarcodeCatalogSnapshot} from "./barcode-catalog-contract"
const at="2026-12-24T18:00:00+00:00"
const snapshot:BarcodeCatalogSnapshot={version:1,businessId:"business-id",providers:[{id:"p",name:"=not a formula",created_at:at,archived_at:null}],presentations:[{id:"pack",ingredient_id:"ingredient",ingredient_key:"ingredient",label:"Botella",unit:"mililitros",content:500,created_at:at,archived_at:null}],aliases:[{id:"alias",entity_type:"ingredient",entity_key:"ingredient",ingredient_id:"ingredient",product_id:null,recipe_id:null,presentation_id:"pack",presentation_key:"pack",kind:"gtin",canonical:"04006381333931",provider_id:null,provider_key:null,market:null,created_at:at,archived_at:null}],associations:[{id:"link",ingredient_id:"ingredient",provider_id:"p",created_at:at}]}
describe("barcode catalog workbook roundtrip",()=>{
 it("preserves exact GTIN leading zero, existing IDs, physical factor, optional fields and formula-like labels as plain text",async()=>{
  const blob=await buildBarcodeCatalogWorkbook(snapshot,[{id:"ingredient",name:"=ingredient",unit:"mililitros"}])
  expect(await parseBarcodeCatalogWorkbook(blob)).toEqual(snapshot)
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(await blob.arrayBuffer())
  const code=wb.getWorksheet("Codes")!.getCell("J2")
  expect(code.value).toBe(snapshot.aliases[0].canonical);expect(code.numFmt).toBe("@")
  expect(wb.getWorksheet("Providers")!.getCell("B2").value).toBe("=not a formula")
 })
 it("rejects numeric/barcode formula cells rather than reconstructing lost zeroes",async()=>{
  const blob=await buildBarcodeCatalogWorkbook(snapshot)
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(await blob.arrayBuffer())
  const cell=wb.getWorksheet("Codes")!.getCell("J2")
  for(const value of [4006381333931,{formula:"1+2",result:3}]){
   cell.value=value
   const wrong=new Blob([new Uint8Array(await wb.xlsx.writeBuffer())])
   await expect(parseBarcodeCatalogWorkbook(wrong)).rejects.toThrow("barcode_invalid_import")
  }
 })
})
