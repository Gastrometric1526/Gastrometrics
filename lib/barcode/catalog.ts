import type { BarcodeIdentity,BarcodeKind } from "./identity"
export interface BarcodeScope{ownerId:string;businessId:string|null}
export interface BarcodeBinding{
  id:string;owner_id:string;business_id:string|null;ingredient_id:string|null;product_id:string|null;recipe_id:string|null
  presentation_id:string|null;kind:BarcodeKind;canonical:string;provider_id:string|null;market:string|null;archived_at:string|null
}
export type BarcodeMatch<T extends BarcodeBinding=BarcodeBinding> =
  | {status:"unknown"|"out_of_scope";matches:[]}
  | {status:"matched"|"archived"|"ambiguous";matches:T[]}
export type TargetKind="ingredient"|"product"|"recipe"
/** Only exact authorized candidate IDs may be passed. This pure helper is not
 * a substitute for server RLS, plan/context access or scoped database queries. */
export function matchBarcode<T extends BarcodeBinding>(
  rows:readonly T[],scope:BarcodeScope,identity:BarcodeIdentity,
  allowed?:{targetKinds?:readonly TargetKind[];targetIds?:ReadonlySet<string>},
):BarcodeMatch<T>{
  if(!scope.ownerId)return {status:"unknown",matches:[]}
  const scoped=rows.filter(row=>row.owner_id===scope.ownerId&&row.business_id===scope.businessId&&
    row.kind===identity.kind&&row.canonical===identity.canonical&&
    (identity.kind==="private"?row.provider_id===identity.providerId&&row.market===identity.market:row.provider_id===null&&row.market===null))
  if(!scoped.length)return {status:"unknown",matches:[]}
  const target=(r:T):[TargetKind,string][]=>[
    ...(r.ingredient_id?[["ingredient",r.ingredient_id] as [TargetKind,string]]:[]),
    ...(r.product_id?[["product",r.product_id] as [TargetKind,string]]:[]),
    ...(r.recipe_id?[["recipe",r.recipe_id] as [TargetKind,string]]:[]),
  ]
  const eligible=scoped.filter(r=>target(r).some(([kind,id])=>(!allowed?.targetKinds||allowed.targetKinds.includes(kind))&&(!allowed?.targetIds||allowed.targetIds.has(id))))
  if(!eligible.length)return {status:"out_of_scope",matches:[]}
  // Never pick the first, hide an archived collision, or infer by a shared name.
  // Caller must explicitly resolve the exact target and presentation.
  if(eligible.length!==1)return {status:"ambiguous",matches:eligible}
  const only=eligible[0]
  return {status:only.archived_at?"archived":"matched",matches:[only]}
}
