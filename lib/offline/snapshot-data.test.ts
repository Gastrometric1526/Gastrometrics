import { describe,it,expect } from "vitest"
import { makeOfflineSnapshot } from "./snapshot-data"
describe("owner snapshot projection",()=>{
  it("only sends operational fields, never costs, notes, contacts, freeform metadata or IDs",()=>{
    const r=makeOfflineSnapshot([{id:"r",name:"Soup",classification:"Hot",data:{yieldAmount:4,yieldUnit:"porciones",totalCost:100,procedure:["PRIVATE"],ingredients:[{name:"Salt",quantity:2,unit:"g",cost:9,notes:"SECRET",ingredientId:"private-id"}]}}],[{id:"i",data:{name:"Salt",category:"Spices",currentStock:50,unit:"g",price:99,supplier:"SECRET"}}],[{id:"m",name:"Lunch",data:{menuType:"Lunch",plannedServings:4,channelPrices:{foo:99},items:[{recipeId:"r",plannedQuantity:3,priceOverride:70},{recipeId:"missing",plannedQuantity:10}]}}])
    expect(r).toEqual({recipes:[{name:"Soup",classification:"Hot",yieldAmount:4,yieldUnit:"porciones",ingredients:[{name:"Salt",quantity:2,unit:"g"}]}],inventory:[{name:"Salt",category:"Spices",currentStock:50,unit:"g"}],menus:[{name:"Lunch",type:"Lunch",plannedServings:4,items:[{name:"Soup",quantity:3}]}]})
    expect(JSON.stringify(r)).not.toMatch(/SECRET|PRIVATE|private-id|totalCost|price|supplier/)
  })
})
