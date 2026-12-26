"use client"

import {useEffect,useMemo,useRef,useState} from "react"
import {usePathname} from "next/navigation"
import {ChevronDown,Lightbulb,X,Compass,BookOpen} from "lucide-react"
import {useAuth} from "@/contexts/auth-context"
import {useLanguage} from "@/contexts/language-context"
import {posQuietGuides} from "@/lib/contextual-guidance/pos-proof"
import {verifyPosIdle} from "@/lib/contextual-guidance/pos-idle"
import {hasActiveMembership,hasFeatureAccess,hasPart,hasPdfAccess,useCurrentPlanSlug,getMaxBusinesses} from "@/lib/plan-access"
import {GUIDES,GUIDE_BY_ID,guideAllowed,guideManual,guideOrder,groupFor,minimumGuidePlan,lockedFeatures,type Guide,type GuideAccess} from "@/lib/contextual-guidance/catalog"
import {guideCopy} from "@/lib/contextual-guidance/copy"
import {useCandidates,currentScope,screenQuiet,visibleGuideTarget,changeGuidance,readLocalGuidance,saveLocalGuidance,GUIDANCE_CHANGED,useGuidanceCandidate,hasGuidanceFact} from "@/lib/contextual-guidance/client"
import {canPresent,initialGuidance,parseGuidance,preferenceChanged,GUIDE_STATE_KEY,DAY,type Preference,type GuidanceState} from "@/lib/contextual-guidance/engine"
import {loadInviteState,saveInviteState,touchOff} from "@/lib/invite-store"
import {loadAskState} from "@/lib/feedback/ask-store"
import {referralInviteDue} from "@/lib/feedback/ask-rules"
import {countOwnRecipesAllBusinesses} from "@/lib/storage/recipes"
import {getBusinessById} from "@/lib/storage/businesses"
import {canEditPdfBranding} from "@/lib/pdf/pdf-branding"
import {hintsOff,hintSeen} from "@/lib/hints"
import {journeyControlsTours,readJourney} from "@/lib/journey"
import {readOnboardingActive} from "@/lib/onboarding"
import {claimAttention,attentionClosed} from "@/lib/attention"
import {normalizeText,type HelpEntry} from "@/lib/support/core"
import {useRouter} from "next/navigation"
import {REFERRAL_TOUR_HREF} from "@/components/feedback/referral-invite-dialog"
import {legacyHintGuide} from "@/lib/contextual-guidance/catalog"
import {Button} from "@/components/ui/button"
import {PageTour} from "@/components/page-tour"

export function currentGuideAccess(admin=false):GuideAccess {
  return {feature:hasFeatureAccess,part:hasPart,pdf:hasPdfAccess,member:hasActiveMembership(),admin,branding:canEditPdfBranding(currentScope()),businessCreation:getMaxBusinesses()>0}
}
function readableState(userId:string,remote:unknown,legacyOff:boolean):GuidanceState {
 const r=initialGuidance(remote,legacyOff),local=readLocalGuidance(userId)
 if(!local)return r
 const l=parseGuidance(local),newer=l.at>r.at?l:r
 return {...newer,shown:{...l.shown,...r.shown},recent:[...new Set([...r.recent,...l.recent])].sort((a,b)=>a-b).slice(-8)}
}
type Selected={id:string;shownAt:number;userId:string;scope:string;path:string;selector:string|null;title:string;body:string}

/** One owner-controlled suggestion; we never display based on merely opening a
 * route, unknown permission, stale owner or a failed shared reservation. */
