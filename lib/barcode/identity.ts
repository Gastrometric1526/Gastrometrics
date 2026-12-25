/** Barcode identity is a lookup hint, not authorization or proof of ownership.
 * GTIN strings are never converted to numbers. No URL/QR opening or lookup.
 * GS1 General Specifications (sections 2.1.11, 5.2.2, 7.9): https://ref.gs1.org/standards/genspecs/
 */
export type BarcodeFormat = "EAN8"|"EAN13"|"UPCA"|"UPCE"|"ITF"|"ITF14"|"Code128"|"DataMatrix"|"GS1"|"GTIN"|"manual"|"private"|"QRCode"
export type BarcodeKind="gtin"|"internal"|"private"
export type InternalEntity="ingredient"|"product"|"recipe"|"lot"
export type PrivateCodeContext={providerId:string;market:string}
export type GS1Details={lot?:string;expiry?:string;bestBefore?:string;weight?:{value:number;unit:"kilogramos"|"libras"};count?:number}
type Common={canonical:string;format:BarcodeFormat;requiresQuantity:boolean}
export type BarcodeIdentity = (Common & {kind:"gtin";gs1?:GS1Details})|(Common & {kind:"internal";entity:InternalEntity})|(Common & {kind:"private";providerId:string;market:string})
export type BarcodeFailure="empty"|"invalid-format"|"invalid-checksum"|"ambiguous-format"|"context-required"|"unsupported"|"unsupported-gs1"|"count-sheet"|"coupon"
export type BarcodeNormalization={ok:true;identity:BarcodeIdentity}|{ok:false;reason:BarcodeFailure}
const fail=(reason:BarcodeFailure):BarcodeNormalization=>({ok:false,reason})
const prefixes={I:"ingredient",P:"product",R:"recipe",L:"lot"} as const
const internalPattern=/^GM-([IPRL])-([A-Z2-7]{26})$/
const contextValid=(c?:PrivateCodeContext):c is PrivateCodeContext=>!!c&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.providerId)&&/^[A-Z]{2}$/.test(c.market)

export function gtinCheckDigit(body:string):string|null{
  if(!/^[0-9]+$/.test(body)||![7,11,12,13].includes(body.length))return null
  let sum=0
  for(let i=body.length-1,weight=3;i>=0;i--,weight=4-weight)sum+=Number(body[i])*weight
  return String((10-sum%10)%10)
}
export function validGTIN(text:string):boolean{
  return /^[0-9]+$/.test(text)&&[8,12,13,14].includes(text.length)&&!/^0+$/.test(text)&&gtinCheckDigit(text.slice(0,-1))===text.at(-1)
}

/** UPC-E expansion uses the printed number system and check digit. The final
 * compressed digit selects exactly one zero-suppression pattern. Never pad UPC-E
 * to GTIN-14 as though it were EAN-8. */
export function expandUPCE(text:string):string|null{
  if(!/^[01][0-9]{7}$/.test(text))return null
  const [ns,a,b,c,d,e,f,check]=text
  let body:string
  if("012".includes(f))body=ns+a+b+f+"0000"+c+d+e
  else if(f==="3"){if("012".includes(c))return null;body=ns+a+b+c+"00000"+d+e}
  else if(f==="4"){if(d==="0")return null;body=ns+a+b+c+d+"00000"+e}
  else {if(e==="0")return null;body=ns+a+b+c+d+e+"0000"+f}
  const upca=body+check
  return validGTIN(upca)?upca:null
}

/** Company/private restricted ranges must not become global lookup keys.
 * A checksum is NOT a registry check; the validated number is only a candidate. */
