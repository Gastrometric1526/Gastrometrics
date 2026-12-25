"use client"
import {useEffect,useRef,useState} from "react"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {ContextualScannerButton} from "@/components/barcode/contextual-scanner"
import {createCatalogScannerAdapter} from "@/lib/barcode/catalog-scanner-adapter"
import {barcodeCatalog} from "@/lib/storage/barcode-catalog"
import type {BarcodeCatalogSnapshot,BarcodeProviderRow} from "@/lib/barcode-catalog-contract"
import type {BarcodeIdentity} from "@/lib/barcode/identity"
import type {Ingredient} from "@/types/ingredient"
import {useLanguage} from "@/contexts/language-context"
import {useToast} from "@/hooks/use-toast"
import {getSupabaseBrowserClient} from "@/lib/supabase/client"
import {hasFeatureAccess} from "@/lib/plan-access"

export function IngredientBarcodeScanner({userId,businessId,ingredients,disabled,ingredientId,onSaved,onCreate,openRequest}:{userId:string;businessId:string|null;ingredients:readonly Ingredient[];disabled?:boolean;openRequest?:number;ingredientId?:string;onSaved?:()=>void;onCreate?:(code:BarcodeIdentity,provider?:{id:string;name:string})=>boolean}){
 const {t,language}=useLanguage(),{toast}=useToast()
 const [providers,setProviders]=useState<BarcodeProviderRow[]>([]),[providerId,setProviderId]=useState(""),[market,setMarket]=useState("")
 const [loading,setLoading]=useState(false),[providerError,setProviderError]=useState(false),[providerName,setProviderName]=useState("")
 const createId=useRef<string|null>(null),createName=useRef("")
 const current=useRef(ingredients);current.current=ingredients
 const live=useRef(true)
 const scope={businessId,context:"ingredients" as const,expectedUserId:userId}
 const active=()=>live.current&&!disabled&&hasFeatureAccess("ingredients")
 useEffect(()=>{
   live.current=true
   const {data:{subscription}}=getSupabaseBrowserClient().auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==userId)live.current=false})
   return()=>{live.current=false;subscription.unsubscribe()}
 },[userId,businessId])
 const loadProviders=async()=>{
  if(loading||!active())return
  setLoading(true);setProviderError(false)
  try{const response=await barcodeCatalog({...scope,op:"list",providersOnly:true}) as BarcodeCatalogSnapshot;if(active())setProviders(response.providers)}
  catch{if(active())setProviderError(true)}
  finally{if(active())setLoading(false)}
 }
 const createProvider=async()=>{
  if(!providerName.trim()||loading||!active())return
  const name=providerName.trim()
  if(!createId.current||createName.current!==name){createId.current=crypto.randomUUID();createName.current=name}
  setLoading(true)
  try{
   const result=await barcodeCatalog({...scope,op:"createProvider",name,operationId:createId.current})
   if(!active())return
   if(!("id" in result)||result.status!=="saved"||result.archived)throw Error("unavailable")
   setProviderId(result.id);setProviderName("");createId.current=null
   const list=await barcodeCatalog({...scope,op:"list",providersOnly:true}) as BarcodeCatalogSnapshot
   if(active())setProviders(list.providers)
  }catch{if(active())toast({title:t("barcode_catalog_error"),variant:"destructive"})}
  finally{if(active())setLoading(false)}
 }
 const provider=providers.find(p=>p.id===providerId)
 const adapter=createCatalogScannerAdapter({
  userId,businessId,scopeKey:JSON.stringify([userId,businessId,ingredientId,providerId,market]),label:t("nav_ingredientes"),language,active,
  getIngredients:()=>current.current.filter(i=>!ingredientId||i.id===ingredientId),
  getSnapshot:async()=>await barcodeCatalog({...scope,op:"list",...(ingredientId?{ingredientId}:{})}) as BarcodeCatalogSnapshot,
  call:barcodeCatalog,
  noPackLabel:t("scanner_no_presentation"),confirmedPackLabel:t("barcode_catalog_saved_pack"),currentPackLabel:t("barcode_catalog_current_pack"),
  provider:provider?{id:provider.id,name:provider.name,market}:undefined,
  parkCreate:onCreate?identity=>active()&&identity.kind!=="internal"&&onCreate(identity,provider):undefined,
  onSaved:()=>{toast({title:t("barcode_catalog_saved")});onSaved?.()},
  onError:code=>toast({title:t(code==="barcode_trial_limit"?"scanner_unavailable_limit":code==="barcode_conflict"?"barcode_catalog_conflict":"barcode_catalog_error"),variant:"destructive"})
 })
 return <div className="min-w-0 space-y-1">
  <ContextualScannerButton adapter={adapter} disabled={disabled||(!ingredients.length&&!onCreate)} className="w-full" openRequest={openRequest}/>
  <details onToggle={e=>{if(e.currentTarget.open)void loadProviders()}} className="min-w-0">
   <summary className="cursor-pointer text-xs text-muted-foreground min-h-8 flex items-center justify-center break-words">{provider?provider.name:t("barcode_catalog_provider_optional")}</summary>
   <div className="border rounded-md p-2 bg-card grid gap-2 min-w-0">
    {providerError?<Button type="button" variant="outline" size="sm" onClick={loadProviders}>{t("barcode_catalog_retry")}</Button>:<>
     <label className="grid gap-1 text-xs min-w-0">{t("ingredientes_col_supplier")}
      <select aria-label={t("ingredientes_col_supplier")} className="border rounded-md min-h-11 w-full min-w-0 bg-background" value={providerId} disabled={loading} onChange={e=>setProviderId(e.target.value)}>
       <option value="">{t("barcode_catalog_no_provider")}</option>
       {providers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
     </label>
     {providerId&&<label className="grid gap-1 text-xs">{t("barcode_catalog_market")}<Input value={market} maxLength={2} placeholder="DK" onChange={e=>setMarket(e.target.value.toUpperCase().replace(/[^A-Z]/g,""))}/><span className="text-muted-foreground">{t("barcode_catalog_market_help")}</span></label>}
     <Input aria-label={t("barcode_catalog_new_provider")} placeholder={t("barcode_catalog_new_provider")} value={providerName} maxLength={200} onChange={e=>setProviderName(e.target.value)}/>
     <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={loading||!providerName.trim()} onClick={createProvider}>{t("barcode_catalog_add_provider")}</Button>
    </>}
   </div>
  </details>
 </div>
}
