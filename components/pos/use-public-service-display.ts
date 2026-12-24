"use client"
import { useEffect, useRef, useState } from "react"
import { publicServiceProgress, type LiveServiceCard } from "@/lib/live-service"

export function usePublicServiceDisplay(card: LiveServiceCard|null, language: string) {
  const [channelId,setChannelId]=useState<string|null>(null)
  const latest=useRef(card);latest.current=card
  const available=typeof window!=="undefined"&&typeof BroadcastChannel!=="undefined"&&typeof crypto.randomUUID==="function"
  function open(){
    if(!available||!card)return
    const key=crypto.randomUUID();setChannelId(key)
    // Only the random fragment and interface locale are passed; no account or card id.
    window.open(`/service-display.html#${key}:${language}`,"_blank","noopener,noreferrer")
  }
  useEffect(()=>{
    if(!channelId)return
    const channel=new BroadcastChannel(`gm-service-public-${channelId}`)
    const broadcast=()=>channel.postMessage(publicServiceProgress(latest.current))
    channel.onmessage=({data})=>{if(data&&data.request===true)broadcast()}
    broadcast();const timer=setInterval(broadcast,1500)
    return ()=>{clearInterval(timer);channel.postMessage(publicServiceProgress(null));channel.close()}
  },[channelId])
  return {available,active:!!channelId,open,close:()=>setChannelId(null)}
}