export function gtinScope(canonical:string):"global"|"restricted"|"coupon"{
  if(canonical.startsWith("000000"))return /^[02]/.test(canonical.slice(6))?"restricted":"global"
  const p=canonical.slice(1)
  if(/^(05|98[1-4]|99)/.test(p))return "coupon"
  if(/^(02|04|2|0000000|00000[1-9][0-9]|000[1-7][0-9]{3})/.test(p))return "restricted"
  return "global"
}
export function generateInternalBarcode(entity:InternalEntity):string{
  const c=Object.entries(prefixes).find(([,v])=>v===entity)?.[0]
  if(!c)throw new Error("invalid-entity")
  const bytes=crypto.getRandomValues(new Uint8Array(16)), alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
  let bits=0,value=0,token=""
  for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){bits-=5;token+=alphabet[(value>>>bits)&31]}}
  if(bits)token+=alphabet[(value<<(5-bits))&31]
  return "GM-"+c+"-"+token
}
function privateIdentity(text:string,format:BarcodeFormat,context?:PrivateCodeContext,requiresQuantity=true):BarcodeNormalization{
  if(!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(text)||text.includes("//")||/^GM-/i.test(text))return fail("invalid-format")
  if(!contextValid(context))return fail("context-required")
  return {ok:true,identity:{kind:"private",canonical:text,format,providerId:context.providerId.toLowerCase(),market:context.market,requiresQuantity}}
}
function gtin(text:string,format:BarcodeFormat,context?:PrivateCodeContext):BarcodeNormalization{
  if(!validGTIN(text))return fail("invalid-checksum")
  const canonical=text.padStart(14,"0"),scope=gtinScope(canonical)
  if(scope==="coupon")return fail("coupon")
  if(scope==="restricted")return privateIdentity(canonical,format,context,true)
  return {ok:true,identity:{kind:"gtin",canonical,format,requiresQuantity:canonical[0]==="9"}}
}
export function normalizeBarcode(input:string,format:BarcodeFormat="manual",context?:PrivateCodeContext):BarcodeNormalization{
  if(typeof input!=="string"||input.length>256||!["EAN8","EAN13","UPCA","UPCE","ITF","ITF14","Code128","DataMatrix","GS1","GTIN","manual","private","QRCode"].includes(format))return fail("invalid-format")
  const text=format==="manual"||format==="private"?input.trim():input
  if(!text)return fail("empty")
  if(/^GMCOUNT:/i.test(text))return fail("count-sheet")
  if(format==="QRCode"||/^[a-z][a-z0-9+.-]*:/i.test(text)&&!/^\]C1|^\]d2/.test(text))return fail("unsupported")
  if(format==="GS1"||(format==="manual"&&(text.startsWith("(01)")||text.startsWith("]C1")||text.startsWith("]d2"))))return normalizeGS1(text)
  const internal=text.match(internalPattern)
  if(internal){
    if(format!=="manual"&&format!=="Code128")return fail("invalid-format")
    return {ok:true,identity:{kind:"internal",canonical:text,format,entity:prefixes[internal[1] as keyof typeof prefixes],requiresQuantity:false}}
  }
  if(/^GM-/i.test(text))return fail("invalid-format")
  if(format==="private")return privateIdentity(text,format,context)
  if(format==="Code128")return privateIdentity(text,format,context)
  if(format==="DataMatrix")return fail("unsupported")
  if(!/^[0-9]+$/.test(text))return fail("invalid-format")
  if(format==="UPCE"){
    const expanded=expandUPCE(text)
    return expanded?gtin(expanded,format,context):fail("invalid-checksum")
  }
  if(format==="EAN8"&&text.length!==8||format==="EAN13"&&text.length!==13||format==="UPCA"&&text.length!==12||(format==="ITF"||format==="ITF14")&&text.length!==14)return fail("invalid-format")
  if(format==="manual"&&text.length===8){
    const ean=validGTIN(text),upc=expandUPCE(text)
    if(ean&&upc&&text.padStart(14,"0")!==upc.padStart(14,"0"))return fail("ambiguous-format")
    if(upc&&!ean)return gtin(upc,"UPCE",context)
  }
  if(![8,12,13,14].includes(text.length))return fail("invalid-format")
  return gtin(text,format,context)
}

