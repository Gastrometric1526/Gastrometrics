/** A deliberately narrow operational snapshot. No cost, prices, contact data,
 * notes, supplier, sales, billing, photos, history or arbitrary nested blobs. */
type Raw = { id: string; name?: string; classification?: string; data?: Record<string,unknown> }
const label=(v:unknown)=>typeof v==="string"?v.slice(0,200):""
const numeric=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:null
const array=(v:unknown)=>Array.isArray(v)?v:[]
export function makeOfflineSnapshot(recipes:Raw[],inventory:Raw[],menus:Raw[]){
  const names=new Map(recipes.map(r=>[r.id,label(r.name)]))
  return {
    recipes:recipes.map(r=>({name:label(r.name),classification:label(r.classification),yieldAmount:numeric(r.data?.yieldAmount),yieldUnit:label(r.data?.yieldUnit),ingredients:array(r.data?.ingredients).map(i=>({name:label(i?.name),quantity:numeric(i?.quantity),unit:label(i?.unit)}))})),
    inventory:inventory.map(r=>({name:label(r.data?.name),category:label(r.data?.category),currentStock:numeric(r.data?.currentStock),unit:label(r.data?.unit)})),
    menus:menus.map(r=>({name:label(r.name),type:label(r.data?.menuType),plannedServings:numeric(r.data?.plannedServings),items:array(r.data?.items).filter(i=>i?.enabled!==false&&names.has(i?.recipeId)).map(i=>({name:names.get(i.recipeId)!,quantity:numeric(i?.plannedQuantity)}))})),
  }
}
