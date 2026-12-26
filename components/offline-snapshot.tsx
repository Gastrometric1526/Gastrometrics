"use client"

import {AdviceSignal,hasGuidanceFact,markGuidanceFact,GUIDANCE_CHANGED} from "@/lib/contextual-guidance/client"
import { useEffect,useState,useRef } from "react"
import { usePathname,useSearchParams } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { hasActiveMembership,useActiveMembership } from "@/lib/plan-access"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { setSnapshotScope,clearSnapshot,snapshotStatus,saveSnapshot,validateSnapshotEpoch,getSnapshotGeneration } from "@/public/offline-snapshot-store.mjs"

const copy={
  es:["Copia privada sin conexión","Guarda recetas y los módulos que incluye tu plan (inventario y menús) sin precios ni datos de clientes durante 24 horas. Solo lectura. Usa una frase secreta exclusiva de este dispositivo; no guardamos la frase.","Frase secreta (12 caracteres mínimo)","Repite la frase","Guardar copia cifrada","Borrar copia","La copia está lista hasta","No pudimos guardar la copia. Comprueba la conexión y las frases.","Al cambiar de cuenta o negocio o salir de sesión se borra la copia."],
  en:["Private offline copy","Save recipes and modules included in your plan (inventory and menus) without prices or customer details for 24 hours. Read-only. Use a secret phrase specific to this device; we never store it.","Secret phrase (12 characters minimum)","Repeat phrase","Save encrypted copy","Delete copy","Copy available until","Could not save the copy. Check connection and phrases.","Changing account or business or signing out deletes the copy."],
  da:["Privat offlinekopi","Gem opskrifter og moduler i dit abonnement (lager og menuer) uden priser eller kundedata i 24 timer. Skrivebeskyttet. Brug en hemmelig sætning til denne enhed; vi gemmer den aldrig.","Hemmelig sætning (mindst 12 tegn)","Gentag sætningen","Gem krypteret kopi","Slet kopi","Kopien er tilgængelig indtil","Kunne ikke gemme kopien. Tjek forbindelsen og sætningerne.","Skift af konto eller virksomhed eller log ud sletter kopien."],
  fr:["Copie hors ligne privée","Enregistrez les recettes et modules inclus dans votre forfait (stocks et menus) sans prix ni données clients pendant 24 heures. Lecture seule. Utilisez une phrase secrète propre à cet appareil, jamais enregistrée.","Phrase secrète (12 caractères minimum)","Répétez la phrase","Enregistrer la copie chiffrée","Supprimer la copie","Copie disponible jusqu’au","Impossible d’enregistrer la copie. Vérifiez la connexion et les phrases.","Changer de compte ou d’établissement, ou se déconnecter, supprime la copie."],
  pt:["Cópia privada offline","Guarde receitas e os módulos do seu plano (estoque e menus) sem preços ou dados de clientes por 24 horas. Somente leitura. Use uma frase secreta exclusiva deste dispositivo; nunca a guardamos.","Frase secreta (mínimo 12 caracteres)","Repita a frase","Guardar cópia criptografada","Apagar cópia","Cópia disponível até","Não foi possível guardar a cópia. Confira a conexão e as frases.","Trocar a conta ou negócio ou sair apaga a cópia."],
  zh:["私密离线副本","将食谱及套餐包含的模块（库存和菜单）保存24小时，不含价格或客户数据。只读。使用此设备专属的秘密短语，我们不会保存该短语。","秘密短语（至少12个字符）","重复短语","保存加密副本","删除副本","副本有效期至","无法保存副本。请检查网络和短语。","切换账户、业务或退出登录会删除副本。"],
} as const
const controls={
  es:["Renovar copia","Cancelar","Solo lectura · Hasta 24 h · Este dispositivo","Desactivar elimina solo la copia de este dispositivo, no tus datos en la nube."],
  en:["Renew copy","Cancel","Read-only · Up to 24 h · This device","Turning off deletes only this device's copy, not your data in the cloud."],
  da:["Forny kopi","Annuller","Skrivebeskyttet · Op til 24 t. · Denne enhed","Slår du fra, slettes kun kopien på denne enhed, ikke dine data i skyen."],
  fr:["Renouveler la copie","Annuler","Lecture seule · Jusqu’à 24 h · Cet appareil","La désactivation supprime uniquement la copie de cet appareil, pas vos données dans le cloud."],
  pt:["Renovar cópia","Cancelar","Somente leitura · Até 24 h · Este aparelho","Desativar apaga apenas a cópia deste aparelho, não os seus dados na nuvem."],
  zh:["续建副本","取消","只读 · 最长 24 小时 · 此设备","关闭只会删除此设备的副本，不会删除云端数据。"],
} as const
export const OFFLINE_SETTINGS_TARGET='[data-offline-settings-link]'
const url=(businessId:string,check=false)=>"/api/account/offline-snapshot?business="+encodeURIComponent(businessId)+(check?"&check=1":"")
/** The device copy is strictly scoped to the real owner and active business. */
function useAvailability(userId:string|undefined,businessId:string,enabled:boolean){
  const [allowed,setAllowed]=useState(false),[expires,setExpires]=useState<number|null>(null)
  useEffect(()=>{
    setAllowed(false);setExpires(null)
    if(!enabled||!userId||hasActiveMembership())return
    const controller=new AbortController()
    let serial=0
    const current=(n:number)=>!controller.signal.aborted&&n===serial&&!hasActiveMembership()
    const localStatus=async()=>{
      if(controller.signal.aborted)return
      try{
        const status=await snapshotStatus(businessId,userId)
        if(!controller.signal.aborted)setExpires(status?.expiresAt??null)
      }catch{}
    }
    const recheck=async()=>{
      const n=++serial
      if(navigator.onLine===false||!current(n))return
      try{
        const generation=await setSnapshotScope(userId,businessId)
        if(!current(n))return
        const r=await fetch(url(businessId,true),{cache:"no-store",signal:controller.signal})
        if(!current(n))return
        if(!r.ok){
          if(r.status===401||r.status===403){await clearSnapshot(userId,businessId,generation);if(current(n)){setAllowed(false);setExpires(null)}}
          return
        }
        const data=await r.json()
        if(data.userId!==userId||data.businessId!==businessId||!current(n))return
        await validateSnapshotEpoch(userId,businessId,data.epoch,generation)
        const status=await snapshotStatus(businessId,userId)
        const active=await getSnapshotGeneration(userId,businessId)
        if(current(n)&&active){setExpires(status?.expiresAt??null);setAllowed(true)}
      }catch{}
    }
    void recheck()
    window.addEventListener("planChanged",recheck);window.addEventListener("online",recheck);window.addEventListener("focus",recheck)
    window.addEventListener("gm:offline-snapshot-changed",localStatus)
    // Only check local expiry/device changes; never refresh a private copy automatically.
    const interval=setInterval(()=>void localStatus(),10_000)
    return()=>{controller.abort();clearInterval(interval);window.removeEventListener("planChanged",recheck);window.removeEventListener("online",recheck);window.removeEventListener("focus",recheck);window.removeEventListener("gm:offline-snapshot-changed",localStatus)}
  },[userId,businessId,enabled])
  return {allowed,expires,setExpires}
}
function deviceChanged(){window.dispatchEvent(new Event("gm:offline-snapshot-changed"))}

