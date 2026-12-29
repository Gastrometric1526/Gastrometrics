import type {Ingredient} from "@/types/ingredient"
import type {LanguageCode} from "@/lib/i18n/translations"
import {getPresentationLabel,getUnitLabel} from "@/lib/ingredient-labels"
import type {BarcodeIdentity,PrivateCodeContext} from "./identity"
import {barcodeIdentityKey} from "./identity"
import {physicalUnitFactor,suggestExistingPresentation} from "./presentation"
import type {BarcodeCatalogRequest,BarcodeCatalogResult,BarcodeCatalogSnapshot,BarcodeLinkDraft,BarcodeMatch,BarcodeResolution,CatalogBarcodeIdentity} from "@/lib/barcode-catalog-contract"
import type {ScannerAdapter,ScannerCandidate,ScannerLookup,ScannerReadMethod} from "@/components/barcode/contextual-scanner"
type CatalogCandidate=ScannerCandidate&{draft:BarcodeLinkDraft;key:string}
type CatalogCall=(request:BarcodeCatalogRequest)=>Promise<BarcodeCatalogResult>
export const catalogIdentity=(identity:BarcodeIdentity):CatalogBarcodeIdentity=>identity.kind==="private"
  ?{kind:"private",canonical:identity.canonical,providerId:identity.providerId,market:identity.market}
  :{kind:identity.kind,canonical:identity.canonical}
