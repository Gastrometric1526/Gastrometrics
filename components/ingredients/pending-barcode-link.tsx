"use client"
import {markGuidanceFact} from "@/lib/contextual-guidance/client"
import {useState,useRef,useEffect} from "react"
import {Button} from "@/components/ui/button"
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogFooter} from "@/components/ui/dialog"
import {useLanguage} from "@/contexts/language-context"
import {useToast} from "@/hooks/use-toast"
import {getUnitLabel,getPresentationLabel} from "@/lib/ingredient-labels"
import {suggestExistingPresentation} from "@/lib/barcode/presentation"
import {catalogIdentity} from "@/lib/barcode/catalog-scanner-adapter"
import {barcodeCatalog} from "@/lib/storage/barcode-catalog"
import {getSupabaseBrowserClient} from "@/lib/supabase/client"
import {hasFeatureAccess} from "@/lib/plan-access"
import type {ScannerReadMethod} from "@/components/barcode/contextual-scanner"
import type {BarcodeIdentity} from "@/lib/barcode/identity"
import type {Ingredient} from "@/types/ingredient"

export type PendingIngredientCode={identity:BarcodeIdentity;provider?:{id:string;name:string};method?:ScannerReadMethod}
export function PendingBarcodeLink({pending,ingredient,userId,businessId,onClose}:{pending:PendingIngredientCode;ingredient:Ingredient;userId:string;businessId:string|null;onClose:()=>void}){
 const {t,language}=useLanguage(),{toast}=useToast()
 const [selected,setSelected]=useState<"base"|"pack"|null>(null),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(false)
 const opId=useRef(crypto.randomUUID()),live=useRef(true),writing=useRef(false)
 const pack=pending.identity.requiresQuantity?null:suggestExistingPresentation(ingredient)
 useEffect(()=>{live.current=true;const {data:{subscription}}=getSupabaseBrowserClient().auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==userId){live.current=false;onClose()}});return()=>{live.current=false;subscription.unsubscribe()}},[userId,businessId,onClose])
 async function confirm(){
  if(!selected||writing.current)return
  writing.current=true;setBusy(true);setError(false)
  try{
   if(!live.current||!hasFeatureAccess("ingredients")||(await getSupabaseBrowserClient().auth.getUser()).data.user?.id!==userId||!live.current)throw Error("barcode_session_changed")
   const result=await barcodeCatalog({businessId,expectedUserId:userId,context:"ingredients",op:"linkBatch",operationId:opId.current,lines:[{identity:catalogIdentity(pending.identity),ingredientId:ingredient.id,...(selected==="pack"&&pack?{createPresentation:{label:pack.label,unit:pack.unit,content:pack.content}}:{}),...(pending.provider?{providerId:pending.provider.id}:{})}]})
   if(!live.current)return
   if(!("status" in result)||result.status!=="confirmed"||result.count!==1)throw Error("barcode_unavailable")
   markGuidanceFact(userId,businessId,"barcode-linked");if(selected==="pack"&&pack)markGuidanceFact(userId,businessId,"barcode-count-eligible");toast({title:t("barcode_catalog_saved")});onClose()
  }catch(e){if(live.current){const msg=e instanceof Error?e.message:"";setError(true);setUncertain(!(msg==="barcode_conflict"||msg==="barcode_trial_limit"||msg==="barcode_forbidden"||msg==="barcode_session_changed"||msg.startsWith("barcode_invalid_")))}}
  finally{writing.current=false;if(live.current)setBusy(false)}
 }
 return <Dialog open onOpenChange={v=>{if(!v&&!busy&&!uncertain)onClose()}}>
  <DialogContent data-testid="scanner-created-ingredient-review"><DialogHeader><DialogTitle>{t("barcode_catalog_link_created")}</DialogTitle><DialogDescription>{t("barcode_catalog_link_created_help")}</DialogDescription></DialogHeader>
   <div className="grid gap-2 text-sm"><strong className="break-words">{ingredient.name}</strong><code className="break-all">{pending.identity.canonical}</code>{pending.provider&&<span>{t("ingredientes_col_supplier")}: {pending.provider.name}</span>}
    <Button variant={selected==="base"?"default":"outline"} className="min-h-11 whitespace-normal" disabled={busy||uncertain} onClick={()=>setSelected("base")}>{t("scanner_no_presentation")}</Button>
    {pack&&<Button variant={selected==="pack"?"default":"outline"} className="min-h-11 whitespace-normal" disabled={busy||uncertain} onClick={()=>setSelected("pack")}>{getPresentationLabel(pack.label,language)} · {pack.content} {getUnitLabel(pack.unit,language)}</Button>}
    {error&&<p role="alert">{t(uncertain?"scanner_uncertain":"barcode_catalog_error")}</p>}
   </div>
   <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>{t(uncertain?"scanner_discard":"common_cancel")}</Button><Button disabled={!selected||busy} onClick={confirm}>{t(uncertain?"barcode_catalog_retry":"barcode_catalog_confirm_link")}</Button></DialogFooter>
  </DialogContent>
 </Dialog>
}