/** No Dashboard card: passive eligible cue through the existing optional Help system. */
export function OfflineSnapshotAdviceSignal({businessId}:{businessId:string}){
  const {user,authChecked}=useAuth()
  const {active}=useActiveMembership()
  const {allowed,expires}=useAvailability(user?.id,businessId,authChecked&&!active)
  const [seen,setSeen]=useState(false)
  useEffect(()=>{
    const refresh=()=>setSeen(hasGuidanceFact(user?.id,businessId,"offline-copy-opened"))
    refresh()
    window.addEventListener(GUIDANCE_CHANGED,refresh);window.addEventListener("storage",refresh)
    return()=>{window.removeEventListener(GUIDANCE_CHANGED,refresh);window.removeEventListener("storage",refresh)}
  },[user?.id,businessId])
  return <AdviceSignal id="cuenta-07" when={allowed&&!active&&!expires&&!seen} selector={OFFLINE_SETTINGS_TARGET}/>
}

export function OfflineSnapshotSettings({businessId}:{businessId:string}){
  const {user,authChecked}=useAuth()
  const {active}=useActiveMembership()
  if(!authChecked||!user?.id||active)return null
  return <OfflineSnapshotSwitch key={JSON.stringify([user.id,businessId])} userId={user.id} businessId={businessId}/>
}

