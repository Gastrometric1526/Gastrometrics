"use client"

import {AdviceSignal,hasGuidanceFact,markGuidanceFact} from "@/lib/contextual-guidance/client"
import { useEffect,useState,useRef } from "react"
import { usePathname,useSearchParams } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { setSnapshotScope,clearSnapshot,snapshotStatus,saveSnapshot,validateSnapshotEpoch } from "@/public/offline-snapshot-store.mjs"

const copy={
  es:["Copia privada sin conexión","Guarda recetas y los módulos que incluye tu plan (inventario y menús) sin precios ni datos de clientes durante 24 horas. Solo lectura. Usa una frase secreta exclusiva de este dispositivo; no guardamos la frase.","Frase secreta (12 caracteres mínimo)","Repite la frase","Guardar copia cifrada","Borrar copia","La copia está lista hasta","No pudimos guardar la copia. Comprueba la conexión y las frases.","Al cambiar de cuenta o negocio o salir de sesión se borra la copia."],
  en:["Private offline copy","Save recipes and modules included in your plan (inventory and menus) without prices or customer details for 24 hours. Read-only. Use a secret phrase specific to this device; we never store it.","Secret phrase (12 characters minimum)","Repeat phrase","Save encrypted copy","Delete copy","Copy available until","Could not save the copy. Check connection and phrases.","Changing account or business or signing out deletes the copy."],
  da:["Privat offlinekopi","Gem opskrifter og moduler i dit abonnement (lager og menuer) uden priser eller kundedata i 24 timer. Skrivebeskyttet. Brug en hemmelig sætning til denne enhed; vi gemmer den aldrig.","Hemmelig sætning (mindst 12 tegn)","Gentag sætningen","Gem krypteret kopi","Slet kopi","Kopien er tilgængelig indtil","Kunne ikke gemme kopien. Tjek forbindelsen og sætningerne.","Skift af konto eller virksomhed eller log ud sletter kopien."],
  fr:["Copie hors ligne privée","Enregistrez les recettes et modules inclus dans votre forfait (stocks et menus) sans prix ni données clients pendant 24 heures. Lecture seule. Utilisez une phrase secrète propre à cet appareil, jamais enregistrée.","Phrase secrète (12 caractères minimum)","Répétez la phrase","Enregistrer la copie chiffrée","Supprimer la copie","Copie disponible jusqu’au","Impossible d’enregistrer la copie. Vérifiez la connexion et les phrases.","Changer de compte ou d’établissement, ou se déconnecter, supprime la copie."],
  pt:["Cópia privada offline","Guarde receitas e os módulos do seu plano (estoque e menus) sem preços ou dados de clientes por 24 horas. Somente leitura. Use uma frase secreta exclusiva deste dispositivo; nunca a guardamos.","Frase secreta (mínimo 12 caracteres)","Repita a frase","Guardar cópia criptografada","Apagar cópia","Cópia disponível até","Não foi possível guardar a cópia. Confira a conexão e as frases.","Trocar a conta ou negócio ou sair apaga a cópia."],
  zh:["私密离线副本","将食谱及套餐包含的模块（库存和菜单）保存24小时，不含价格或客户数据。只读。使用此设备专属的秘密短语，我们不会保存该短语。","秘密短语（至少12个字符）","重复短语","保存加密副本","删除副本","副本有效期至","无法保存副本。请检查网络和短语。","切换账户、业务或退出登录会删除副本。"],
} as const
const url=(businessId:string,check=false)=>"/api/account/offline-snapshot?business="+encodeURIComponent(businessId)+(check?"&check=1":"")
/** This component is shown only after the server confirms the exact owner. */
export function OfflineSnapshotCard({businessId}:{businessId:string}){
  const {user}=useAuth(),{language}=useLanguage()
  const t=copy[language]??copy.en
  const [allowed,setAllowed]=useState(false),[busy,setBusy]=useState(false),[open,setOpen]=useState(false)
  const [phrase,setPhrase]=useState(""),[again,setAgain]=useState(""),[error,setError]=useState(false)
  const [expires,setExpires]=useState<number|null>(null)
  const alive=useRef(false)
  useEffect(()=>{
    alive.current=true;setAllowed(false);setPhrase("");setAgain("");setOpen(false);setExpires(null)
    const controller=new AbortController()
    const recheck=async()=>{
      if(!user?.id||navigator.onLine===false||controller.signal.aborted)return
      try{
        const generation=await setSnapshotScope(user.id,businessId)
        const r=await fetch(url(businessId,true),{cache:"no-store",signal:controller.signal})
        if(!r.ok||controller.signal.aborted){
          if(!controller.signal.aborted&&(r.status===401||r.status===403)){setAllowed(false);setExpires(null)}
          return
        }
        const data=await r.json()
        if(data.userId!==user.id||data.businessId!==businessId||controller.signal.aborted)return
        await validateSnapshotEpoch(user.id,businessId,data.epoch,generation)
        const status=await snapshotStatus(businessId)
        if(!controller.signal.aborted){setExpires(status?.expiresAt??null);setAllowed(true)}
      }catch{}
    }
    void recheck()
    window.addEventListener("planChanged",recheck);window.addEventListener("focus",recheck)
    return()=>{alive.current=false;controller.abort();window.removeEventListener("planChanged",recheck);window.removeEventListener("focus",recheck)}
  },[user?.id,businessId])
  if(!allowed||!user)return null
  const save=async()=>{
    setError(false);setBusy(true)
    try{
      if(phrase.length<12||phrase!==again||navigator.onLine===false)throw Error()
      const beforeCheck=await setSnapshotScope(user.id,businessId)
      const check=await fetch(url(businessId,true),{cache:"no-store"})
      if(!check.ok)throw Error()
      const auth=await check.json()
      if(auth.userId!==user.id||auth.businessId!==businessId||!alive.current)throw Error()
      await validateSnapshotEpoch(user.id,businessId,auth.epoch,beforeCheck)
      const generation=await setSnapshotScope(user.id,businessId)
      const r=await fetch(url(businessId),{cache:"no-store"})
      if(!r.ok)throw Error()
      const snapshot=await r.json()
      if(snapshot.userId!==user.id||snapshot.businessId!==businessId||!alive.current)throw Error()
      await saveSnapshot(snapshot,phrase,generation)
      if(alive.current){setExpires(snapshot.expiresAt);setOpen(false)}
    }catch{if(alive.current)setError(true)}
    finally{if(alive.current){setPhrase("");setAgain("");setBusy(false)}}
  }
  return <section className="rounded-lg border border-border p-3 text-sm bg-card" data-testid="offline-snapshot-card">
    <AdviceSignal id="cuenta-07" when={allowed&&!expires&&!open&&!busy&&!hasGuidanceFact(user.id,businessId,"offline-copy-opened")} selector='[data-testid="offline-snapshot-card"]'/>
    <div className="flex items-center justify-between flex-wrap gap-2"><strong>{t[0]}</strong><Button size="sm" variant="outline" aria-label={t[4]} aria-expanded={open} onClick={()=>{if(!open)markGuidanceFact(user.id,businessId,"offline-copy-opened");setOpen(!open)}}>{open?"−":"+"}</Button></div>
    {expires&&<div className="flex items-center justify-between gap-2 mt-2"><span>{t[6]} {new Date(expires).toLocaleString(language)}</span><Button variant="ghost" size="sm" onClick={()=>void clearSnapshot().then(()=>setExpires(null)).catch(()=>setError(true))}>{t[5]}</Button></div>}
    {open&&<div className="space-y-2 mt-2"><p className="text-muted-foreground">{t[1]}</p><p className="text-xs text-muted-foreground">{t[8]}</p>
      <Input type="password" autoComplete="new-password" value={phrase} onChange={e=>setPhrase(e.target.value)} aria-label={t[2]} placeholder={t[2]}/>
      <Input type="password" autoComplete="new-password" value={again} onChange={e=>setAgain(e.target.value)} aria-label={t[3]} placeholder={t[3]}/>
      <Button size="sm" disabled={busy||phrase.length<12||phrase!==again} onClick={()=>void save()}>{t[4]}</Button></div>}
    {error&&<p role="alert" className="mt-2 text-destructive">{t[7]}</p>}
  </section>
}

