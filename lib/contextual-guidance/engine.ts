import { isLiveBinding } from "./bindings"
import { GUIDE_BY_ID } from "./catalog"
export const GUIDE_STATE_KEY="gm_contextual_guidance_v1"
export const DAY=86_400_000
export type Preference="auto"|"help"|"off"
export interface GuidanceState { preference:Preference; at:number; shown:Record<string,number>; recent:number[]; dismissedAt:number; consecutiveDismissals:number; lastFinished?:{id:string;shownAt:number}; }
export const EMPTY_GUIDANCE:GuidanceState={preference:"auto",at:0,shown:{},recent:[],dismissedAt:0,consecutiveDismissals:0}
const date=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0?v:0
export function parseGuidance(raw:unknown):GuidanceState {
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return {...EMPTY_GUIDANCE,shown:{},recent:[]}
 const x=raw as Record<string,unknown>
 const shown=x.shown&&typeof x.shown==="object"&&!Array.isArray(x.shown)?Object.fromEntries(Object.entries(x.shown).filter(([id,time])=>GUIDE_BY_ID.has(id)&&date(time)>0).map(([id,time])=>[id,date(time)])):{}
 const recent=Array.isArray(x.recent)?[...new Set(x.recent.map(date).filter(t=>t>0))].sort((a,b)=>a-b).slice(-8):[]
 const last=x.lastFinished as {id?:unknown;shownAt?:unknown}|undefined
 return {preference:x.preference==="off"||x.preference==="help"?x.preference:"auto",at:date(x.at),shown,recent,dismissedAt:date(x.dismissedAt),consecutiveDismissals:Math.min(2,date(x.consecutiveDismissals)),...(last&&typeof last.id==="string"&&GUIDE_BY_ID.has(last.id)&&date(last.shownAt)?{lastFinished:{id:last.id,shownAt:date(last.shownAt)}}:{})}
}
export function initialGuidance(remote:unknown,legacyOff:boolean):GuidanceState {
 const s=parseGuidance(remote)
 return legacyOff&&s.at===0?{...s,preference:"off"}:s
}
export function guidanceGap(createdAt:string|null|undefined,now:number):number {
 const created=Date.parse(createdAt??"")
 return Number.isFinite(created)&&created<=now&&now-created<14*DAY?3*DAY:7*DAY
}
export function canPresent(s:GuidanceState,id:string,now:number,created:string|null|undefined):boolean {
 const g=GUIDE_BY_ID.get(id)
 if(!g||g.mode==="manual"||!isLiveBinding(id)||s.preference!=="auto"||s.shown[id]||s.consecutiveDismissals>=2)return false
 if(s.dismissedAt&&now-s.dismissedAt<7*DAY)return false
 if(s.recent.some(t=>t>now))return false
 const gap=guidanceGap(created,now)
 if(s.recent.some(t=>now-t<gap))return false
 if(s.recent.filter(t=>now-t<7*DAY).length>=(gap===3*DAY?2:1))return false
 return true
}
export function presented(s:GuidanceState,id:string,now:number):GuidanceState {
 return {...s,at:now,shown:{...s.shown,[id]:now},recent:[...s.recent.filter(t=>now-t<7*DAY),now]}
}
export function finishGuidance(s:GuidanceState,id:string,shownAt:number,result:"opened"|"dismissed",now:number):GuidanceState {
 if(!s.shown[id]||s.shown[id]!==shownAt||s.lastFinished?.id===id&&s.lastFinished.shownAt===shownAt)return s
 const n=result==="dismissed"?Math.min(2,s.consecutiveDismissals+1):0
 return {...s, at:now,lastFinished:{id,shownAt},consecutiveDismissals:n,...(result==="dismissed"?{dismissedAt:now}:{}),...(n>=2?{preference:"help" as const}:{})}
}
export function preferenceChanged(s:GuidanceState,mode:Preference,now:number):GuidanceState {
 return {...s,preference:mode,at:now,consecutiveDismissals:0}
}