/** Supported GS1 element strings only: exact AI and length, FNC1 delimiters on
 * variable fields, no guessing, no URL or unsupported identifiers. GS1 AI
 * definitions: https://ref.gs1.org/ai/ */
type AIField={id:string;value:string}
const fixedLength=(id:string)=>id==="01"?14:id==="17"||id==="15"?6:/^(310|320)[0-5]$/.test(id)?6:null
const varMax=(id:string)=>id==="10"?20:id==="30"||id==="37"?8:null
function parseGS1(input:string):AIField[]|null{
  const text=input.replace(/^\]C1|^\]d2/,"").replace(/^\x1d/,"")
  if(!text||text.length>256)return null
  const out:AIField[]=[]
  if(text.startsWith("(")){
    const parts=[...text.matchAll(/\((\d{2,4})\)([^()]*)/g)]
    if(!parts.length||parts.map(p=>p[0]).join("")!==text)return null
    for(const p of parts)out.push({id:p[1],value:p[2]})
  }else{
    for(let i=0;i<text.length;){
      const id=/^(310|320)[0-5]/.test(text.slice(i))?text.slice(i,i+4):text.slice(i,i+2)
      const n=fixedLength(id),max=varMax(id)
      i+=id.length
      if(n!==null){out.push({id,value:text.slice(i,i+n)});i+=n}
      else if(max!==null){const end=text.indexOf("\x1d",i);out.push({id,value:text.slice(i,end<0?undefined:end)});i=end<0?text.length:end+1}
      else return null
    }
  }
  const seen=new Set<string>()
  for(const {id,value} of out){
    if(seen.has(id))return null;seen.add(id)
    const n=fixedLength(id),max=varMax(id)
    if(n!==null){if(value.length!==n||!/^\d+$/.test(value))return null}
    else if(max!==null){if(!value||value.length>max||!(id==="10"?/^[A-Za-z0-9._/-]+$/:/^\d+$/).test(value))return null}
    else return null
  }
  return out
}
function validGS1Date(s:string):boolean{
  // GS1 YYMMDD stays an opaque date string; don't infer century or day.
  const month=Number(s.slice(2,4)),day=Number(s.slice(4,6))
  if(month<1||month>12||day<0)return false
  if(day===0)return true // month precision, no day invented
  const year=2000+Number(s.slice(0,2))
  return day<=new Date(Date.UTC(year,month,0)).getUTCDate()
}
export function normalizeGS1(text:string):BarcodeNormalization{
  const fields=parseGS1(text)
  if(!fields||fields[0]?.id!=="01")return fail("unsupported-gs1")
  const normalized=gtin(fields[0].value,"GS1")
  if(!normalized.ok)return normalized
  if(normalized.identity.kind!=="gtin")return fail("unsupported-gs1")
  const details:GS1Details={}
  for(const {id,value} of fields.slice(1)){
    if(id==="10")details.lot=value
    else if(id==="17"||id==="15"){
      if(!validGS1Date(value))return fail("invalid-format")
      if(id==="17")details.expiry=value;else details.bestBefore=value
    }else if(id==="30"||id==="37"){
      if(details.count!==undefined||Number(value)<=0)return fail("invalid-format")
      details.count=Number(value)
    }else if(/^(310|320)[0-5]$/.test(id)){
      if(details.weight||Number(value)<=0)return fail("invalid-format")
      details.weight={value:Number(value)/10**Number(id[3]),unit:id.startsWith("310")?"kilogramos":"libras"}
    }else return fail("unsupported-gs1")
  }
  return {ok:true,identity:{...normalized.identity,gs1:details,requiresQuantity:normalized.identity.requiresQuantity||details.weight!==undefined||details.count!==undefined}}
}

export function barcodeIdentityKey(identity:BarcodeIdentity):string{
  return JSON.stringify([identity.kind,identity.canonical,identity.kind==="private"?identity.providerId:null,identity.kind==="private"?identity.market:null,identity.kind==="gtin"?identity.gs1??null:null,identity.requiresQuantity])
}