/** Global account/scope guard. A signed-in team member's named business will never
 * get a snapshot. Recheck recovery epoch on visibility/online, and periodically. */
export function OfflineSnapshotScopeGuard(){
  const {user,authChecked}=useAuth()
  const pathname=usePathname(),search=useSearchParams()
  const isModule=/^\/(dashboard|business|negocios|ingredientes|ficha-tecnica|mis-recetas|menus|inventario|mep|estadisticas|ventas|salon|facturas|equipo|ordenes-compra|menu-y-compras|procesar-ordenes|mi-plan|invita|herramientas|bienvenida|completar-perfil|invita)(\/|$)/.test(pathname)
  const businessId=pathname.startsWith("/business/")?pathname.split("/")[2]:search.get("business")||"main"
  useEffect(()=>{
    if(!authChecked)return
    if(!user?.id){void setSnapshotScope(null,null).catch(()=>{});return}
    if(!isModule)return
    let cancelled=false
    const check=async(event?:Event)=>{
      if(cancelled)return
      try{
        const generation=await setSnapshotScope(user.id,businessId)
        if(cancelled||navigator.onLine===false||event?.type!=="planChanged"&&!await snapshotStatus(businessId))return
        const response=await fetch(url(businessId,true),{cache:"no-store"})
        if(cancelled)return
        if(response.status===401||response.status===403){await clearSnapshot();return}
        if(response.ok){
          const data=await response.json()
          if(!cancelled&&data.userId===user.id&&data.businessId===businessId)await validateSnapshotEpoch(user.id,businessId,data.epoch,generation)
        }
      }catch{}
    }
    void check()
    window.addEventListener("online",check);window.addEventListener("focus",check);window.addEventListener("planChanged",check)
    const interval=setInterval(()=>{if(document.visibilityState==="visible")void check()},30000)
    return()=>{cancelled=true;clearInterval(interval);window.removeEventListener("online",check);window.removeEventListener("focus",check);window.removeEventListener("planChanged",check)}
  },[authChecked,user?.id,isModule,businessId])
  return null
}
