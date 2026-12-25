"use client"
import { useGuidanceCandidate } from "@/lib/contextual-guidance/client"
import { legacyHintGuide } from "@/lib/contextual-guidance/catalog"
import { type HintId } from "@/lib/hints"
/** Previously opened a modal automatically. Register eligibility instead. The full
 * page tour and help section remain available, and only explicit user action opens
 * a focal tutorial. Do not retain onAction callbacks across account/scope changes. */
export function ActionHint({id,when,title,description,selector}:{
 id:HintId;when:boolean;title:string;description:string;selector:string|null;tip?:string;actionLabel?:string;onAction?:()=>void;delay?:number
}) {
 useGuidanceCandidate(legacyHintGuide[id]??"", when, selector, {title,body:description})
 return null
}
