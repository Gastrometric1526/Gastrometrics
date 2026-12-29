"use client"

import { useEffect, useRef, useState } from "react"
import { Barcode, Camera, ImagePlus, Minus, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useLanguage } from "@/contexts/language-context"
import {getUnitLabel,getUnitLabelFor} from "@/lib/ingredient-labels"
import {recordScannerMetric,type ScannerMetric} from "@/lib/scanner-metrics"
import type { BarcodeIdentity, PrivateCodeContext } from "@/lib/barcode/identity"

export type ScannerReadMethod = "camera" | "photo" | "manual"
export type ScannerKind = "catalog" | "inventory" | "receiving" | "sale" | "pos"
export interface ScannerCandidate {
  /** Stable adapter-issued reference to an exact catalog item/presentation. */
  id: string
  label: string
  presentation?: string
  presentationId?: string
  baseUnit: string
  /** Physical quantity in base units; null means quantity must be entered in base units. */
  factor: number | null
  provider?: string
  /** Optional server identity/version and draft baseline, verified again by inventory adapter. */
  bindingId?: string
  bindingVersion?: string
  baseUnitKey?: string
  existingDraft?: {quantity:number|null;fingerprint:string}
}
export type ScannerLookup =
  | { kind: "matched" | "ambiguous"; candidates: readonly ScannerCandidate[] }
  | { kind: "unknown" }
  | { kind: "unavailable"; reason: "archived" | "limit" | "scope" }
export interface ScannerLine {
  identity: BarcodeIdentity
  candidate: ScannerCandidate
  quantity: number
  unitMode: "base" | "presentation"
  baseQuantity: number
  countDisposition?: "replace" | "add"
  /** Every source identity used in an accumulated physical count. */
  sourceChecks?: readonly {identity:BarcodeIdentity;candidate:ScannerCandidate}[]
  method?: ScannerReadMethod
}
export type ScannerCommitResult = { status: "confirmed" } | { status: "error" | "uncertain" }
export interface ScannerAdapter {
  kind: ScannerKind
  scopeKey: string
  /** Already translated, contains the actual operation/seat/station, not an identifier. */
  label: string
  privateContext?: PrivateCodeContext
  /** Optional explicit scope for anonymous aggregate scanner diagnostics; undefined disables. */
  telemetryBusinessId?: string|null
  recordConfirmation?: boolean
  lookup: (identity: BarcodeIdentity) => Promise<ScannerLookup>
  /** Explicit review only. New associations are staged, not persisted here. */
  unknownActions?: readonly ("link" | "create")[]
  resolveUnknown?: (identity: BarcodeIdentity, action: "link" | "create") => Promise<ScannerLookup>
  /** Open the real entity creation form only with an empty scan draft. */
  parkCreate?: (identity: BarcodeIdentity, method: ScannerReadMethod) => boolean
  /** Must verify current authority, exact references and operation ID; return confirmed only with acknowledgement. */
  confirm: (lines: readonly ScannerLine[], operationId: string) => Promise<ScannerCommitResult>
  /** Optional immediate auth/role/scope fence, in addition to scopeKey's keyed remount. */
  active?: () => boolean
}
type CameraSession = { start(video: HTMLVideoElement): Promise<void>; pause():void; resume():void; stop():void }
type Decoder = {
  normalize: (text: string, context?: PrivateCodeContext, privateInput?:boolean) => Promise<BarcodeIdentity | null>
  photo: (file: File, signal: AbortSignal, context?: PrivateCodeContext) => Promise<BarcodeIdentity | null>
  camera: (onCode: (id:BarcodeIdentity)=>void,onError:()=>void,context?:PrivateCodeContext)=>Promise<CameraSession>
}
/** Decoder is loaded only after explicit user action, not by opening the module. */
const defaultDecoder: Decoder = {
  async normalize(text, context, privateInput) {
    const { normalizeBarcode } = await import("@/lib/barcode/identity")
    const result = normalizeBarcode(text, privateInput ? "private" : "manual", context)
    return result.ok ? result.identity : null
  },
  async photo(file, signal, context) {
    const { decodeBarcodeFile } = await import("@/lib/barcode/decoder")
    const result = await decodeBarcodeFile(file, signal, context)
    return result.kind === "found" ? result.identity : null
  },
  async camera(onCode,onError,context) {
    const { BarcodeCameraSession } = await import("@/lib/barcode/camera")
    return new BarcodeCameraSession({onCode,onError,context})
  },
}

