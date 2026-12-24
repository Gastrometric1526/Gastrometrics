import {describe,it,expect} from "vitest"
import {inventoryMenuScope} from "./inventory-menu-scope"
import {scopeCountIngredients} from "./inventory-import"
import type {Ingredient} from "@/types/ingredient"
import type {Recipe} from "@/types/recipe"
import type {Menu} from "@/lib/types/menus"
const i=(id:string,recipeId?:string)=>({id,recipeId,businessId:"scope"} as Ingredient)
const r=(id:string,ids:string[],extra={})=>({id,ingredients:ids.map(ingredientId=>({ingredientId})),...extra} as Recipe)
const m=(ids:string[])=>({id:"menu",items:ids.map(recipeId=>({recipeId,enabled:recipeId!=="disabled"}))} as Menu)
describe("inventory menu scope",()=>{
 it("deduplicates nested subrecipes, beverages and package contents; excludes disabled dishes",()=>{
  const ing=[i("a"),i("b"),i("linked","sub"),i("wine"),i("x")]
  const recipes=[r("main",["a","linked"]),r("sub",["a","b"]),r("drink",[],{beverage:{mode:"measure",sourceIngredientId:"wine"}}),r("package",[],{productContents:[{recipeId:"drink",quantity:1}]}),r("disabled",["x"])]
  const scope=inventoryMenuScope(m(["main","package","disabled"]),ing,recipes)
  expect(scope.complete).toBe(true)
  expect([...scope.ids].sort()).toEqual(["a","b","linked","wine"])
  expect(scopeCountIngredients(ing,"scope","menu:menu",[],{id:"menu",...scope}).map(i=>i.id)).toEqual(["a","b","linked","wine"])
  expect(ing).toHaveLength(5)
 })
 it("fails closed for missing ingredient, stale menu, and cycles",()=>{
  const ing=[i("linked","sub")]
  const scope=inventoryMenuScope(m(["sub"]),ing,[r("sub",["linked","unavailable"])])
  expect(scope.complete).toBe(false)
  expect(scope.missing.sort()).toEqual(["sub","unavailable"])
  expect(scopeCountIngredients(ing,"scope","menu:menu",[],{id:"menu",...scope})).toEqual([])
  expect(scopeCountIngredients(ing,"scope","menu:stale",[],{id:"menu",...scope,complete:true})).toEqual([])
 })
})