export function createCatalogScannerAdapter(options:{
  businessId:string|null;userId:string;scopeKey:string;label:string;language:LanguageCode;
  getIngredients:()=>readonly Ingredient[];getSnapshot:()=>Promise<BarcodeCatalogSnapshot>;call:CatalogCall;active:()=>boolean;
  noPackLabel:string;confirmedPackLabel:string;currentPackLabel:string;provider?:{id:string;name:string;market?:string};parkCreate?:(identity:BarcodeIdentity,method:ScannerReadMethod)=>boolean;onSaved:()=>void;onError:(code:string)=>void
}):ScannerAdapter{
  const {businessId,userId,scopeKey,label,language,provider}=options
  const context:PrivateCodeContext|undefined=provider&&/^[A-Z]{2}$/.test(provider.market??"")?{providerId:provider.id,market:provider.market!}:undefined
  const scope={businessId,context:"ingredients" as const,expectedUserId:userId}
  const create=(identity:BarcodeIdentity,ingredient:Ingredient,mode:"base"|"existing"|"current",presentation?:{id?:string;label:string;unit:Ingredient["unit"];content:number}):CatalogCandidate=>{
    const pres=mode==="existing"?presentation?.id:undefined
    const draft:BarcodeLinkDraft={identity:catalogIdentity(identity),ingredientId:ingredient.id,...(pres?{presentationId:pres}:{}),
      ...(mode==="current"&&presentation?{createPresentation:{label:presentation.label,unit:presentation.unit,content:presentation.content}}:{}),...(provider?{providerId:provider.id}:{})}
    const factor=!identity.requiresQuantity&&presentation?physicalUnitFactor(presentation.unit,ingredient.unit):null
    const actualPack= presentation? `${getPresentationLabel(presentation.label,language)} · ${presentation.content} ${getUnitLabel(presentation.unit,language)}` : options.noPackLabel
    const presentationText=(mode==="current"?options.currentPackLabel:mode==="existing"?options.confirmedPackLabel:"")+(mode==="base"?"":" · ")+actualPack
    const key=barcodeIdentityKey(identity)
    return {id:JSON.stringify([ingredient.id,mode,pres??null,presentation?.unit??null,presentation?.content??null]),label:ingredient.name,
      presentation:presentationText, ...(pres?{presentationId:pres}:{}),baseUnit:ingredient.unit,
      factor:factor===null?null:factor*presentation!.content,provider:provider?.name,draft,key}
  }
  const lookup=async(identity:BarcodeIdentity):Promise<ScannerLookup>=>{
    if(!options.active())return {kind:"unavailable",reason:"scope"}
    const result=await options.call({...scope,op:"resolve",identity:catalogIdentity(identity)}) as BarcodeResolution
    if(!options.active())return {kind:"unavailable",reason:"scope"}
    if(result.status==="limit"||result.status==="archived")return {kind:"unavailable",reason:result.status}
    if(result.status==="unknown")return {kind:"unknown"}
    const candidates=result.matches.flatMap((m:BarcodeMatch)=>{
      const ingredient=options.getIngredients().find(i=>m.ingredientId===i.id)
      if(!ingredient||m.archived)return []
      // Already confirmed presentation is identified by its immutable row ID;
      // physical unit is for display, not a fresh association.
      const candidate=create(identity,ingredient,m.presentationId?"existing":"base",m.presentationId&&m.unit&&m.content!==null?{id:m.presentationId,label:options.confirmedPackLabel,unit:m.unit,content:m.content}:undefined)
      if(m.presentationId){candidate.presentationId=m.presentationId;candidate.draft.presentationId=m.presentationId;candidate.id=JSON.stringify([ingredient.id,"confirmed",m.presentationId]);candidate.presentation=m.content!==null&&m.unit?`${options.confirmedPackLabel} · ${m.content} ${getUnitLabel(m.unit,language)}`:options.confirmedPackLabel}
      if(m.requiresQuantity)candidate.factor=null
      return [candidate]
    })
    return candidates.length?{kind:candidates.length===1?"matched":"ambiguous",candidates}:{kind:"unavailable",reason:"scope"}
  }
  const resolveUnknown=async(identity:BarcodeIdentity,action:"link"|"create"):Promise<ScannerLookup>=>{
    if(action!=="link"||identity.kind==="internal"||!options.active())return {kind:"unavailable",reason:"scope"}
    const snapshot=await options.getSnapshot()
    if(!options.active())return {kind:"unavailable",reason:"scope"}
    const presentations=new Map<string,typeof snapshot.presentations>()
    for(const p of snapshot.presentations)if(!p.archived_at&&p.ingredient_id){const list=presentations.get(p.ingredient_id)??[];list.push(p);presentations.set(p.ingredient_id,list)}
    const candidates=options.getIngredients().flatMap(ingredient=>{
      const choices=[create(identity,ingredient,"base")]
      // A variable-weight or scoped private label is not a known physical pack.
      if(identity.requiresQuantity)return choices
      const existing=(presentations.get(ingredient.id)??[]).filter(p=>physicalUnitFactor(p.unit,ingredient.unit)!==null&&Number.isFinite(p.content)&&p.content>0)
      for(const p of existing)choices.push(create(identity,ingredient,"existing",{id:p.id,label:p.label,unit:p.unit,content:p.content}))
      const suggested=suggestExistingPresentation(ingredient)
      if(suggested&&!existing.some(p=>p.label===suggested.label&&p.unit===suggested.unit&&p.content===suggested.content))
        choices.push(create(identity,ingredient,"current",suggested))
      return choices
    })
    return candidates.length?{kind:"ambiguous",candidates}:{kind:"unavailable",reason:"scope"}
  }
  return {kind:"catalog",scopeKey,label,telemetryBusinessId:businessId,recordConfirmation:true,privateContext:context,active:options.active,lookup,resolveUnknown,unknownActions:options.parkCreate?["link","create"]:["link"],parkCreate:options.parkCreate,
    async confirm(lines,operationId){
      if(!options.active()||!lines.length)return {status:"error"}
      const allowed=new Set(options.getIngredients().map(i=>i.id))
      const drafts:BarcodeLinkDraft[]=[]
      for(const line of lines){
        const c=line.candidate as CatalogCandidate
        if(!c.draft||c.key!==barcodeIdentityKey(line.identity)||!allowed.has(c.draft.ingredientId))return {status:"error"}
        drafts.push(c.draft)
      }
      try{
        const result=await options.call({...scope,op:"linkBatch",operationId,lines:drafts})
        if(!options.active())return {status:"uncertain"}
        if("status" in result&&result.status==="confirmed"&&result.count===drafts.length){options.onSaved();return {status:"confirmed"}}
        return {status:"uncertain"}
      }catch(error){
        const code=error instanceof Error?error.message:"barcode_unavailable"
        options.onError(code)
        // These SQL errors roll back the entire batch. Network/service response
        // uncertainty requires the same operation ID, not a fresh draft.
        if(code==="barcode_conflict"||code==="barcode_forbidden"||code==="barcode_trial_limit"||code.startsWith("barcode_invalid_")||code==="barcode_session_changed")return {status:"error"}
        return {status:"uncertain"}
      }
    }}
}