const validFactor=(p:ScannerCandidate)=>typeof p.factor==="number"&&Number.isFinite(p.factor)&&p.factor>0
const validCount=(kind:ScannerKind,q:number)=>Number.isFinite(q)&&q>=0&&(kind==="inventory"||q>0)&&q<=1e9&&((kind!=="pos"&&kind!=="sale")||(Number.isSafeInteger(q)&&q<=10000))
const lineKey=(l:ScannerLine)=>JSON.stringify([l.identity.kind,l.identity.canonical,l.identity.kind==="private"?[l.identity.providerId,l.identity.market]:null,l.identity.kind==="gtin"?l.identity.gs1??null:null,l.candidate.id,l.candidate.presentationId??null])
const sameTarget=(a:ScannerLine,b:ScannerLine)=>a.candidate.id===b.candidate.id
function makeLine(identity:BarcodeIdentity,p:ScannerCandidate,q:number,unitMode:ScannerLine["unitMode"],kind:ScannerKind):ScannerLine|null {
  if(!validCount(kind,q)||!p.id||!p.baseUnit||unitMode==="presentation"&&!validFactor(p))return null
  const baseQuantity=q*(unitMode==="presentation"?p.factor!:1)
  if(!Number.isFinite(baseQuantity)||baseQuantity>1e12)return null
  return {identity,candidate:p,quantity:q,unitMode,baseQuantity}
}

