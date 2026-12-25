/** Best-effort diagnostic metrics: no barcode, photo, product, prices, document or customer fields.
 * This signal is not an entitlement check, financial audit or evidence of a committed transaction. */
export const SCAN_CONTEXTS = ["ingredients","purchases","inventory","sales","pos","receipt"] as const
export const SCAN_OUTCOMES = ["started","read","confirmed","rejected","duplicate","cancelled","error"] as const
export const SCAN_METHODS = ["camera","photo","keyboard","ocr","manual"] as const
export const SCAN_ERRORS = ["permission","decode","unavailable","network","conflict","invalid","unknown"] as const
export type ScannerMetric = {
  context: typeof SCAN_CONTEXTS[number]
  outcome: typeof SCAN_OUTCOMES[number]
  method: typeof SCAN_METHODS[number]
  businessId?: string|null
  count?: number
  durationMs?: number
  error?: typeof SCAN_ERRORS[number]
}
const has = <T extends readonly string[]>(list:T,value:unknown):value is T[number] => typeof value==="string" && list.includes(value)
const keys = new Set(["context","outcome","method","businessId","count","durationMs","error"])
export function parseScannerMetric(value:unknown): ScannerMetric|null {
  if(!value||typeof value!=="object"||Array.isArray(value))return null
  const p=value as Record<string,unknown>
  if(Object.keys(p).some(k=>!keys.has(k)))return null
  if(!has(SCAN_CONTEXTS,p.context)||!has(SCAN_OUTCOMES,p.outcome)||!has(SCAN_METHODS,p.method))return null
  if(p.error!==undefined&&!has(SCAN_ERRORS,p.error))return null
  if(p.count!==undefined&&(!Number.isSafeInteger(p.count)||Number(p.count)<1||Number(p.count)>1000))return null
  if(p.durationMs!==undefined&&(!Number.isSafeInteger(p.durationMs)||Number(p.durationMs)<0||Number(p.durationMs)>600000))return null
  if(p.businessId!==undefined&&p.businessId!==null&&(typeof p.businessId!=="string"||!p.businessId.trim()||p.businessId.length>120||/[\u0000-\u001f]/.test(p.businessId)))return null
  return {context:p.context,outcome:p.outcome,method:p.method,businessId:typeof p.businessId==="string"&&p.businessId!=="main"?p.businessId:null,count:p.count===undefined?1:Number(p.count),...(p.durationMs!==undefined?{durationMs:Number(p.durationMs)}:{}),...(p.error!==undefined?{error:p.error as ScannerMetric["error"]}:{})}
}
/** Coarse browser family, never persist the full user agent. */
export function scannerBrowserFamily(ua:string):"edge"|"chrome"|"safari"|"firefox"|"other" {
  if(/Edg(e|A|iOS)?\//i.test(ua))return "edge"
  if(/Firefox\/|FxiOS\//i.test(ua))return "firefox"
  if(/Chrome\/|CriOS\//i.test(ua))return "chrome"
  if(/Safari\//i.test(ua))return "safari"
  return "other"
}
export function recordScannerMetric(metric:ScannerMetric):void {
  const validated=parseScannerMetric(metric)
  if(!validated||typeof window==="undefined"||navigator.onLine===false)return
  void fetch("/api/scanner/telemetry",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(validated),keepalive:true}).catch(()=>{})
}

export type ScannerMetricSummary = {windowDays:number;events:number;items:number;workspaces:number;confirmedWorkspaces:number;readEvents:number;confirmedEvents:number;rejectedEvents:number;duplicateEvents:number;errorEvents:number;durationAvgMs:number|null;breakdown:{dimension:string;label:string;events:number;items:number}[]}
const breakdownLabels:Record<string,readonly string[]>={context:SCAN_CONTEXTS,plan:["foodie","home-cook","chef-de-partie","sous-chef","chef-ejecutivo"],outcome:SCAN_OUTCOMES,method:SCAN_METHODS,error:SCAN_ERRORS,browser:["edge","chrome","safari","firefox","other"]}
const safeCount=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0
/** Defense-in-depth at admin boundary. Never relay arbitrary RPC fields. */
export function scannerMetricSummary(value:unknown):ScannerMetricSummary|null {
  if(!value||typeof value!=="object"||Array.isArray(value))return null
  const p=value as Record<string,unknown>
  const countKeys=["windowDays","events","items","workspaces","confirmedWorkspaces","readEvents","confirmedEvents","rejectedEvents","duplicateEvents","errorEvents"] as const
  if(!countKeys.every(k=>safeCount(p[k]))||Number(p.windowDays)<1||Number(p.windowDays)>90||(p.durationAvgMs!==null&&!safeCount(p.durationAvgMs))||!Array.isArray(p.breakdown))return null
  const breakdown:ScannerMetricSummary["breakdown"]=[]
  for(const row of p.breakdown){
    if(!row||typeof row.dimension!=="string"||!Object.hasOwn(breakdownLabels,row.dimension)||typeof row.label!=="string"||!breakdownLabels[row.dimension].includes(row.label)||!safeCount(row.events)||!safeCount(row.items))return null
    breakdown.push({dimension:row.dimension,label:row.label,events:row.events,items:row.items})
  }
  return {...Object.fromEntries(countKeys.map(k=>[k,p[k]])),durationAvgMs:p.durationAvgMs,breakdown} as ScannerMetricSummary
}