export function useContextualGuide({hidden,open,unread,ready,chapters}:{hidden:boolean;open:boolean;unread:number;ready:boolean;chapters:readonly string[]}) {
 const {user,userProfile,authChecked}=useAuth()
 const pathname=usePathname()??"", scope=currentScope()
 const {language}=useLanguage(), candidates=useCandidates()
 const plan=useCurrentPlanSlug()
 const [selected,setSelected]=useState<Selected|null>(null)
 const [pulse,setPulse]=useState(0)
 const [referral,setReferral]=useState(false)
 const [prefSync,setPrefSync]=useState<{pending:boolean;failed:Preference|null}>({pending:false,failed:null})
 const prefPending=useRef(false)
 const current=useRef({userId:user?.id,scope,pathname,hidden,open,unread,ready});current.current={userId:user?.id,scope,pathname,hidden,open,unread,ready}
 const tried=useRef(new Set<string>())
 const inFlight=useRef(false)
 const selectedRef=useRef(selected);selectedRef.current=selected
 const selectionKey=selected?selected.id+":"+selected.shownAt:""
 const localState=useMemo(()=>{
   if(!user?.id)return initialGuidance(null,false)
   return readableState(user.id,user.user_metadata?.[GUIDE_STATE_KEY],loadInviteState(user.id,user.user_metadata?.gm_invites_off).allOff)
 // pulse refreshes account-local prefs and cross-tab storage.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[user?.id,user?.user_metadata,pulse])
 const preference=localState.preference
 const liveEligibility=useRef({candidates,preference});liveEligibility.current={candidates,preference}
 const selectedBusiness=scope!=="main"?getBusinessById(scope):null
 const profile=selectedBusiness?.type||userProfile?.businessType
 useEffect(()=>{
   const change=()=>setPulse(p=>p+1)
   window.addEventListener(GUIDANCE_CHANGED,change);window.addEventListener("storage",change);window.addEventListener("planChanged",change)
   const timer=setInterval(change,15_000)
   return()=>{clearInterval(timer);window.removeEventListener(GUIDANCE_CHANGED,change);window.removeEventListener("storage",change);window.removeEventListener("planChanged",change)}
 },[])
 useEffect(()=>{tried.current.clear()},[user?.id,scope,pathname])
 useEffect(()=>{
   setReferral(false)
   if(!authChecked||!user?.id||hidden||pathname!=="/dashboard"||hasActiveMembership()||preference!=="auto")return
   let alive=true
   // Reuse the pre-existing rules, without loading all the user's modules. The
   // server claim independently checks the own-account 3-hour presence threshold.
   const run=async()=>{
    const invite=loadInviteState(user.id,user.user_metadata?.gm_invites_off),ask=loadAskState(user.id)
    if(invite.allOff||invite.off.includes("referidos")||(invite.counts.referral??0)>=3)return
    if(invite.shown.referral&&Date.now()-invite.shown.referral<30*DAY)return
    if(!referralInviteDue(ask,{now:Date.now(),activeDays:3,recipeCount:null,planExpiringSoon:false,onboardingDone:true,activeSeconds:10800}))return
    const actual=await countOwnRecipesAllBusinesses(user.id).catch(()=>null)
    if(alive&&actual!==null&&actual>0)setReferral(true)
   }
   const timer=setTimeout(()=>void run(),120_000)
   return()=>{alive=false;clearTimeout(timer)}
 },[authChecked,user?.id,pathname,hidden,preference])
 useGuidanceCandidate("invita-01",referral,null)
 const access=currentGuideAccess()
 const busyPath=/^\/(salon|ficha-tecnica|bienvenida|mi-plan|completar-perfil)(\/|$)/.test(pathname)
 const clear=async(result:"opened"|"dismissed",specific?:Selected)=>{
   const s=specific??selectedRef.current
   if(!s)return
   selectedRef.current=null
   setSelected(null)
   attentionClosed(result==="dismissed")
   if(current.current.userId===s.userId){
    void changeGuidance(s.userId,{op:"finish",id:s.id,shownAt:s.shownAt,result})
   }
 }
 useEffect(()=>{
   const s=selectedRef.current
   if(s&&(s.userId!==user?.id||s.scope!==scope||s.path!==pathname||hidden||open||unread>0||preference!=="auto"||!guideAllowed(GUIDE_BY_ID.get(s.id)!,currentGuideAccess())||!screenQuiet()||busyPath))void clear("dismissed",s)
 },[user?.id,scope,pathname,hidden,open,unread,preference,pulse,plan,busyPath])
 useEffect(()=>{
   if(!selectionKey)return
   const timeout=setTimeout(()=>void clear("dismissed"),60_000)
   const check=()=>{if(!screenQuiet()||current.current.open||current.current.unread>0)void clear("dismissed")}
   const observer=new MutationObserver(check);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["data-state","aria-hidden","inert"]})
   window.addEventListener("offline",check);document.addEventListener("visibilitychange",check);document.addEventListener("focusin",check)
   return()=>{clearTimeout(timeout);observer.disconnect();window.removeEventListener("offline",check);document.removeEventListener("visibilitychange",check);document.removeEventListener("focusin",check)}
 },[selectionKey])
 useEffect(()=>{
   if(!authChecked||!user?.id||!userProfile||userProfile.id!==user.id||!plan||hidden||open||!ready||unread>0||selectedRef.current||inFlight.current||busyPath||preference!=="auto")return
   if((hintsOff()&&localState.at===0)||readOnboardingActive()||journeyControlsTours(readJourney())||!screenQuiet())return
   const legacy=loadInviteState(user.id,user.user_metadata?.gm_invites_off)
   if(legacy.allOff||legacy.lastShownAt&&Date.now()-legacy.lastShownAt<7*DAY)return
   const access=currentGuideAccess()
   const now=Date.now(),valid=candidates.filter(c=>{
     const g=GUIDE_BY_ID.get(c.id)
     if(!g||hasGuidanceFact(user.id,scope,"guide-opened:"+g.id)||c.userId!==user.id||c.path!==pathname||c.scope!==scope||now-c.since<120_000||tried.current.has(c.id)||legacy.off.includes(groupFor(g))||!guideAllowed(g,access)||!canPresent(localState,c.id,now,userProfile.createdAt))return false
     if(Object.entries(legacyHintGuide).some(([old,id])=>id===c.id&&hintSeen(old)))return false
     return c.selector?!!visibleGuideTarget(c.selector):g.mode==="referral"
   })
   const priority=(id:string)=>["menus-04","inventario-11","inventario-12","ingredientes-06"].includes(id)?0:1
   const order=guideOrder(valid.map(c=>GUIDE_BY_ID.get(c.id)!).sort((a,b)=>priority(a.id)-priority(b.id)),profile,chapters)
   const c=valid.find(x=>x.id===order[0]?.id);if(!c)return
   const g=GUIDE_BY_ID.get(c.id)!,copy=guideCopy(g,language,undefined,c.title&&c.body?{title:c.title,body:c.body}:undefined)
   if(!copy)return
   // Check the shared attention lane BEFORE the expensive reservation; only
   // claim if the browser remained safe and the same user/scope/route is live.
   // Never query or reserve a POS tip in service. The real prior ticket proof
   // comes from the scoped sales workspace; recheck current outstanding orders
   // immediately before reserving, and fail closed on any uncertain read.
   inFlight.current=true
   const controller=new AbortController()
   const proceed=async()=>{
     if(posQuietGuides.has(c.id)){tried.current.add(c.id);if(!await verifyPosIdle(c.userId,c.scope))return}
     const before=current.current
     if(before.userId!==c.userId||before.scope!==c.scope||before.pathname!==c.path||before.hidden||before.open||before.unread>0||!screenQuiet()||liveEligibility.current.preference!=="auto"||!liveEligibility.current.candidates.some(x=>x.id===c.id&&x.scope===c.scope&&x.userId===c.userId&&x.path===c.path&&x.selector===c.selector)||!guideAllowed(g,currentGuideAccess()))return
     if(claimAttention("tip")!=="granted")return
     tried.current.add(c.id)
     const result=await changeGuidance(c.userId,{op:"claim",id:c.id},controller.signal)
     const cur=current.current
     if(!result.ok||!result.shownAt||liveEligibility.current.preference!=="auto"||!liveEligibility.current.candidates.some(x=>x.id===c.id&&x.scope===c.scope&&x.userId===c.userId&&x.path===c.path&&x.selector===c.selector)||cur.userId!==c.userId||cur.scope!==c.scope||cur.pathname!==c.path||cur.hidden||cur.open||cur.unread>0||!screenQuiet()||!guideAllowed(g,currentGuideAccess())||c.selector&&!visibleGuideTarget(c.selector))return
     const s={id:c.id,shownAt:result.shownAt,userId:c.userId,scope:c.scope,path:c.path,selector:c.selector,...copy}
     selectedRef.current=s;setSelected(s)
   }
   void proceed().finally(()=>{inFlight.current=false})
   // Do not cancel a committed reservation based on a harmless pulse; scope/account is rechecked.
 },[authChecked,user?.id,userProfile,plan,hidden,open,ready,unread,preference,busyPath,pulse,candidates,pathname,scope,language,chapters,localState])
 const renderSelected=selected&&selected.userId===user?.id&&selected.scope===scope&&selected.path===pathname&&!hidden&&!open&&!unread&&!busyPath&&preference==="auto"&&guideAllowed(GUIDE_BY_ID.get(selected.id)!,access)?selected:null
 const setPreference=async(p:Preference)=>{
  if(!user?.id||prefPending.current)return
  const id=user.id;prefPending.current=true;setPrefSync({pending:true,failed:null})
  if(p!=="auto")saveLocalGuidance(id,preferenceChanged(localState,p,Date.now()))
  const r=await changeGuidance(id,{op:"settings",preference:p})
  prefPending.current=false
  if(current.current.userId!==id)return
  if(r.ok){const old=loadInviteState(id,user.user_metadata?.gm_invites_off);saveInviteState(id,touchOff({...old,allOff:p!=="auto"}));setPulse(x=>x+1)}
  setPrefSync({pending:false,failed:r.ok?null:p})
 }
 return {selected:renderSelected,preference,setPreference,prefSync,clear,access,business:profile,guideState:localState}
}
export function GuidanceTip({selected,onOpen,onClose}:{selected:Selected;onOpen:()=>void;onClose:()=>void}) {
 const {t}=useLanguage()
 const [expanded,setExpanded]=useState(false)
 return <aside data-testid="contextual-tip" className="fixed right-3 z-40 bottom-[calc(7.85rem+env(safe-area-inset-bottom))] md:bottom-[4.85rem] md:right-5 max-w-[calc(100vw-1.5rem)] w-auto md:w-[272px] print:hidden">
   <div className="rounded-xl border border-border bg-card shadow-sm text-card-foreground">
    <div className="flex items-center justify-between gap-2 px-3 py-1.5 md:pt-2">
     <span className="hidden md:flex gap-1.5 items-center text-xs font-medium text-muted-foreground"><Lightbulb className="h-4 w-4 text-primary shrink-0"/>{t("guidance_label")}</span>
     <button type="button" className="flex md:hidden gap-1.5 items-center text-xs font-medium text-muted-foreground min-h-9" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded}><Lightbulb className="h-4 w-4 text-primary shrink-0"/>{t("guidance_label")}<ChevronDown className="h-3 w-3"/></button>
     <button type="button" aria-label={t("guidance_not_now")} onClick={onClose} className="flex h-9 w-9 rounded-full items-center justify-center hover:bg-muted"><X className="h-4 w-4"/></button>
    </div>
    <div className={("px-3 pb-3 max-w-[270px] ")+(expanded?"block":"hidden md:block")}>
     <p className="text-sm font-semibold leading-snug">{selected.title}</p>
     <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{selected.body}</p>
     <div className="pt-2 flex justify-between gap-2 flex-wrap">
      <button type="button" className="text-xs font-semibold text-primary min-h-8 text-left" onClick={onOpen}>{selected.id==="invita-01"?t("guidance_referral"):t("guidance_tutorial")} →</button>
      <button type="button" className="text-xs text-muted-foreground min-h-8" onClick={onClose}>{t("guidance_not_now")}</button>
     </div>
    </div>
   </div>
 </aside>
}
import {focalRoute} from "@/lib/contextual-guidance/focal"
export {focalFor,focalRoute} from "@/lib/contextual-guidance/focal"
export function FocalGuide({guide,title,body,selector,onClose}:{guide:Guide;title:string;body:string;selector:string;onClose:()=>void}) {
 const {t}=useLanguage()
 return <PageTour key={guide.id} sectionOnly asked storageKey={"guidance-section:"+guide.id} steps={[{id:guide.id,title,description:body,selector}]} finishLabel={t("tour_done_default")} onClose={onClose}/>
}
export function GuideCatalogue({index,chapters,profile,access,focused,onSelect,preference,onPreference,prefSync,path,query=""}:{index:HelpEntry[]|null;chapters:string[];profile?:string;access:GuideAccess;focused:string|null;onSelect:(guide:Guide,onScreen?:boolean)=>void;preference:Preference;onPreference:(p:Preference)=>void;prefSync?:{pending:boolean;failed:Preference|null};path:string;query?:string}) {
 const {language,t}=useLanguage(),router=useRouter()
 const [expanded,setExpanded]=useState(false),[group,setGroup]=useState<string|null>(null)
 const items=guideOrder(GUIDES.filter(g=>g.chapter!=="admin"&&(access.member?guideAllowed(g,access):g.chapter!=="invitado")),profile,chapters)
 const term=normalizeText(query).trim(), searching=term.length>=(language==="zh"?2:3)
 const visible=searching?items.filter(g=>{
  const manual=index?guideManual(g,language,index):undefined,copy=guideCopy(g,language,manual)
  return normalizeText([g.sections[language],copy?.title,copy?.body,manual?.text].filter(Boolean).join(" ")).includes(term)
 }):items
 const groupNames=[...new Set(visible.map(g=>g.chapter))]
 const chosen=focused?GUIDE_BY_ID.get(focused):undefined
 const entry=chosen&&index?guideManual(chosen,language,index):undefined
 const cp=chosen?guideCopy(chosen,language,entry):undefined
 const sectionTitle=(g:Guide)=>g.sections[language]??guideCopy(g,language,index?guideManual(g,language,index):undefined)?.title??g.sections[language]??g.title
 const locked=(g:Guide)=>{
  if(guideAllowed(g,access))return null
  const p=access.member||(!lockedFeatures(g,access).length&&g.id!=="extra-07"&&g.id!=="cuenta-03")?null:minimumGuidePlan(g)
  return p?t("guidance_locked_plan").replace("{plan}",p):t("guidance_restricted")
 }
 const currentGroupTitle=(ch:string)=>index?.find(e=>e.chapterId===ch)?.chapter??items.find(g=>g.chapter===ch)?.sections[language]??ch
 return <section data-testid="guidance-catalog" className="space-y-2 rounded-lg border border-border bg-card p-3">
   {chosen&&chosen.chapter!=="admin"&&cp&&guideAllowed(chosen,access)&&<div data-testid="guidance-focused" className="space-y-2 rounded-lg border border-primary/30 bg-muted/25 p-3">
    <p className="text-xs font-medium text-primary">{t("guidance_this_section")}</p>
    <p className="text-sm font-semibold">{sectionTitle(chosen)}</p>
    {language==="es"&&<p className="text-xs text-muted-foreground">{cp.body}</p>}
    {entry&&<p className="text-xs leading-relaxed whitespace-pre-wrap">{entry.text}</p>}
    {!entry&&language!=="es"&&<p className="text-xs leading-relaxed">{cp.body}</p>}
    {focalRoute(chosen.id)&&<Button variant="outline" size="sm" onClick={()=>onSelect(chosen,true)}><Compass className="h-3.5 w-3.5 mr-1"/>{t("guidance_show_on_screen")}</Button>}
    {chosen.chapter==="invita"&&<Button variant="outline" size="sm" onClick={()=>router.push(REFERRAL_TOUR_HREF)}>{t("guidance_referral")}</Button>}
   </div>}
   <button type="button" className="flex w-full items-center gap-2 text-left min-h-9" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded}><Lightbulb className="h-4 w-4 text-primary"/><span className="flex-1 text-sm font-semibold">{t("guidance_discover")}</span><ChevronDown className={"h-4 w-4 "+(expanded?"rotate-180":"")}/></button>
   <div className="flex items-center gap-2 justify-between text-xs flex-wrap">
    <label htmlFor="guidance-preference">{t("guidance_preference")}</label>
    <select id="guidance-preference" disabled={prefSync?.pending} value={preference} onChange={e=>onPreference(e.target.value as Preference)} className="max-w-full rounded-lg border bg-background px-2 py-1.5 text-xs">
      <option value="auto">{t("guidance_auto")}</option><option value="help">{t("guidance_help_only")}</option><option value="off">{t("guidance_off")}</option>
    </select>
   </div>
   {prefSync?.failed&&<div role="status" className="text-xs text-muted-foreground">{t("guidance_sync_failed")} <button type="button" className="text-primary underline" onClick={()=>onPreference(prefSync.failed!)}>{t("guidance_sync_retry")}</button></div>}
   {(expanded||searching)&&<div className="space-y-1">
    {groupNames.map(ch=><div key={ch} className="rounded border">
      <button type="button" onClick={()=>setGroup(group===ch?null:ch)} aria-expanded={group===ch} className="flex items-center min-h-10 w-full gap-2 p-2 text-sm text-left"><BookOpen className="h-4 w-4 text-primary shrink-0"/><span className="flex-1">{currentGroupTitle(ch)}</span><ChevronDown className="h-3.5 w-3.5"/></button>
      {(group===ch||searching)&&<div className="divide-y border-t">{visible.filter(g=>g.chapter===ch).map(g=>{
        const why=locked(g);return <button type="button" key={g.id} data-guide-id={g.id} disabled={!!why} onClick={()=>onSelect(g)} className="w-full min-h-10 text-left px-3 py-2 text-xs hover:bg-muted/40 disabled:opacity-70">
          <span className="block font-medium">{sectionTitle(g)}</span>{why&&<span className="block text-muted-foreground">{why}</span>}
        </button>
      })}</div>}
    </div>)}
   </div>}
 </section>
}