export function ContextualScannerButton({adapter,disabled=false,className,decoder=defaultDecoder,openRequest}:{adapter?:ScannerAdapter|null;disabled?:boolean;className?:string;decoder?:Decoder;openRequest?:number}){
  if(!adapter)return null
  // A context change immediately unmounts the active camera and draft.
  return <ScannerLauncher key={adapter.scopeKey} adapter={adapter} disabled={disabled} className={className} decoder={decoder} openRequest={openRequest}/>
}
function ScannerLauncher({adapter,disabled,className,decoder,openRequest}:{adapter:ScannerAdapter;disabled:boolean;className?:string;decoder:Decoder;openRequest?:number}){
  const {t}=useLanguage(),[open,setOpen]=useState(false)
  const lastRequest=useRef(openRequest)
  useEffect(()=>{
    if(disabled)setOpen(false)
    if(!disabled&&openRequest!==lastRequest.current){lastRequest.current=openRequest;setOpen(true)}
  },[disabled,openRequest])
  return <>
    <Button type="button" variant="outline" className={`min-h-11 gap-2 whitespace-normal ${className??""}`} disabled={disabled} onClick={()=>setOpen(true)} data-testid={`scanner-open-${adapter.kind}`}><Barcode className="h-4 w-4 shrink-0" aria-hidden/>{t("scanner_open")}</Button>
    {open&&!disabled&&<ScannerDialog adapter={adapter} decoder={decoder} onClose={()=>setOpen(false)}/>}
  </>
}
function ScannerDialog({adapter,decoder,onClose}:{adapter:ScannerAdapter;decoder:Decoder;onClose:()=>void}){
  const {t,language}=useLanguage(),[step,setStep]=useState<"scan"|"review"|"summary">("scan"),[raw,setRaw]=useState(""),[privateInput,setPrivateInput]=useState(false)
  const [identity,setIdentity]=useState<BarcodeIdentity|null>(null),[lookup,setLookup]=useState<ScannerLookup|null>(null),[candidate,setCandidate]=useState<ScannerCandidate|null>(null),[candidateQuery,setCandidateQuery]=useState(""),[candidateLimit,setCandidateLimit]=useState(12)
  const [quantity,setQuantity]=useState("1"),[mode,setMode]=useState<ScannerLine["unitMode"]>("base"),[duplicate,setDuplicate]=useState<"replace"|"add"|null>(null)
  const [lines,setLines]=useState<ScannerLine[]>([]),[summaryDraft,setSummaryDraft]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState<"invalid"|"lookup"|"camera"|"commit"|"uncertain"|"duplicate"|null>(null)
  const [cameraOn,setCameraOn]=useState(false),[discard,setDiscard]=useState(false)
  const [operationId,setOperationId]=useState(()=>crypto.randomUUID())
  const live=useRef(true),generation=useRef(0),working=useRef(false),writing=useRef(false),camera=useRef<CameraSession|null>(null),photoAbort=useRef<AbortController|null>(null),cameraOrigin=useRef(false),scanMethod=useRef<ScannerReadMethod>("manual")
  const video=useRef<HTMLVideoElement>(null),file=useRef<HTMLInputElement>(null)
  const requestAdapter=useRef(adapter);requestAdapter.current=adapter
  const active=()=>live.current&&(requestAdapter.current.active?.()??true)
  const metric=(outcome:ScannerMetric["outcome"],method:ScannerMetric["method"]=scanMethod.current,count?:number,error?:ScannerMetric["error"])=>{
    const a=requestAdapter.current;if(a.telemetryBusinessId===undefined||!active())return
    const context=({catalog:"ingredients",inventory:"inventory",receiving:"purchases",sale:"sales",pos:"pos"} as const)[a.kind]
    try{recordScannerMetric({context,outcome,method,businessId:a.telemetryBusinessId,count,error})}catch{/* diagnostics never block operation */}
  }
  const stopCamera=()=>{camera.current?.stop();camera.current=null;setCameraOn(false)}
  useEffect(()=>{live.current=true;metric("started","manual");return()=>{live.current=false;generation.current++;camera.current?.stop();photoAbort.current?.abort()}},[])
  const cancelRead=()=>{generation.current++;photoAbort.current?.abort();stopCamera();working.current=false;setBusy(false)}
  const guarded=async(fn:(seq:number)=>Promise<void>)=>{
    if(working.current||!active())return
    const seq=++generation.current;working.current=true;setBusy(true);setError(null)
    try{await fn(seq)}catch{if(active()&&seq===generation.current){setError("lookup");metric("error",scanMethod.current,undefined,"network")}}
    finally{if(active()&&seq===generation.current){working.current=false;setBusy(false)}}
  }
  const current=(seq:number)=>active()&&seq===generation.current
  const choose=(p:ScannerCandidate,code:BarcodeIdentity|null=identity)=>{setCandidate(p);setQuantity(code?.requiresQuantity||!validFactor(p)?"":"1");setMode(validFactor(p)&&!code?.requiresQuantity&&adapter.kind!=="catalog"?"presentation":"base");setDuplicate(null)}
  const acceptLookup=(code:BarcodeIdentity,result:ScannerLookup)=>{
    setIdentity(code);setLookup(result);setCandidate(null);setCandidateQuery("");setCandidateLimit(12);setQuantity("1");setDuplicate(null);setStep("review")
    if(result.kind==="matched"&&result.candidates.length===1)choose(result.candidates[0],code)
  }
  const identify=async(code:BarcodeIdentity,seq:number)=>{
    const result=await requestAdapter.current.lookup(code)
    if(current(seq)){metric("read");if(result.kind==="unavailable")metric("rejected",scanMethod.current,undefined,"unavailable");acceptLookup(code,result)}
  }
  const fromCamera=(code:BarcodeIdentity)=>{
    if(working.current||!active())return
    cameraOrigin.current=true;scanMethod.current="camera";camera.current?.pause();stopCamera()
    void guarded(seq=>identify(code,seq))
  }
  const startCamera=()=>void guarded(async seq=>{
    setCameraOn(true)
    try{
      const session=await decoder.camera(fromCamera,()=>{if(current(seq)){stopCamera();setError("camera");metric("error","camera",undefined,"permission")}},adapter.privateContext)
      if(!current(seq)){session.stop();return}
      camera.current=session
      if(!video.current)throw Error("video")
      await session.start(video.current)
      if(!current(seq))session.stop()
    }catch{if(current(seq)){stopCamera();setError("camera");metric("error","camera",undefined,"permission")}}
  })
  const loadManual=()=>void guarded(async seq=>{
    cameraOrigin.current=false;scanMethod.current="manual";stopCamera()
    const result=await decoder.normalize(raw.trim(),adapter.privateContext,privateInput)
    if(!current(seq))return
    if(!result){setError("invalid");metric("rejected",scanMethod.current,undefined,"decode");return}
    await identify(result,seq)
  })
  const loadPhoto=(f:File)=>void guarded(async seq=>{
    cameraOrigin.current=false;scanMethod.current="photo";stopCamera();photoAbort.current?.abort()
    const controller=new AbortController();photoAbort.current=controller
    const result=await decoder.photo(f,controller.signal,adapter.privateContext)
    if(!current(seq))return
    if(!result){setError("invalid");metric("rejected",scanMethod.current,undefined,"decode");return}
    await identify(result,seq)
  })
  const resolve=(action:"link"|"create")=>void guarded(async seq=>{
    if(!identity)return
    if(action==="create" && requestAdapter.current.parkCreate){
      if(lines.length||identity.kind==="internal")return
      if(requestAdapter.current.parkCreate(identity,scanMethod.current)){stopCamera();onClose()}
      return
    }
    if(!requestAdapter.current.resolveUnknown)return
    const result=await requestAdapter.current.resolveUnknown(identity,action)
    if(current(seq))acceptLookup(identity,result)
  })
  const options=lookup?.kind==="matched"||lookup?.kind==="ambiguous"?lookup.candidates:[]
  // The adapter retains the exact canonical unit for authorization, conversion
  // and confirmation. Localize only the label shown in the review.
  const unitLabel=(p:ScannerCandidate,quantity?:number)=>quantity===undefined?getUnitLabel(p.baseUnitKey??p.baseUnit,language):getUnitLabelFor(p.baseUnitKey??p.baseUnit,language,quantity)
  const normalizeSearch=(v:string)=>v.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase(language)
  const filteredOptions=options.filter(p=>normalizeSearch([p.label,p.presentation,p.provider,p.baseUnit,unitLabel(p)].filter(Boolean).join(" ")).includes(normalizeSearch(candidateQuery.trim())))
  const q=quantity.trim()===""?NaN:Number(quantity),line=identity&&candidate?makeLine(identity,candidate,adapter.kind==="catalog"?1:q,mode,adapter.kind):null
  const existing=line?lines.find(x=>adapter.kind==="inventory"?sameTarget(x,line):lineKey(x)===lineKey(line)):null
  const priorCount=adapter.kind==="inventory"?(existing?existing.baseQuantity:candidate?.existingDraft?.quantity):undefined
  const needsChoice=adapter.kind==="inventory"&&(!!existing||!!candidate?.existingDraft)
  const canAccumulate=typeof priorCount==="number"&&Number.isFinite(priorCount)
  const resetRead=()=>{setRaw("");setCandidate(null);setIdentity(null);setLookup(null);setDuplicate(null);setQuantity("1");setError(null);setStep("scan")}
  const addLine=(finish:boolean)=>{
    if(!line||busy||needsChoice&&!duplicate)return
    if(lines.length>=500&&!existing){setError("duplicate");return}
    if(existing)metric("duplicate")
    let next:ScannerLine={...line,method:scanMethod.current}
    if(adapter.kind==="inventory"){
      const checks=[{identity:line.identity,candidate:line.candidate}]
      if(duplicate==="add"&&canAccumulate){
        const combined=makeLine(line.identity,line.candidate,priorCount!+line.baseQuantity,"base",adapter.kind)
        if(!combined){setError("duplicate");return}
        next={...combined,method:scanMethod.current,countDisposition:existing?.countDisposition??(line.candidate.existingDraft?"add":undefined),sourceChecks:[...(existing?.sourceChecks??(existing?[{identity:existing.identity,candidate:existing.candidate}]:[])),...checks]}
      }else next={...next,...(needsChoice?{countDisposition:"replace" as const}:{}),sourceChecks:checks}
    }else if(existing&&adapter.kind!=="catalog"){
      // Different physical presentations consolidate only in base units, never multiply twice.
      const total=existing.baseQuantity+line.baseQuantity
      const canRetainPresentation=existing.unitMode===line.unitMode&&existing.candidate.factor===line.candidate.factor&&lineKey(existing)===lineKey(line)
      const combined=makeLine(line.identity,line.candidate,canRetainPresentation?existing.quantity+line.quantity:total,canRetainPresentation?line.unitMode:"base",adapter.kind)
      if(!combined){setError("duplicate");return}
      next={...combined,method:scanMethod.current}
    }
    setLines(prev=>existing?prev.map(x=>x===existing?next:x):[...prev,next]);setSummaryDraft({})
    resetRead();if(finish){cameraOrigin.current=false;setStep("summary")}
    else if(cameraOrigin.current)requestAnimationFrame(()=>{if(active()&&!working.current&&cameraOrigin.current&&video.current)startCamera()})
  }
  const reviewLines=lines.map((original)=>{const value=summaryDraft[lineKey(original)];if(value===undefined)return original;const edited=makeLine(original.identity,original.candidate,value.trim()===""?NaN:Number(value),original.unitMode,adapter.kind);return edited&&!(original.countDisposition==="add"&&original.candidate.existingDraft?.quantity!=null&&edited.baseQuantity<original.candidate.existingDraft.quantity)?{...original,...edited}:null})
  const invalidSummary=reviewLines.some(l=>!l)
  const confirm=()=>{if(invalidSummary||!lines.length||working.current)return;void guarded(async seq=>{
    writing.current=true
    // A thrown promise means commit outcome is unknown, not an automatic retry.
    try{
      const result=await requestAdapter.current.confirm(reviewLines.filter((l):l is ScannerLine=>!!l),operationId)
      if(!current(seq))return
      if(result.status==="confirmed"){if(requestAdapter.current.recordConfirmation)metric("confirmed",scanMethod.current,lines.length);stopCamera();onClose()}
      else {metric("error",scanMethod.current,undefined,result.status==="uncertain"?"network":"conflict");setError(result.status==="uncertain"?"uncertain":"commit");if(result.status==="error")setOperationId(crypto.randomUUID())}
    }catch{if(current(seq))setError("uncertain")}finally{writing.current=false}
  })}
  const protectedRetry=error==="uncertain"
  const close=()=>{if(writing.current)return;cancelRead();if(lines.length||identity)setDiscard(true);else {metric("cancelled");onClose()}}
  const fmt=(n:number)=>new Intl.NumberFormat(language,{maximumFractionDigits:6}).format(n)
  const btn="min-h-11 whitespace-normal"
  const cameraView=cameraOn&&step==="scan"&&!discard
  const scanWorkspace=step==="scan"&&!discard
  const hint=adapter.kind==="catalog"?"scanner_hint_catalog":adapter.kind==="inventory"?"scanner_hint_inventory":adapter.kind==="receiving"?"scanner_hint_receiving":"scanner_hint_sale"
  return <Dialog open onOpenChange={v=>{if(!v)close()}}>
    <DialogContent className="max-w-xl gm-scanner-workspace" data-testid="scanner-dialog" data-scanner-screen={scanWorkspace?"scan":"review"} data-camera-active={cameraView?"true":"false"} onInteractOutside={e=>e.preventDefault()} onEscapeKeyDown={e=>{e.preventDefault();close()}}>
      <DialogHeader className={scanWorkspace?"gm-scanner-read-header":""}><DialogTitle className={cameraView?"text-white break-words":"break-words"}>{t("scanner_open")} · {adapter.label}</DialogTitle><DialogDescription className={cameraView?"sr-only":""}>{t(hint)}</DialogDescription></DialogHeader>
      {discard?<div className="space-y-3"><p role="alert">{t(protectedRetry?"scanner_uncertain":"scanner_discard_warning")}</p><div className="flex flex-wrap gap-2"><Button variant="outline" className={btn} onClick={()=>setDiscard(false)}>{t("scanner_continue")}</Button><Button variant="destructive" className={btn} onClick={()=>{metric("cancelled");onClose()}}>{t("scanner_discard")}</Button></div></div>:<>
      {error&&<p role="alert" className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm break-words">{t(`scanner_error_${error}`)}</p>}
      <p className={`text-sm font-medium ${cameraView?"text-white/75":"text-muted-foreground"} ${scanWorkspace?"gm-scanner-draft-count":""}`} aria-live="polite">{t("scanner_draft_count").replace("{n}",String(lines.length))}</p>
      {step==="scan"&&<div className={cameraView?"gm-scanner-camera-stage":"gm-scanner-picker space-y-4 min-w-0"}>
        {!cameraView&&<p className="text-sm text-muted-foreground">{t("scanner_read_help")}</p>}
        <input ref={file} type="file" accept="image/*" className="hidden" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)loadPhoto(f)}}/>
        {/* Keep the same video element mounted so requesting or restarting the camera
            does not race a remount. The guide is visual only, never a decoding crop. */}
        <div data-testid="scanner-viewfinder" className={cameraView?"gm-scanner-viewfinder":"hidden"}>
          <video ref={video} muted playsInline autoPlay className="absolute inset-0 size-full object-contain"/>
          <div className="gm-scanner-target" data-testid="scanner-frame" aria-hidden="true"><span/><span/><span/><span/><i/></div>
        </div>
        {cameraView&&<p className="gm-scanner-frame-hint text-sm text-center text-white" role="status">{busy?t("scanner_working"):t("scanner_frame_hint")}</p>}
        <div className={cameraView?"gm-scanner-camera-controls":"grid gap-3 sm:grid-cols-2"}>
          <Button type="button" variant={cameraView?"secondary":"default"} className="min-h-14 h-auto w-full gap-3 whitespace-normal px-4 py-3" disabled={busy&&!cameraOn} onClick={cameraOn?cancelRead:startCamera}><Camera className="h-5 w-5 shrink-0"/>{t(cameraOn?"scanner_stop_camera":"scanner_camera")}</Button>
          {!cameraView&&<Button type="button" variant="outline" className="min-h-14 h-auto w-full gap-3 whitespace-normal px-4 py-3" disabled={busy} onClick={()=>file.current?.click()}><ImagePlus className="h-5 w-5 shrink-0"/>{t("scanner_photo")}</Button>}
        </div>
        <form className={cameraView?"hidden":"space-y-3 rounded-lg border bg-background p-4"} onSubmit={e=>{e.preventDefault();loadManual()}}>
          <label htmlFor="scanner-code" className="text-sm font-medium">{t("scanner_manual")}</label>
          <Input id="scanner-code" value={raw} onChange={e=>setRaw(e.target.value)} autoComplete="off" maxLength={128} disabled={busy} className="min-h-11" placeholder={t("scanner_manual_placeholder")}/>
          {adapter.privateContext&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={privateInput} onChange={e=>setPrivateInput(e.target.checked)} disabled={busy}/>{t("scanner_private_code")}</label>}
          <Button type="submit" className={`${btn} w-full`} disabled={busy||!raw.trim()}>{t("scanner_find")}</Button>
        </form>
        {busy&&!cameraView&&<p role="status" className="text-sm">{t("scanner_working")}</p>}
      </div>}
      {step==="review"&&lookup&&identity&&<div className="space-y-3 min-w-0">
        <p className="text-xs font-mono break-all text-muted-foreground">{identity.canonical}</p>
        {lookup.kind==="unknown"&&<><p>{t("scanner_unknown")}</p>{(adapter.resolveUnknown||adapter.parkCreate)&&<div className="flex flex-wrap gap-2">{adapter.unknownActions?.filter(a=>a!=="create"||!adapter.parkCreate||(!lines.length&&identity.kind!=="internal")).map(a=><Button variant="outline" className={btn} key={a} data-testid={`scanner-unknown-${a}`} disabled={busy} onClick={()=>resolve(a)}>{t(a==="link"?"scanner_link":"scanner_create")}</Button>)}</div>}</>}
        {lookup.kind==="unavailable"&&<p role="alert">{t(`scanner_unavailable_${lookup.reason}`)}</p>}
        {(lookup.kind==="matched"||lookup.kind==="ambiguous")&&!candidate&&<div className="space-y-2"><p>{t("scanner_choose")}</p>
          {options.length>8&&<><label htmlFor="scanner-candidate-query" className="text-sm font-medium">{t("scanner_candidate_search")}</label><Input id="scanner-candidate-query" value={candidateQuery} onChange={e=>{setCandidateQuery(e.target.value);setCandidateLimit(12)}} className="min-h-11" autoComplete="off"/><p className="text-xs text-muted-foreground" aria-live="polite">{t("scanner_candidate_results").replace("{n}",String(filteredOptions.length))}</p></>}
          {filteredOptions.slice(0,candidateLimit).map((p,i)=><Button key={i} variant="outline" className="w-full min-h-11 h-auto justify-start whitespace-normal text-left" disabled={busy} onClick={()=>choose(p)}>{p.label} {p.presentation&&` · ${p.presentation}`} {p.provider&&` · ${p.provider}`}</Button>)}
          {candidateLimit<filteredOptions.length&&<Button variant="outline" className={btn} onClick={()=>setCandidateLimit(n=>n+12)}>{t("scanner_candidate_more")}</Button>}
        </div>}
        {candidate&&<div className="rounded-lg border p-3 space-y-3 min-w-0">
          <div className="flex flex-wrap gap-2 items-start justify-between"><h3 className="font-semibold break-words min-w-0 flex-1">{candidate.label}</h3>{options.length>1&&<Button variant="ghost" className={btn} onClick={()=>setCandidate(null)}>{t("scanner_change_candidate")}</Button>}</div>
          <p className="text-sm text-muted-foreground break-words">{candidate.presentation||t("scanner_no_presentation")}{candidate.provider&&` · ${candidate.provider}`}</p>
          {adapter.kind!=="catalog"&&<>
            <label htmlFor="scanner-mode" className="text-sm font-medium">{t("scanner_unit")}</label>
            <select id="scanner-mode" className="min-h-11 w-full min-w-0 rounded-md border bg-background px-2" value={mode} onChange={e=>{setMode(e.target.value as ScannerLine["unitMode"]);setQuantity(identity.requiresQuantity?"":"1")}}><option value="base">{unitLabel(candidate)}</option>{validFactor(candidate)&&!identity.requiresQuantity&&<option value="presentation">{candidate.presentation||t("scanner_package")}</option>}</select>
            <label htmlFor="scanner-qty" className="text-sm font-medium">{t("scanner_quantity")}</label><div className="flex gap-2"><Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label={t("scanner_decrease")} onClick={()=>setQuantity(String(Math.max(adapter.kind==="inventory"?0:1,(Number.isFinite(q)?q:1)-1)))}><Minus className="h-4 w-4"/></Button><Input id="scanner-qty" type="number" step={(adapter.kind==="pos"||adapter.kind==="sale")?1:"any"} min={adapter.kind==="inventory"?0:(adapter.kind==="pos"||adapter.kind==="sale")?1:0.000001} value={quantity} onChange={e=>setQuantity(e.target.value)} className="min-h-11 min-w-0"/><Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label={t("scanner_increase")} onClick={()=>setQuantity(String((Number.isFinite(q)?q:0)+1))}><Plus className="h-4 w-4"/></Button></div>
            {line&&<p className="font-semibold tabular-nums">{t("scanner_total")}: {fmt(line.baseQuantity)} {unitLabel(candidate,line.baseQuantity)}</p>}
            {needsChoice&&<div className="space-y-2"><p className="text-sm">{canAccumulate?t("scanner_duplicate_count").replace("{n}",fmt(priorCount!))+" "+unitLabel(candidate,priorCount!):t("scanner_existing_blank")}</p><div className="flex flex-wrap gap-2"><Button variant={duplicate==="replace"?"default":"outline"} className={btn} aria-pressed={duplicate==="replace"} onClick={()=>setDuplicate("replace")}>{t("scanner_replace")}</Button>{canAccumulate&&<Button variant={duplicate==="add"?"default":"outline"} className={btn} aria-pressed={duplicate==="add"} onClick={()=>setDuplicate("add")}>{t("scanner_accumulate")}</Button>}</div></div>}
          </>}
        </div>}
        <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className={btn} disabled={busy} onClick={resetRead}>{t("scanner_skip")}</Button>{candidate&&<><Button type="button" variant="outline" className={btn} disabled={busy||!line||needsChoice&&!duplicate} onClick={()=>addLine(false)}>{t("scanner_next")}</Button><Button type="button" className={btn} disabled={busy||!line||needsChoice&&!duplicate} onClick={()=>addLine(true)}>{t("scanner_finish")}</Button></>}</div>
      </div>}
      {step==="summary"&&<div className="space-y-3 min-w-0"><h3 className="font-semibold">{t("scanner_summary")}</h3>
        <p className="text-sm text-muted-foreground">{t("scanner_summary_help")}</p>
        {lines.map((l,i)=><div key={lineKey(l)} className="rounded-lg border p-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 min-w-0"><div className="min-w-0"><p className="font-semibold break-words">{l.candidate.label}</p><p className="text-xs text-muted-foreground break-words">{[l.candidate.presentation,l.candidate.provider].filter(Boolean).join(" · ")}</p>{adapter.kind!=="catalog"&&<><label className="text-xs text-muted-foreground" htmlFor={`scanner-summary-${i}`}>{t("scanner_quantity")} · {l.unitMode==="presentation"?(l.candidate.presentation||t("scanner_package")):unitLabel(l.candidate)}</label><Input id={`scanner-summary-${i}`} type="number" step={(adapter.kind==="pos"||adapter.kind==="sale")?1:"any"} min={adapter.kind==="inventory"?0:(adapter.kind==="pos"||adapter.kind==="sale")?1:0.000001} value={summaryDraft[lineKey(l)]??String(l.quantity)} disabled={busy||protectedRetry} onChange={e=>setSummaryDraft(prev=>({...prev,[lineKey(l)]:e.target.value}))} aria-invalid={!reviewLines[i]} className="min-h-11 w-28 max-w-full"/><p className="text-sm tabular-nums">{reviewLines[i]?fmt(reviewLines[i]!.baseQuantity):"—"} {unitLabel(l.candidate,reviewLines[i]?.baseQuantity)}</p></>}</div><Button variant="ghost" size="icon" className="min-h-11 min-w-11" disabled={busy||protectedRetry} aria-label={t("scanner_remove")} onClick={()=>{setLines(x=>x.filter((_,j)=>i!==j));setSummaryDraft(prev=>{const next={...prev};delete next[lineKey(l)];return next})}}><Trash2 className="h-4 w-4"/></Button></div>)}
        {!protectedRetry&&<Button variant="outline" className={btn} disabled={busy||invalidSummary} onClick={()=>{setLines(reviewLines.filter((l):l is ScannerLine=>!!l));setSummaryDraft({});resetRead()}}>{t("scanner_add_more")}</Button>}
      </div>}
      <DialogFooter className={cameraView?"hidden":scanWorkspace?"gm-scanner-picker gap-2":"gap-2"}><Button variant="outline" className={btn} disabled={writing.current} onClick={close}>{t("common_cancel")}</Button>{step==="scan"&&lines.length>0&&<Button className={btn} disabled={busy} onClick={()=>{stopCamera();setStep("summary")}}>{t("scanner_finish")}</Button>}{step==="summary"&&<Button className={btn} disabled={busy||!lines.length||invalidSummary||!active()} onClick={confirm}>{t(protectedRetry?"scanner_retry":"scanner_confirm")}</Button>}</DialogFooter>
      </>}
    </DialogContent>
  </Dialog>
}
