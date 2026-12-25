"use client"
import {markGuidanceFact} from "@/lib/contextual-guidance/client"
import {useEffect,useRef,useState} from "react"
import {Button} from "@/components/ui/button"
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from "@/components/ui/dialog"
import {useLanguage} from "@/contexts/language-context"
import {useToast} from "@/hooks/use-toast"
import {exportBarcodeCatalog,barcodeCatalog} from "@/lib/storage/barcode-catalog"
import {getSupabaseBrowserClient} from "@/lib/supabase/client"
import {hasFeatureAccess,hasActiveMembership} from "@/lib/plan-access"
import type {Ingredient} from "@/types/ingredient"
import type {BarcodeCatalogSnapshot} from "@/lib/barcode-catalog-contract"
export function IngredientBarcodeWorkbook({userId,businessId,ingredients}:{userId:string;businessId:string|null;ingredients:readonly Ingredient[]}){
 const {t}=useLanguage(),{toast}=useToast()
 const input=useRef<HTMLInputElement>(null),live=useRef(true)
 const [busy,setBusy]=useState(false),[review,setReview]=useState<BarcodeCatalogSnapshot|null>(null)
 const allowed=async()=>live.current&&hasFeatureAccess("ingredients")&&!hasActiveMembership()&&(await getSupabaseBrowserClient().auth.getUser()).data.user?.id===userId&&live.current
 useEffect(()=>{live.current=true;const {data:{subscription}}=getSupabaseBrowserClient().auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==userId){live.current=false;setReview(null)}});return()=>{live.current=false;subscription.unsubscribe()}},[businessId,userId])
 const fail=()=>{if(live.current)toast({title:t("barcode_catalog_error"),variant:"destructive"})}
 async function download(){
  setBusy(true)
  try{if(!await allowed())throw Error("scope")
   const [{buildBarcodeCatalogWorkbook},snapshot]=await Promise.all([import("@/lib/barcode-catalog-transfer"),exportBarcodeCatalog(businessId,userId)])
   const blob=await buildBarcodeCatalogWorkbook(snapshot,ingredients.map(i=>({id:i.id,name:i.name,unit:i.unit})))
   if(!await allowed())throw Error("scope")
   const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="GastroMetrics_Codes.xlsx";a.click();markGuidanceFact(userId,businessId,"barcode-workbook-exported");setTimeout(()=>URL.revokeObjectURL(url),2000)
  }catch{fail()}finally{if(live.current)setBusy(false)}
 }
 async function read(file:File){
  setBusy(true)
  try{if(!await allowed())throw Error("scope")
   const {parseBarcodeCatalogWorkbook}=await import("@/lib/barcode-catalog-transfer"),snapshot=await parseBarcodeCatalogWorkbook(file)
   if(snapshot.businessId!==(businessId==="main"?null:businessId)||!await allowed())throw Error("scope")
   setReview(snapshot)
  }catch{fail()}finally{if(live.current)setBusy(false)}
 }
 async function confirm(){
  if(!review)return
  setBusy(true)
  try{if(!await allowed())throw Error("scope")
   const result=await barcodeCatalog({businessId,context:"ingredients",expectedUserId:userId,op:"import",snapshot:review})
   if(!("status" in result)||result.status!=="imported")throw Error("unavailable")
   if(live.current){setReview(null);toast({title:t("barcode_catalog_saved")})}
  }catch{fail()}finally{if(live.current)setBusy(false)}
 }
 return <>
  <Button variant="outline" className="whitespace-normal min-h-11" disabled={busy} onClick={download}>{t("barcode_catalog_export")}</Button>
  <Button variant="outline" className="whitespace-normal min-h-11" disabled={busy} onClick={()=>input.current?.click()}>{t("barcode_catalog_import")}</Button>
  <input hidden ref={input} type="file" accept=".xlsx" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void read(file)}}/>
  <Dialog open={!!review} onOpenChange={v=>{if(!v&&!busy)setReview(null)}}>
   <DialogContent><DialogHeader><DialogTitle>{t("barcode_catalog_import")}</DialogTitle><DialogDescription>{t("barcode_catalog_import_help")}</DialogDescription></DialogHeader>
   {review&&<p>{review.aliases.length} · {t("barcode_catalog_title")} / {review.presentations.length} · {t("scanner_package")}</p>}
   <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setReview(null)}>{t("common_cancel")}</Button><Button disabled={busy} onClick={confirm}>{t("barcode_catalog_confirm_import")}</Button></DialogFooter></DialogContent>
  </Dialog>
 </>
}
