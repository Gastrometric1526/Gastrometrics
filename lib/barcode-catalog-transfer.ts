import ExcelJS from "exceljs"
import type { BarcodeCatalogSnapshot, BarcodeExportTable } from "./barcode-catalog-contract"
const tables:Record<BarcodeExportTable,{sheet:string;columns:readonly string[]}> = {
  providers:{sheet:"Providers",columns:["id","name","created_at","archived_at"]},
  presentations:{sheet:"Presentations",columns:["id","ingredient_id","ingredient_key","label","unit","content","created_at","archived_at"]},
  aliases:{sheet:"Codes",columns:["id","entity_type","entity_key","ingredient_id","product_id","recipe_id","presentation_id","presentation_key","kind","canonical","provider_id","provider_key","market","created_at","archived_at"]},
  associations:{sheet:"Associations",columns:["id","ingredient_id","provider_id","created_at"]},
}
const nullable=new Set(["archived_at","ingredient_id","product_id","recipe_id","presentation_id","presentation_key","provider_id","provider_key","market"])
const limits={rows:10000,bytes:4_000_000}
function validateBudget(snapshot:BarcodeCatalogSnapshot){
 if(snapshot.version!==1||Object.keys(tables).reduce((n,k)=>n+snapshot[k as BarcodeExportTable].length,0)>limits.rows||new TextEncoder().encode(JSON.stringify(snapshot)).byteLength>3_800_000)
  throw new Error("barcode_invalid_import")
}
/** Explicitly separate optional code metadata from the existing ingredient price
 * import. IDs and barcode strings are Excel TEXT, never interpreted as numbers
 * or formulas. No costs, provider PII beyond the confirmed supplier label. */
export async function buildBarcodeCatalogWorkbook(snapshot:BarcodeCatalogSnapshot,ingredients:readonly {id:string;name:string;unit:string}[]=[]):Promise<Blob>{
 validateBudget(snapshot)
 const wb=new ExcelJS.Workbook()
 const meta=wb.addWorksheet("BarcodeCatalog")
 meta.addRow(["GastroMetrics barcode catalog","1"])
 meta.addRow(["businessId",snapshot.businessId??""])
 meta.addRow(["scope","Same workspace only; existing IDs must match. This does not create ingredients, recipes or products."])
 const reference=wb.addWorksheet("Ingredients")
 reference.addRow(["id","name","unit"])
 for(const i of ingredients)reference.addRow([i.id,i.name,i.unit])
 for(const col of reference.columns)col.numFmt="@"
 for(const key of Object.keys(tables) as BarcodeExportTable[]){
  const cfg=tables[key],sheet=wb.addWorksheet(cfg.sheet)
  sheet.addRow([...cfg.columns])
  for(const field of cfg.columns){const column=sheet.getColumn(cfg.columns.indexOf(field)+1);column.numFmt=field==="content"?"0.##########":"@";column.width=field==="name"||field==="label"?32:24}
  for(const item of snapshot[key]){
   const src=item as unknown as Record<string,unknown>
   sheet.addRow(cfg.columns.map(field=>field==="content"?src[field]:src[field]==null?null:String(src[field])))
  }
  sheet.views=[{state:"frozen",ySplit:1}]
 }
 const buffer=await wb.xlsx.writeBuffer()
 return new Blob([new Uint8Array(buffer)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})
}
export async function parseBarcodeCatalogWorkbook(file:Blob):Promise<BarcodeCatalogSnapshot>{
 if(file.size>limits.bytes)throw new Error("barcode_invalid_import")
 const wb=new ExcelJS.Workbook()
 await wb.xlsx.load(await file.arrayBuffer())
 const meta=wb.getWorksheet("BarcodeCatalog")
 if(!meta||meta.getCell("A1").value!=="GastroMetrics barcode catalog"||meta.getCell("B1").value!=="1"||meta.getCell("A2").value!=="businessId")throw new Error("barcode_invalid_import")
 const scope=meta.getCell("B2").value
 if(scope!==null&&scope!==undefined&&typeof scope!=="string")throw new Error("barcode_invalid_import")
 const snapshot:BarcodeCatalogSnapshot={version:1,businessId:typeof scope==="string"&&scope!==""?scope:null,providers:[],presentations:[],aliases:[],associations:[]}
 let count=0
 for(const key of Object.keys(tables) as BarcodeExportTable[]){
  const cfg=tables[key],sheet=wb.getWorksheet(cfg.sheet)
  if(!sheet||cfg.columns.some((field,index)=>sheet.getRow(1).getCell(index+1).value!==field))throw new Error("barcode_invalid_import")
  if(sheet.rowCount>limits.rows+1||sheet.columnCount!==cfg.columns.length)throw new Error("barcode_invalid_import")
  const rows:Record<string,unknown>[]=[]
  for(let n=2;n<=sheet.rowCount;n++){
   const row=sheet.getRow(n)
   if(!row.hasValues)continue
   if(++count>limits.rows)throw new Error("barcode_invalid_import")
   const parsed:Record<string,unknown>={}
   for(let c=0;c<cfg.columns.length;c++){
    const field=cfg.columns[c],value=row.getCell(c+1).value
    if(field==="content"){if(typeof value!=="number"||!Number.isFinite(value)||value<=0)throw new Error("barcode_invalid_import");parsed[field]=value}
    else if(value===null||value===undefined||value===""){
      if(!nullable.has(field))throw new Error("barcode_invalid_import")
      parsed[field]=null
    }else{
      // Reject numeric cells with lost leading zeros, formula objects, dates/hyperlinks.
      if(typeof value!=="string"||value.length>500)throw new Error("barcode_invalid_import")
      parsed[field]=value
    }
   }
   rows.push(parsed)
  }
  Object.assign(snapshot,{[key]:rows})
 }
 validateBudget(snapshot)
 return snapshot
}
