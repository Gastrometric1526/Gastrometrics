import { describe, expect, it } from "vitest"
import { createDishLabelResolver, dishLabels } from "./diet"
import { getRecipeAllergens } from "./allergens"
import { priceTrends90d } from "./ingredient-price-trends"
import type { Ingredient } from "@/types/ingredient"
import type { Recipe } from "@/types/recipe"

const ing=(id:string,name:string,extra:Partial<Ingredient>={})=>({id,name,category:"OTROS",...extra} as Ingredient)
const rec=(id:string,refs:string[],extra:Partial<Recipe>={})=>({id,name:id,ingredients:refs.map(ingredientId=>({ingredientId})),...extra} as Recipe)

describe("catalog-scoped labels and index invariants",()=>{
  it("preserves inherited allergens, claims, missing ingredients, override semantics and cycle termination on every root",()=>{
    const ingredients=[
      ing("a","Harina", {allergens:["gluten"]}),
      ing("b","Queso", {allergens:["milk"]}),
      ing("sa","Salsa A",{recipeId:"ra"}),
      ing("sb","Salsa B",{recipeId:"rb"}),
      ing("plant","Chorizo vegetal",{dietOverride:"plant"}),
      ing("meat","Caldo de pollo"),
    ]
    const recipes=[rec("ra",["a","sb"]),rec("rb",["b","sa","meat"]),rec("main",["sa","plant"],{dietClaims:{glutenFree:true,vegan:true,mayContain:["peanuts"]}}),rec("unknown",["not-in-catalog"])]
    const resolve=createDishLabelResolver(ingredients,recipes)
    for(const recipe of recipes)expect(resolve(recipe)).toEqual(dishLabels(recipe,ingredients,recipes))
    expect(resolve(recipes[2])).toMatchObject({allergens:["gluten","milk"],proteins:["poultry"],claims:{glutenFree:false,vegan:false},mayContain:["peanuts"]})
    expect(resolve(recipes[3]).diet.unknown).toBe(true)
    expect(getRecipeAllergens(recipes[1],ingredients,recipes)).toEqual(["gluten","milk"])
  })
  it("does not share cached diet classifications across business snapshots or ingredient edits",()=>{
    const a=rec("r",["id"],{dietClaims:{vegan:true}})
    const original=[ing("id","Tomate")]
    const revised=[ing("id","Queso",{allergens:["milk"]})]
    const first=createDishLabelResolver(original,[a]), second=createDishLabelResolver(revised,[a])
    expect(first(a).claims.vegan).toBe(true)
    expect(second(a).claims.vegan).toBe(false)
    expect(second(a).allergens).toEqual(["milk"])
    expect(first(a).allergens).toEqual([])
  })
  it("keeps last ingredient and first recipe duplicate-ID behavior",()=>{
    const recipe=rec("base",["s"])
    const ingredients=[ing("d","Harina",{allergens:["gluten"]}),ing("d","Queso",{allergens:["milk"]}),ing("s","Sub",{recipeId:"sub"})]
    const recipes=[rec("sub",["d"]),rec("sub",["missing"])]
    expect(createDishLabelResolver(ingredients,recipes)(recipe).allergens).toEqual(["milk"])
  })
})
describe("one-pass 90-day price trends",()=>{
  it("uses the first old and last new historic value, includes boundary, excludes invalid dates and missing positive starting cost",()=>{
    const now=Date.parse("2026-12-24T12:00Z"), ts=(n:number)=>new Date(now-n*86400000).toISOString()
    const history=[
      {ingredientId:"a",timestamp:ts(91),oldPrice:2,newPrice:5},
      {ingredientId:"a",timestamp:ts(90),oldPrice:5,newPrice:6},
      {ingredientId:"b",timestamp:ts(90),oldPrice:0,newPrice:7},
      {ingredientId:"a",timestamp:ts(5),oldPrice:6,newPrice:4},
      {ingredientId:"b",timestamp:ts(1),oldPrice:7,newPrice:10},
      {ingredientId:"c",timestamp:"not-date",oldPrice:5,newPrice:10},
      {ingredientId:"a",timestamp:ts(1),oldPrice:4,newPrice:10},
    ]
    const cloned=structuredClone(history)
    const trend=priceTrends90d(history,now)
    expect(trend.get("a")).toEqual({pct:100,count:3})
    expect(trend.has("b")).toBe(false)
    expect(trend.has("c")).toBe(false)
    expect(history).toEqual(cloned)
  })
})
