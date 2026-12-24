import {describe,it,expect} from "vitest"
import {replaceSelectedIngredientLines,replacementCandidate} from "./ingredient-replacement"
import type {Ingredient} from "@/types/ingredient"
import type {Recipe} from "@/types/recipe"
const item=(id:string,unit="mililitros")=>({id,name:id,category:"BEBIDAS",unit,originalNetContent:500,pricing:{pricePerUnit:2,netContent:500}} as Ingredient)
const recipe=(id:string)=>({id,name:id,ingredients:[{ingredientId:"old",quantity:100,unit:"ml",notes:"keep",id:"line"}],yieldAmount:2,beverage:{mode:"measure",sourceIngredientId:"old",servingMl:100}} as Recipe)
describe("ingredient replacement planning",()=>{
 it("only replaces selected direct line, preserves quantity, unit, notes, yield & beverage source",()=>{
  const r=[recipe("first"),recipe("second")]
  const next=replaceSelectedIngredientLines(r,item("old"),item("new"),new Set(["first"]))
  expect(next[0].ingredients[0]).toMatchObject({ingredientId:"new",quantity:100,unit:"ml",notes:"keep",id:"line"})
  expect(next[0].beverage?.sourceIngredientId).toBe("new")
  expect(next[0].yieldAmount).toBe(2)
  expect(next[1].ingredients[0].ingredientId).toBe("old")
 })
 it("rejects incompatible units, different physical package amount and linked target",()=>{
  expect(replacementCandidate(item("old"),item("new","kilogramos"))).toBe(false)
  expect(replacementCandidate(item("old"),{...item("new"),recipeId:"linked"})).toBe(false)
  const r=recipe("first");r.beverage={mode:"package",sourceIngredientId:"old"}
  expect(()=>replaceSelectedIngredientLines([r],item("old"),{...item("new"),originalNetContent:250},new Set(["first"]))).toThrow()
 })
})