function OfflineSnapshotSwitch({userId,businessId}:{userId:string;businessId:string}){
  const {language}=useLanguage()
  const t=copy[language]??copy.en,c=controls[language]??controls.en
  const {allowed,expires,setExpires}=useAvailability(userId,businessId,true)
  const [busy,setBusy]=useState(false),[open,setOpen]=useState(false)
  const [phrase,setPhrase]=useState(""),[again,setAgain]=useState(""),[error,setError]=useState(false)
  const alive=useRef(false)
  const operations=useRef<AbortController|null>(null)
  const expiry=expires!==null&&expires>Date.now()?expires:null
  useEffect(()=>{
    alive.current=true
    return()=>{alive.current=false;operations.current?.abort()}
  },[])
  useEffect(()=>{
    if(allowed)return
    operations.current?.abort()
    setPhrase("");setAgain("");setOpen(false);setBusy(false);setError(false)
  },[allowed])
  useEffect(()=>{
    if(!expiry)return
    const timer=setTimeout(()=>setExpires(null),Math.max(0,expiry-Date.now()))
    return()=>clearTimeout(timer)
  },[expiry,setExpires])
  if(!allowed)return null

  const resetForm=()=>{setPhrase("");setAgain("");setOpen(false)}
  const activate=()=>{
    markGuidanceFact(userId,businessId,"offline-copy-opened")
    setError(false);setOpen(true)
  }
  const save=async()=>{
    if(busy)return
    if(phrase.length<12||phrase!==again||navigator.onLine===false||hasActiveMembership()){setError(true);return}
    const controller=new AbortController()
    operations.current=controller
    const current=()=>alive.current&&!controller.signal.aborted&&!hasActiveMembership()
    setError(false);setBusy(true)
    try{
      const beforeCheck=await getSnapshotGeneration(userId,businessId)
      if(!beforeCheck||!current())throw Error()
      const check=await fetch(url(businessId,true),{cache:"no-store",signal:controller.signal})
      if(!check.ok||!current())throw Error()
      const auth=await check.json()
      if(auth.userId!==userId||auth.businessId!==businessId||!current())throw Error()
      await validateSnapshotEpoch(userId,businessId,auth.epoch,beforeCheck)
      const generation=await getSnapshotGeneration(userId,businessId)
      if(!generation||!current())throw Error()
      const r=await fetch(url(businessId),{cache:"no-store",signal:controller.signal})
      if(!r.ok||!current())throw Error()
      const snapshot=await r.json()
      if(snapshot.userId!==userId||snapshot.businessId!==businessId||snapshot.epoch!==auth.epoch||!current())throw Error()
      await saveSnapshot(snapshot,phrase,generation)
      if(current()){setExpires(snapshot.expiresAt);resetForm();deviceChanged()}
    }catch{if(current())setError(true)}
    finally{if(alive.current&&operations.current===controller){setPhrase("");setAgain("");setBusy(false);operations.current=null}}
  }
  const disable=async()=>{
    if(busy)return
    setBusy(true);setError(false)
    try{
      const generation=await getSnapshotGeneration(userId,businessId)
      if(!generation||!alive.current||hasActiveMembership())throw Error()
      if(!await clearSnapshot(userId,businessId,generation))throw Error()
      if(alive.current){setExpires(null);resetForm();deviceChanged()}
    }catch{if(alive.current)setError(true)}
    finally{if(alive.current)setBusy(false)}
  }
  return <section className="space-y-2 border-b border-border pb-4 text-sm" data-testid="offline-snapshot-settings">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="font-semibold">{t[0]}</h3>
        <p className="text-xs text-muted-foreground">{c[2]}</p>
      </div>
      <Switch data-testid="offline-snapshot-switch" aria-label={t[0]} checked={expiry!==null} disabled={busy} onCheckedChange={next=>next?activate():void disable()}/>
    </div>
    {expiry!==null&&<div className="space-y-1">
      <div className="flex justify-between items-center flex-wrap gap-2"><span className="text-xs text-muted-foreground">{t[6]} {new Date(expiry).toLocaleString(language)}</span>
        {!open&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={activate}>{c[0]}</Button>}
      </div>
      <p className="text-xs text-muted-foreground">{c[3]}</p>
    </div>}
    {open&&<div className="rounded-md border border-border p-3 space-y-3">
      <p className="text-muted-foreground">{t[1]}</p><p className="text-xs text-muted-foreground">{t[8]}</p>
      <Input type="password" autoComplete="new-password" value={phrase} onChange={e=>setPhrase(e.target.value)} aria-label={t[2]} placeholder={t[2]} disabled={busy}/>
      <Input type="password" autoComplete="new-password" value={again} onChange={e=>setAgain(e.target.value)} aria-label={t[3]} placeholder={t[3]} disabled={busy}/>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>{resetForm();setError(false)}}>{c[1]}</Button>
        <Button type="button" size="sm" disabled={busy||phrase.length<12||phrase!==again} onClick={()=>void save()}>{t[4]}</Button>
      </div>
    </div>}
    {error&&<p role="alert" className="text-destructive">{t[7]}</p>}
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
        if(cancelled||navigator.onLine===false||event?.type!=="planChanged"&&!await snapshotStatus(businessId,user.id))return
        const response=await fetch(url(businessId,true),{cache:"no-store"})
        if(cancelled)return
        if(response.status===401||response.status===403){await clearSnapshot(user.id,businessId,generation);return}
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
