"use client"
import {useEffect,useMemo,useRef,useState} from "react"
import {ChevronDown,Truck} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle,DialogTrigger} from "@/components/ui/dialog"
import {ContextualScannerButton,type ScannerReadMethod} from "@/components/barcode/contextual-scanner"
import {createCatalogScannerAdapter} from "@/lib/barcode/catalog-scanner-adapter"
import {ingredientProviderOperationId,ingredientProviderOptions,supplierIdentityKey} from "@/lib/barcode/provider-options"
import {SCANNER_PROVIDER_COPY} from "@/lib/i18n/scanner-provider-copy"
import {barcodeCatalog} from "@/lib/storage/barcode-catalog"
import type {BarcodeCatalogSnapshot,BarcodeProviderRow} from "@/lib/barcode-catalog-contract"
import type {BarcodeIdentity} from "@/lib/barcode/identity"
import type {Ingredient} from "@/types/ingredient"
import {useLanguage} from "@/contexts/language-context"
import {useToast} from "@/hooks/use-toast"
import {getSupabaseBrowserClient} from "@/lib/supabase/client"
import {hasFeatureAccess} from "@/lib/plan-access"

export function IngredientBarcodeScanner({userId,businessId,ingredients,supplierIngredients=ingredients,disabled,ingredientId,onSaved,onCreate,openRequest}:{userId:string;businessId:string|null;ingredients:readonly Ingredient[];supplierIngredients?:readonly Ingredient[];disabled?:boolean;openRequest?:number;ingredientId?:string;onSaved?:()=>void;onCreate?:(code:BarcodeIdentity,provider:{id:string;name:string}|undefined,method:ScannerReadMethod)=>boolean}){
 const {t,language}=useLanguage(),{toast}=useToast()
 const copy=SCANNER_PROVIDER_COPY[language]
 const [providers,setProviders]=useState<BarcodeProviderRow[]>([]),[providerId,setProviderId]=useState(""),[market,setMarket]=useState("")
 const [providerOpen,setProviderOpen]=useState(false),[draft,setDraft]=useState(""),[draftMarket,setDraftMarket]=useState("")
 const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[providerError,setProviderError]=useState<"load"|"selection"|"save"|null>(null)
 const current=useRef(ingredients);current.current=ingredients
 const suppliers=useRef(supplierIngredients);suppliers.current=supplierIngredients
 const live=useRef(true),working=useRef(false),reading=useRef<AbortController|null>(null),disabledRef=useRef(disabled);disabledRef.current=disabled
 const cancelRead=()=>{const request=reading.current;reading.current=null;request?.abort()}
 const scope={businessId,context:"ingredients" as const,expectedUserId:userId}
 const active=()=>live.current&&!disabledRef.current&&hasFeatureAccess("ingredients")
 useEffect(()=>{
   live.current=true
   const {data:{subscription}}=getSupabaseBrowserClient().auth.onAuthStateChange((_event,session)=>{
     if(session?.user.id!==userId){live.current=false;cancelRead();setLoading(false);setProviders([]);setProviderId("");setMarket("");setProviderOpen(false)}
   })
   return()=>{live.current=false;cancelRead();subscription.unsubscribe()}
 },[userId,businessId])
 useEffect(()=>{if(disabled){cancelRead();setProviderOpen(false);if(!working.current)setLoading(false)}},[disabled])
 const readProviders=async(signal?:AbortSignal)=>{
  const response=await barcodeCatalog({...scope,op:"list",providersOnly:true},signal) as BarcodeCatalogSnapshot
  if(!Array.isArray(response.providers)||response.businessId!==(businessId==="main"?null:businessId))throw Error("unavailable")
  if(response.providers.some(p=>typeof p?.id!=="string"||typeof p.name!=="string"))throw Error("unavailable")
  return response.providers.filter(p=>!p.archived_at)
 }
 const loadProviders=async()=>{
  if(working.current||reading.current||!active())return
  const request=new AbortController();reading.current=request
  setLoading(true);setProviderError(null)
  // Read-only loading can be canceled. Ignore stale replies even if the network
  // already delivered one while a new disclosure is opening.
  const currentRead=()=>reading.current===request&&!request.signal.aborted&&active()
  try{
   const rows=await readProviders(request.signal);if(!currentRead())return
   setProviders(rows)
   if(providerId&&!rows.some(p=>p.id===providerId)){setProviderId("");setMarket("");setDraft("");setDraftMarket("")}
  }catch{if(currentRead())setProviderError("load")}
  finally{if(reading.current===request){reading.current=null;if(live.current)setLoading(false)}}
 }
 const toggleProvider=(open:boolean)=>{
  // Only an explicit save can be in flight when closure must be blocked.
  if(working.current)return
  if(!open){cancelRead();setLoading(false);setProviderOpen(false);return}
  if(!active())return
  setProviderOpen(true);setDraft(providerId?`id:${providerId}`:"");setDraftMarket(market);void loadProviders()
 }
 const applyProvider=async()=>{
  if(working.current||reading.current||!active()||providerError==="load"||draftMarket!==""&&!/^[A-Z]{2}$/.test(draftMarket))return
  if(!draft){setProviderId("");setMarket("");setProviderOpen(false);return}
  working.current=true;setSaving(true);setLoading(true);setProviderError(null)
  try{
   // Recheck the latest authorized catalog before making any change. An option
   // removed from the ingredient table meanwhile cannot create a provider.
   let rows=await readProviders();if(!active())return
   setProviders(rows)
   if(providerId&&!rows.some(p=>p.id===providerId)){setProviderId("");setMarket("")}
   const options=ingredientProviderOptions(suppliers.current,rows)
   let picked=options.find(p=>p.value===draft)
   if(!picked&&draft.startsWith("name:")){
    const matches=options.filter(p=>p.source==="ingredients"&&p.providerId&&supplierIdentityKey(p.name)===draft.slice(5))
    if(matches.length===1)picked=matches[0]
   }
   if(!picked){setProviderError("selection");return}
   let selected=picked.providerId?rows.find(p=>p.id===picked!.providerId):undefined
   if(!selected){
    // Do not create on opening or changing a dropdown. This is the explicit
    // confirmation for an existing ingredient supplier, with a stable scoped id.
    const operationId=await ingredientProviderOperationId(userId,businessId,picked.name)
    if(!active()||!ingredientProviderOptions(suppliers.current,rows).some(p=>p.value===picked!.value))return
    try{
     const result=await barcodeCatalog({...scope,op:"createProvider",name:picked.name,operationId})
     if(!("id" in result)||result.status!=="saved"||result.archived)throw Error("unavailable")
    }catch{/* An uncertain response or concurrent variant may already have saved the same supplier. Re-read, never create a second ID. */}
    if(!active())return
    rows=await readProviders();if(!active())return
    setProviders(rows)
    const matches=rows.filter(p=>supplierIdentityKey(p.name)===supplierIdentityKey(picked!.name))
    if(matches.length!==1){setProviderError(matches.length>1?"selection":"save");return}
    selected=matches[0]
   }
   if(!active())return
   setProviderId(selected.id);setMarket(draftMarket);setProviderOpen(false)
  }catch{if(active())setProviderError("save")}
  finally{working.current=false;if(live.current){setSaving(false);setLoading(false)}}
 }
 const provider=providers.find(p=>p.id===providerId)
 const options=useMemo(()=>ingredientProviderOptions(supplierIngredients,providers),[supplierIngredients,providers])
 const validMarket=!draftMarket||/^[A-Z]{2}$/.test(draftMarket)
 const adapter=createCatalogScannerAdapter({
  userId,businessId,scopeKey:JSON.stringify([userId,businessId,ingredientId,providerId,market]),label:t("nav_ingredientes"),language,active,
  getIngredients:()=>current.current.filter(i=>!ingredientId||i.id===ingredientId),
  getSnapshot:async()=>await barcodeCatalog({...scope,op:"list",...(ingredientId?{ingredientId}:{})}) as BarcodeCatalogSnapshot,
  call:barcodeCatalog,
  noPackLabel:t("scanner_no_presentation"),confirmedPackLabel:t("barcode_catalog_saved_pack"),currentPackLabel:t("barcode_catalog_current_pack"),
  provider:provider?{id:provider.id,name:provider.name,market}:undefined,
  parkCreate:onCreate?(identity,method)=>active()&&identity.kind!=="internal"&&onCreate(identity,provider,method):undefined,
  onSaved:()=>{toast({title:t("barcode_catalog_saved")});onSaved?.()},
  onError:code=>toast({title:t(code==="barcode_trial_limit"?"scanner_unavailable_limit":code==="barcode_conflict"?"barcode_catalog_conflict":"barcode_catalog_error"),variant:"destructive"})
 })
 return <div className="min-w-0 flex items-stretch gap-1.5" data-testid="ingredient-scanner-toolbar">
  <ContextualScannerButton adapter={adapter} disabled={disabled||(!ingredients.length&&!onCreate)} className="h-auto flex-1 min-w-0" openRequest={openRequest}/>
  <Dialog open={providerOpen} onOpenChange={toggleProvider}>
   <DialogTrigger asChild>
    <Button type="button" variant={provider?"selected":"outline"} className="h-auto min-h-11 max-w-[65%] min-w-0 whitespace-normal gap-1.5 px-3 text-xs sm:text-sm" disabled={disabled||!active()} aria-label={provider?`${t("barcode_catalog_provider_optional")}: ${provider.name}`:t("barcode_catalog_provider_optional")} title={provider?.name??t("barcode_catalog_provider_optional")} data-testid="ingredient-scanner-provider">
     <Truck className="h-4 w-4" aria-hidden/>
     <span className="max-w-[9rem] truncate" data-testid="ingredient-scanner-provider-name">{provider?.name??t("barcode_catalog_provider_optional")}</span>
     <ChevronDown className="h-3.5 w-3.5" aria-hidden/>
    </Button>
   </DialogTrigger>
   <DialogContent className="max-w-md" data-testid="ingredient-scanner-provider-dialog" onInteractOutside={e=>{if(working.current)e.preventDefault()}} onEscapeKeyDown={e=>{if(working.current)e.preventDefault()}}>
    <DialogHeader>
     <DialogTitle>{t("barcode_catalog_provider_optional")}</DialogTitle>
     <DialogDescription>{copy.help}</DialogDescription>
    </DialogHeader>
    {providerError==="load"?<div className="grid gap-2"><p role="alert" className="text-sm text-destructive">{t("barcode_catalog_error")}</p><Button type="button" variant="outline" disabled={loading} onClick={loadProviders}>{t("barcode_catalog_retry")}</Button></div>:<>
     <label className="grid gap-2 text-sm font-medium min-w-0">{t("ingredientes_col_supplier")}
      <select aria-label={t("ingredientes_col_supplier")} className="border border-input rounded-lg min-h-11 w-full min-w-0 px-3 bg-background text-foreground" value={draft} disabled={loading} onChange={e=>{setDraft(e.target.value);setDraftMarket("");setProviderError(null)}}>
       <option value="">{t("barcode_catalog_no_provider")}</option>
       {(["ingredients","catalog"] as const).map(source=>options.some(p=>p.source===source)&&<optgroup key={source} label={source==="ingredients"?copy.ingredientSuppliers:copy.catalogSuppliers}>
        {options.filter(p=>p.source===source).map(p=><option key={p.value} value={p.value}>{p.label}</option>)}
       </optgroup>)}
      </select>
     </label>
     {!loading&&!options.length&&<p className="text-sm text-muted-foreground">{copy.empty}</p>}
     {draft&&<label className="grid gap-2 text-sm font-medium">{t("barcode_catalog_market")}<Input value={draftMarket} maxLength={2} placeholder="DK" className="w-24" disabled={loading} onChange={e=>setDraftMarket(e.target.value.toUpperCase().replace(/[^A-Z]/g,""))}/><span className="text-xs font-normal text-muted-foreground">{t("barcode_catalog_market_help")}</span></label>}
     {!validMarket&&<p role="alert" className="text-sm text-destructive">{copy.invalidMarket}</p>}
     {providerError&&<p role="alert" className="text-sm text-destructive">{providerError==="selection"?copy.unavailable:t("barcode_catalog_error")}</p>}
     {loading&&<p role="status" className="text-sm text-muted-foreground">{t("common_loading")}</p>}
     <DialogFooter>
      <Button type="button" variant="outline" disabled={saving} onClick={()=>toggleProvider(false)}>{t("common_cancel")}</Button>
      <Button type="button" className="whitespace-normal" disabled={loading||!validMarket} onClick={applyProvider}>{copy.apply}</Button>
     </DialogFooter>
    </>}
   </DialogContent>
  </Dialog>
 </div>
}
