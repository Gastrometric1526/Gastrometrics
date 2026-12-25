"use client"
import { useEffect, useRef, useSyncExternalStore } from "react"
import { usePathname } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { isLiveBinding } from "./bindings"
import { GUIDE_BY_ID } from "./catalog"
import type { GuidanceState,Preference } from "./engine"
export interface Candidate {id:string; userId:string; scope:string; path:string; selector:string|null; since:number; title?:string; body?:string}
let list:Candidate[]=[]
const listeners=new Set<()=>void>()
const EMPTY:Candidate[]=[]
const emit=()=>{for(const listener of listeners)listener()}
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>listeners.delete(fn)}
export const useCandidates=()=>useSyncExternalStore(subscribe,()=>list,()=>EMPTY)
export function currentScope():string {
 if(typeof window==="undefined")return "main"
 const path=window.location.pathname
 const business=new URLSearchParams(window.location.search).get("business")
 return business||(/^\/business\/([^/]+)/.exec(path)?.[1])||"main"
}
export function registerCandidate(c:Candidate):()=>void {
 if(!GUIDE_BY_ID.has(c.id)||!isLiveBinding(c.id))return()=>{}
 list=[...list,c];emit()
 return()=>{list=list.filter(x=>x!==c);emit()}
}
/** Register only after a real module has loaded its scoped facts. Does not read/warm any
 * kitchen caches itself and never stores values, names or quantities. */
export function useGuidanceCandidate(id:string,when:boolean,selector:string|null,copy?:{title:string;body:string}) {
 const {user,authChecked}=useAuth()
 const pathname=usePathname()??""
 const scope=currentScope()
 const copyRef=useRef(copy);copyRef.current=copy
 useEffect(()=>{
  if(!authChecked||!user?.id||!when||!pathname)return
  return registerCandidate({id,userId:user.id,path:pathname,scope,selector,since:Date.now(),...copyRef.current})
 },[id,when,selector,authChecked,user?.id,pathname,scope,copy?.title,copy?.body])
}
export function AdviceSignal({id,when,selector}:{id:string;when:boolean;selector:string|null}) {
 useGuidanceCandidate(id,when,selector);return null
}
export const GUIDANCE_CHANGED="gm:contextual-guidance:changed"
const stateKey=(userId:string)=>"gm_contextual_local:"+userId
export function readLocalGuidance(userId:string):unknown {
 try {const v=localStorage.getItem(stateKey(userId));return v?JSON.parse(v):null}catch{return null}
}
export function saveLocalGuidance(userId:string,state:GuidanceState):boolean {
 try {localStorage.setItem(stateKey(userId),JSON.stringify(state));window.dispatchEvent(new CustomEvent(GUIDANCE_CHANGED,{detail:{userId}}));return true}catch{return false}
}
export async function changeGuidance(userId:string,request:
 {op:"claim";id:string}|{op:"finish";id:string;shownAt:number;result:"opened"|"dismissed"}|{op:"settings";preference:Preference},signal?:AbortSignal):Promise<{ok:boolean;state?:GuidanceState;shownAt?:number}>{
 try{
  let out: {ok:boolean;state?:GuidanceState;shownAt?:number;retryable?:boolean}={ok:false}
  for(let attempt=0;attempt<(request.op==="claim"?1:4);attempt++){
   const res=await fetch("/api/account/contextual-guidance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expectedUserId:userId,...request}),signal,cache:"no-store"})
   out=await res.json()
   if(out.ok)break
   if(res.status!==409||!out.retryable||signal?.aborted)return {ok:false}
   await new Promise(resolve=>setTimeout(resolve,250*(attempt+1)))
  }
  if(out.ok&&out.state){const current=readLocalGuidance(userId) as GuidanceState|null;if(!current||out.state.at>=current.at)saveLocalGuidance(userId,out.state)}
  return out
 }catch{return {ok:false}}
}
export function visibleGuideTarget(selector:string|null):HTMLElement|null {
 if(!selector||typeof document==="undefined")return null
 try{
  for(const node of Array.from(document.querySelectorAll<HTMLElement>(selector))){
   const r=node.getBoundingClientRect(),css=getComputedStyle(node)
   if(r.width>0&&r.height>0&&css.display!=="none"&&css.visibility!=="hidden"&&!node.closest('[hidden], [inert], [aria-hidden="true"],details:not([open])')&&!node.hasAttribute("disabled"))return node
  }
 }catch{}
 return null
}
/** A compact candidate may never interrupt a transaction or an input. */
export function screenQuiet():boolean {
 if(typeof document==="undefined"||document.visibilityState!=="visible"||!navigator.onLine)return false
 if(document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"],[data-tour-overlay],[data-gm-page-tour]:not([data-journey-pill]),[data-testid="scanner-dialog"],[data-onboarding-bar]'))return false
 const focus=document.activeElement
 if(focus?.matches('input,textarea,select,[contenteditable="true"]'))return false
 if(window.visualViewport&&window.innerHeight-window.visualViewport.height>120)return false
 return true
}
const FACT_TTL=90*86_400_000
/** Local positive evidence only, scoped to the signed-in account + business.
 * Never persist user-entered names, prices, barcodes, counts or record values. */
export function markGuidanceFact(userId:string,scope:string|null|undefined,id:string):void {
 if(!userId||!id||id.length>80||!scope&&scope!==null&&scope!==undefined)return
 const k="gm_guidance_facts:"+userId+":"+(scope||"main")
 try{
  const raw=JSON.parse(localStorage.getItem(k)||"{}")
  const data=Object.fromEntries(Object.entries(raw).filter(([,v])=>typeof v==="number"&&Date.now()-v<FACT_TTL))
  localStorage.setItem(k,JSON.stringify({...data,[id]:Date.now()}))
  window.dispatchEvent(new CustomEvent(GUIDANCE_CHANGED,{detail:{userId}}))
 }catch{}
}
export function hasGuidanceFact(userId:string|null|undefined,scope:string|null|undefined,id:string):boolean{
 if(!userId)return false
 try{const at=JSON.parse(localStorage.getItem("gm_guidance_facts:"+userId+":"+(scope||"main"))||"{}")[id];return typeof at==="number"&&at<=Date.now()&&Date.now()-at<FACT_TTL}catch{return false}
}

/** Remove obsolete device-local proof without changing customer records. */
export function forgetGuidanceFact(userId:string,scope:string|null|undefined,id:string):void {
 try{
  const k="gm_guidance_facts:"+userId+":"+(scope||"main")
  const data=JSON.parse(localStorage.getItem(k)||"{}")
  if(data&&typeof data==="object"&&!Array.isArray(data)){delete data[id];localStorage.setItem(k,JSON.stringify(data));window.dispatchEvent(new CustomEvent(GUIDANCE_CHANGED,{detail:{userId}}))}
 }catch{}
}
