import { describe, expect, it, beforeEach } from "vitest"
import { recipeFileOrigin, isFullTextReplacement, recipeEventOrigin, savedImportMetadata, savedRecipeCreation } from "./provenance"
import { setPendingImport, takePendingImport, type PendingRecipeImport } from "./pending-import"
import type { Recipe } from "@/types/recipe"

const now = "2026-12-30T12:00:00Z"
const recipe = { id:"r1",name:"Pan",classification:"DISH",metadata:{createdAt:now,updatedAt:now,version:1} } as Recipe
const origin = { method:"pdf", source:"archivo" as const, importedAt:now,newIngredients:2, url:"https://private.invalid/private",author:"private",file:"private.pdf" }
describe("recipe provenance", () => {
  it.each([["a.xlsm","excel"],["a.csv","csv"],["a.tsv","tsv"],["a.ods","ods"],["a.numbers","numbers"],["a.pdf","pdf"],["a.docx","word"],["a.odt","odt"],["a.rtf","rtf"],["a.html","html"],["a.txt","txt"],["a.md","markdown"],["a.json","json"],["a.xml","xml"],["a.bin","archivo"]])("recognizes %s as a real file method %s", (name, format) => { expect(recipeFileOrigin({name})).toEqual({source:"archivo",format}) })
  it("keeps origin for partial OCR corrections and only resets on explicit full replacement",()=>{
    expect(isFullTextReplacement("Extracted recipe","another recipe",0,16)).toBe(true)
    expect(isFullTextReplacement("Extracted recipe","fix",0,3)).toBe(false)
    expect(isFullTextReplacement("Extracted recipe","Extracted recipe",0,16)).toBe(false)
    expect(isFullTextReplacement("","new text",0,0)).toBe(true)
  })
  it("recognizes real image OCR without claiming a camera on desktop",()=>expect(recipeFileOrigin({name:"a.tiff"})).toEqual({source:"foto",format:"foto"}))
  it("saved import uses one canonical activity event; no file/URL/author/recipe content",()=>{
    const activity=savedRecipeCreation({...recipe,metadata:{...recipe.metadata,importedFrom:origin}},false)
    expect(activity).toEqual({action:"imported",metadata:{kind:"dish",recipeSaved:true,source:"archivo",format:"pdf",count:1,recipeIds:["r1"],newIngredients:2}})
    expect(JSON.stringify(activity)).not.toContain("private")
  })
  it("manual, historical edit, copy and scaled copy are not imported",()=>{
    const imported = {...recipe,metadata:{...recipe.metadata,importedFrom:origin}}
    expect(savedRecipeCreation(recipe,false)).toMatchObject({action:"created",metadata:{source:"manual",recipeSaved:true}})
    expect(savedRecipeCreation(imported,true)).toEqual({action:"updated",metadata:{kind:"dish"}})
    expect(savedRecipeCreation({...imported,metadata:{...imported.metadata,copiedFrom:"old"}},false,"escalada")).toMatchObject({action:"created",metadata:{source:"escalada"}})
    expect(savedRecipeCreation(imported,false,"copia")).toMatchObject({action:"created",metadata:{source:"copia"}})
  })
  it("batch records only confirmed recipes supplied by successful saves",()=>expect(savedImportMetadata(origin,[{id:"one",name:"Pan"},{id:"two",name:"Salsa"}],0)).toEqual({recipeSaved:true,source:"archivo",format:"pdf",count:2,recipeIds:["one","two"],newIngredients:0}))
  it("legacy attempt is not a confirmed save, and historical created is not inferred manual",()=>{
    expect(recipeEventOrigin("recetas","imported",{format:"pdf",source:"archivo"})).toEqual({confirmed:false,source:null,format:"pdf",action:"imported"})
    expect(recipeEventOrigin("recetas","created",{})).toEqual({confirmed:false,source:null,format:null,action:"created"})
    expect(recipeEventOrigin("recetas","imported",{recipeSaved:true,source:"manual",format:"constructor"})).toEqual({confirmed:true,source:null,format:null,action:"imported"})
    expect(recipeEventOrigin("recetas","updated",{recipeSaved:true})).toBeNull()
  })
})
describe("pending import identity",()=>{
  beforeEach(()=>sessionStorage.clear())
  const pending:PendingRecipeImport={name:"Pan",servings:1,yieldAmount:1,yieldUnit:"porciones",procedure:[],observations:[],ingredients:[],origin,accountId:"a"}
  it("waits for identity, consumes once for same account and scope",()=>{
    setPendingImport("b1",pending);expect(takePendingImport("b1")).toBeNull();expect(takePendingImport("b2","a")).toBeNull();expect(takePendingImport("b1","a")).toEqual(pending);expect(takePendingImport("b1","a")).toBeNull()
  })
  it("never consumes another account pending or guesses legacy identity",()=>{
    setPendingImport("main",pending);expect(takePendingImport("main","other")).toBeNull();expect(takePendingImport("main","a")).toBeNull();setPendingImport("main",{...pending,accountId:undefined});expect(takePendingImport("main","a")).toBeNull()
  })
})
