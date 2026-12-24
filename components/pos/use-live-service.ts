"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { fetchLiveServiceCards, LiveServiceError, mutateLiveServiceCard, type LiveServiceScope } from "@/lib/storage/live-service"
import type { LiveServiceCard, ServiceCommand } from "@/lib/live-service"

export function useLiveService(userId: string,businessId: string) {
  const mounted=useRef(false), epoch=useRef(0), polling=useRef(false), writing=useRef(false), revoked=useRef(false), explicitRequested=useRef(false)
  const [cards,setCards]=useState<LiveServiceCard[]>([]),[loaded,setLoaded]=useState(false),[saving,setSaving]=useState(false)
  const [error,setError]=useState<LiveServiceError["reason"]|null>(null),[online,setOnline]=useState(true)
  const scope=useMemo<LiveServiceScope>(()=>({userId,businessId,active:()=>mounted.current&&!revoked.current&&window.location.pathname.replace(/\/$/,"")==="/salon"&&(new URLSearchParams(location.search).get("business")||"main")===businessId}),[userId,businessId])
  const refresh=useCallback(async(explicit=false)=>{
    if(explicit)explicitRequested.current=true
    if(polling.current||writing.current||!scope.active())return
    polling.current=true
    const seq=epoch.current
    try {
      const next=await fetchLiveServiceCards(scope)
      if(scope.active()&&seq===epoch.current){setCards(next);setLoaded(true);const clear=explicitRequested.current;explicitRequested.current=false;setError(e=>clear||e==="offline"||e==="load"||e==="missing"||e==="denied"?null:e)}
    } catch(e) {
      if(scope.active()&&seq===epoch.current){const reason=e instanceof LiveServiceError?e.reason:"load";setError(reason);if(reason==="scope"||reason==="denied"||reason==="missing"){setCards([]);setLoaded(false)}}
    } finally {polling.current=false}
  },[scope])
  useEffect(()=>{
    mounted.current=true;revoked.current=false;setOnline(navigator.onLine);void refresh()
    const check=()=>{setOnline(navigator.onLine);if(navigator.onLine&&!document.hidden)void refresh();else if(!navigator.onLine)setError("offline")}
    const timer=setInterval(()=>{if(!document.hidden&&navigator.onLine)void refresh()},5000)
    window.addEventListener("online",check);window.addEventListener("offline",check);document.addEventListener("visibilitychange",check)
    // Session swap invalidates view immediately, before AuthContext's async hydration.
    const sub=getSupabaseBrowserClient().auth.onAuthStateChange((_event,session)=>{
      if(session?.user.id!==userId){revoked.current=true;epoch.current++;setCards([]);setLoaded(false);setError("scope")}
    }).data.subscription
    return ()=>{mounted.current=false;epoch.current++;sub.unsubscribe();clearInterval(timer);window.removeEventListener("online",check);window.removeEventListener("offline",check);document.removeEventListener("visibilitychange",check)}
  },[scope,refresh,userId])
  const mutate=useCallback(async(id:string,revision:number|null,cmd:ServiceCommand):Promise<LiveServiceCard|null>=>{
    if(writing.current||!scope.active())return null
    if(!navigator.onLine){setError("offline");return null}
    writing.current=true;epoch.current++;setSaving(true);setError(null)
    try {
      const card=await mutateLiveServiceCard(scope,id,revision,cmd)
      if(!scope.active())return null
      setCards(prev=>card.archivedAt?prev.filter(x=>x.id!==id):[card,...prev.filter(x=>x.id!==id)])
      setLoaded(true);return card
    }catch(e){if(scope.active())setError(e instanceof LiveServiceError?e.reason:"uncertain");return null}
    finally{writing.current=false;if(scope.active()){setSaving(false);void refresh()}}
  },[scope,refresh])
  return {cards,loaded,saving,error,online,refresh:()=>refresh(true),mutate}
}
