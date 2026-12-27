"use client"
import {markGuidanceFact,forgetGuidanceFact} from "@/lib/contextual-guidance/client"
import {useEffect,useRef,useState} from "react"
import {Button} from "@/components/ui/button"
import {useLanguage} from "@/contexts/language-context"
import {barcodeCatalog} from "@/lib/storage/barcode-catalog"
import type {BarcodeCatalogSnapshot} from "@/lib/barcode-catalog-contract"
import type {Ingredient} from "@/types/ingredient"
import {IngredientBarcodeScanner} from "./ingredient-barcode-scanner"
import {hasPdfAccess,hasFeatureAccess} from "@/lib/plan-access"
import {getSupabaseBrowserClient} from "@/lib/supabase/client"
import {getBusinessById} from "@/lib/storage/businesses"
import {useToast} from "@/hooks/use-toast"

export function IngredientBarcodePanel({userId,businessId,ingredient,supplierIngredients=[ingredient]}:{userId:string;businessId:string|null;ingredient:Ingredient;supplierIngredients?:readonly Ingredient[]}){
 const {t,language}=useLanguage(),{toast}=useToast()
 const [open,setOpen]=useState(false),[data,setData]=useState<BarcodeCatalogSnapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false)
 const [preview,setPreview]=useState<{code:string;url:string;blob:Blob}|null>(null)
 const [archive,setArchive]=useState<string|null>(null)
 const live=useRef(true)
 const scope={businessId,context:"ingredients" as const,expectedUserId:userId}
 const active=()=>live.current&&hasFeatureAccess("ingredients")
 const allowed=async()=>active()&&hasPdfAccess("inventory","export")&&(await getSupabaseBrowserClient().auth.getUser()).data.user?.id===userId&&active()
 useEffect(()=>{
  live.current=true
  const {data:{subscription}}=getSupabaseBrowserClient().auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==userId){live.current=false;setData(null);setPreview(null)}})
  return()=>{live.current=false;subscription.unsubscribe()}
 },[userId,businessId,ingredient.id])
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url)},[preview])
 async function reload(){
  if(!active())return
  setBusy(true);setError(false)
  try{const result=await barcodeCatalog({...scope,op:"list",ingredientId:ingredient.id}) as BarcodeCatalogSnapshot;if(active()){setData(result);if(Array.isArray(result.aliases)){
   const activeAliases=result.aliases.filter(a=>!a.archived_at)
   if(activeAliases.length)markGuidanceFact(userId,businessId,"barcode-linked")
   else markGuidanceFact(userId,businessId,"barcode-unlinked-reviewed")
   if(activeAliases.length>=2)markGuidanceFact(userId,businessId,"barcode-multiple-confirmed")
   if(activeAliases.some(a=>a.presentation_id&&result.presentations?.some(p=>p.id===a.presentation_id&&!p.archived_at&&p.ingredient_id===ingredient.id&&p.content>0)))markGuidanceFact(userId,businessId,"barcode-count-eligible")
  }}}
  catch{if(active()){setData(null);setError(true)}}
  finally{if(active())setBusy(false)}
 }
 async function ensureCode(){
  setBusy(true)
  try{const result=await barcodeCatalog({...scope,op:"ensureInternal",ingredientId:ingredient.id});if(!active())return
   if(!("id" in result)||result.status!=="saved"||result.archived)throw Error("unavailable")
   markGuidanceFact(userId,businessId,"internal-code-created")
   await reload()
  }catch{if(active())toast({title:t("barcode_catalog_error"),variant:"destructive"})}finally{if(active())setBusy(false)}
 }
 async function showPreview(code:string){
  setBusy(true)
  try{if(!await allowed())throw Error("unavailable")
   const {encodeIngredientLabel}=await import("@/lib/barcode/internal-label")
   const blob=await encodeIngredientLabel(code)
   if(await allowed()){setPreview({code,blob,url:URL.createObjectURL(blob)});markGuidanceFact(userId,businessId,"internal-label-viewed")}
  }catch{if(active())toast({title:t("barcode_catalog_error"),variant:"destructive"})}finally{if(active())setBusy(false)}
 }
 async function download(){
  if(!preview)return
  setBusy(true)
  try{const {downloadIngredientBarcodeLabel}=await import("@/lib/pdf/ingredient-barcode-label")
   await downloadIngredientBarcodeLabel({name:ingredient.name,code:preview.code,caption:t("barcode_catalog_label_caption"),businessId,businessName:businessId?getBusinessById(businessId)?.name:undefined,language,barcode:preview.blob},allowed)
  }catch{if(active())toast({title:t("barcode_catalog_error"),variant:"destructive"})}finally{if(active())setBusy(false)}
 }
 async function archiveAlias(id:string){
  setBusy(true)
  try{await barcodeCatalog({...scope,op:"archiveAlias",id});if(active()){forgetGuidanceFact(userId,businessId,"barcode-count-eligible");forgetGuidanceFact(userId,businessId,"barcode-multiple-confirmed");setPreview(null);setArchive(null);await reload()}}
  catch{if(active())toast({title:t("barcode_catalog_error"),variant:"destructive"})}finally{if(active())setBusy(false)}
 }
 const internal=data?.aliases.find(a=>!a.archived_at&&a.kind==="internal"&&a.entity_type==="ingredient")
 return <details className="rounded-lg border p-3 space-y-3" onToggle={e=>{setOpen(e.currentTarget.open);if(e.currentTarget.open&&!data&&!busy)void reload()}}>
  <summary className="cursor-pointer font-medium min-h-9 flex items-center">{t("barcode_catalog_title")}</summary>
  {open&&<div className="grid gap-3 min-w-0">
   <p className="text-sm text-muted-foreground">{t("scanner_hint_catalog")}</p>
   <IngredientBarcodeScanner userId={userId} businessId={businessId} ingredientId={ingredient.id} ingredients={[ingredient]} supplierIngredients={supplierIngredients} onSaved={reload} disabled={busy}/>
   {error&&<Button variant="outline" onClick={reload}>{t("barcode_catalog_retry")}</Button>}
   {data&&<>
    {!internal?<Button variant="outline" className="whitespace-normal min-h-11" disabled={busy} onClick={ensureCode}>{t("barcode_catalog_generate")}</Button>:<>
      <div className="grid gap-2 min-w-0"><span className="text-xs text-muted-foreground">{t("barcode_catalog_internal")}</span><code className="text-xs break-all">{internal.canonical}</code>
       {hasPdfAccess("inventory","export")&&<Button variant="outline" className="min-h-11 whitespace-normal" disabled={busy} onClick={()=>showPreview(internal.canonical)}>{t("barcode_catalog_preview")}</Button>}
      </div>
      {preview&&preview.code===internal.canonical&&<div className="grid gap-2 min-w-0">
       <div className="rounded-md border bg-white text-black p-3"><strong className="block break-words">{ingredient.name}</strong><p className="text-xs">{t("barcode_catalog_label_caption")}</p><img src={preview.url} alt={preview.code} className="w-full"/><code className="block text-center text-xs break-all">{preview.code}</code></div>
       <Button disabled={busy} onClick={download}>{t("barcode_catalog_download")}</Button>
      </div>}
    </>}
    {data.aliases.map(alias=><div key={alias.id} className="border-t pt-2 grid gap-1 min-w-0">
     <code className="text-xs break-all">{alias.canonical}</code>
     <span className="text-xs text-muted-foreground">{alias.archived_at?t("barcode_catalog_archived"):data.presentations.find(p=>p.id===alias.presentation_id)?.label??t("scanner_no_presentation")}</span>
     {!alias.archived_at&&alias.kind!=="internal"&&<Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>archive===alias.id?archiveAlias(alias.id):setArchive(alias.id)}>{t(archive===alias.id?"barcode_catalog_confirm_archive":"barcode_catalog_archive")}</Button>}
    </div>)}
    {data.presentations.map(p=><div key={p.id} className="text-xs break-words">{p.label} · {p.content} {p.unit}{p.archived_at&&" · "+t("barcode_catalog_archived")}</div>)}
    {data.associations.map(a=><div key={a.id} className="text-xs break-words">{data.providers.find(p=>p.id===a.provider_id)?.name}</div>)}
   </>}
  </div>}
 </details>
}
