"use client"

import { useEffect,useMemo,useRef,useState,useId,type ReactNode } from "react"
import { v4 as uuid } from "uuid"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle } from "@/components/ui/dialog"
import { useLanguage } from "@/contexts/language-context"
import { OCR_LANG } from "@/lib/recipe-import/ocr-constants"
import { documentKind } from "@/lib/file-text"
import { getUnitLabel } from "@/lib/ingredient-labels"
import { CURRENCY_OPTIONS } from "@/lib/currency"
import { getPackageContent } from "@/lib/beverage"
import { RECEIPT_REVIEW_COPY,receiptReviewIssue } from "@/lib/i18n/receipt-review-copy"
import { parseReceivingReceipt,type ReceiptDocumentSummary,type ReceiptSourcePage } from "@/lib/receiving-receipt"
import type { ReceiptReadProgress } from "@/lib/receipt-document"
import {
  emptyReceiptReviewRow,receiptReviewRowFromOcr,receiptSuggestedQuantity,receiptReviewNumber,prepareReceiptReviewDraft,
  type ReceiptReviewRow,type ReceiptReviewDraft,type ReceiptReviewValidationCode,type ReceiptReviewValidationIssue,type ReceiptReviewCommitStatus,
} from "@/lib/receipt-review-draft"
import type { Ingredient } from "@/types/ingredient"

export type { ReceiptReviewDraft,ReceiptReviewCommitStatus } from "@/lib/receipt-review-draft"
export interface ReceiptReviewScannedSelection{
  ingredientId:string;quantity:number;unit:string
  package?:{presentationId:string;packageQuantity:number;packageContent:number;packageUnit:string}
}
export interface ReceiptOcrReviewDialogProps{
  open:boolean
  onOpenChange:(open:boolean)=>void
  ingredients:readonly Ingredient[]
  suppliers?:readonly {id:string;name:string}[]
  businessCurrency:string
  allowCosts:boolean
  allowOcr:boolean
  taxToCost?:number
  /** Optional contextual scanner adapter: returns only an explicitly selected base quantity. */
  onScan?:()=>Promise<ReceiptReviewScannedSelection|null>
  renderScanner?:(stage:(lines:readonly ReceiptReviewScannedSelection[])=>boolean,context:{supplierId:string|null;market:string|null})=>ReactNode
  onConfirm:(draft:ReceiptReviewDraft)=>Promise<ReceiptReviewCommitStatus>
}
type DraftDocument={
  id:string;operationId:string;labelNumber:number;pages:ReceiptSourcePage[];summary:ReceiptDocumentSummary|null
  rows:ReceiptReviewRow[];supplierId:string|null;currency:string|null;reference:string;reviewed:boolean
}
const manualDocument=():DraftDocument=>({id:uuid(),operationId:uuid(),labelNumber:0,pages:[],summary:null,rows:[],supplierId:null,currency:null,reference:"",reviewed:false})
const emptySuppliers:readonly {id:string;name:string}[]=[]
const formatAmount=(n:number|null)=>n===null?"—":String(Math.round(n*100)/100)

function IngredientPicker({ingredients,value,onChange,disabled,label}:{ingredients:readonly Ingredient[];value:string;onChange:(i:Ingredient)=>void;disabled:boolean;label:string}){
  const {language}=useLanguage(),copy=RECEIPT_REVIEW_COPY[language]
  const [open,setOpen]=useState(false),[search,setSearch]=useState("")
  const chosen=ingredients.find(i=>i.id===value)
  const normalized=(s:string)=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"")
  const candidates=useMemo(()=>{
    const q=normalized(search.trim())
    const matches=ingredients.filter(i=>!q||normalized(i.name+" "+(i.supplier||"")+" "+i.id).includes(q))
    return [...matches].sort((a,b)=>a.name.localeCompare(b.name))
  },[ingredients,search])
  // A virtual-ish progressive search list: never hides catalog entries behind a fixed result cap.
  const [limit,setLimit]=useState(40)
  useEffect(()=>setLimit(40),[search,open])
  const pickerId=useId()
  return <div className="space-y-2">
    <Button type="button" variant="outline" aria-label={label} role="combobox" aria-expanded={open} aria-controls={pickerId} disabled={disabled} onClick={()=>setOpen(v=>!v)} className="w-full justify-start font-normal min-w-0">
      <span className="truncate">{chosen?`${chosen.name} · ${getUnitLabel(chosen.unit,language)}`:copy.pick}</span>
    </Button>
    {open&&<div className="rounded-md border border-border p-2 space-y-1">
      <Input value={search} onChange={e=>setSearch(e.target.value)} placeholder={copy.search} aria-label={copy.search}/>
      <div id={pickerId} role="listbox" aria-label={label} className="max-h-60 overflow-y-auto space-y-1">
        {!candidates.length&&<p className="text-sm text-muted-foreground p-2">{copy.notFound}</p>}
        {candidates.slice(0,limit).map(i=><Button type="button" data-receipt-ingredient-option={i.id} key={i.id} variant={value===i.id?"selected":"ghost"} role="option" aria-selected={value===i.id} onClick={()=>{onChange(i);setOpen(false);setSearch("")}} className="w-full h-auto min-h-9 justify-start text-left whitespace-normal p-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate">{i.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{getUnitLabel(i.unit,language)}{i.supplier?` · ${i.supplier}`:""} · {i.id.slice(-6)}</span>
          </span>
        </Button>)}
      </div>
      {candidates.length>limit&&<Button type="button" variant="outline" size="sm" onClick={()=>setLimit(n=>n+40)} className="w-full">+ {Math.min(40,candidates.length-limit)} ({limit}/{candidates.length})</Button>}
    </div>}
  </div>
}

export function ReceiptOcrReviewDialog({open,onOpenChange,ingredients,suppliers=emptySuppliers,businessCurrency,allowCosts,allowOcr,taxToCost,onScan,renderScanner,onConfirm}:ReceiptOcrReviewDialogProps){
  const {language}=useLanguage(),copy=RECEIPT_REVIEW_COPY[language]
  const [docs,setDocs]=useState<DraftDocument[]>(()=>[manualDocument()])
  const [selected,setSelected]=useState<string|null>(null)
  const [combine,setCombine]=useState(false)
  const [progress,setProgress]=useState<ReceiptReadProgress|null>(null)
  const [reading,setReading]=useState(false)
  const [scanning,setScanning]=useState(false)
  const [saving,setSaving]=useState(false)
  const [outcome,setOutcome]=useState<"error"|"uncertain"|null>(null)
  const [readError,setReadError]=useState<string|null>(null)
  const [validation,setValidation]=useState<ReceiptReviewValidationIssue[]>([])
  const controller=useRef<AbortController|null>(null)
  const generation=useRef(0),working=useRef(false),commitLock=useRef(false)
  const frozen=useRef<{draft:ReceiptReviewDraft;docId:string;callback:ReceiptOcrReviewDialogProps["onConfirm"]}|null>(null)
  const inputRef=useRef<HTMLInputElement|null>(null)
  const revision=useRef(0)
  const doc=docs.find(d=>d.id===selected)??docs[0]
  const disabled=reading||scanning||saving||outcome==="uncertain"
  const live=useRef({open,doc,disabled,ingredients,suppliers})
  live.current={open,doc,disabled,ingredients,suppliers}
  const expectedScannerRevision=revision.current

  useEffect(()=>{
    if(open)return
    generation.current++;revision.current++;controller.current?.abort();controller.current=null;working.current=false
    setReading(false);setProgress(null);setScanning(false)
    // An uncertain submitted operation cannot be silently replaced or retried with new data.
    if(!frozen.current){setDocs([manualDocument()]);setSelected(null);setValidation([]);setReadError(null);setOutcome(null);setCombine(false)}
  },[open])
  useEffect(()=>()=>{generation.current++;controller.current?.abort()},[])
  useEffect(()=>{if(!allowOcr)controller.current?.abort()},[allowOcr])

  const edit=(change:(d:DraftDocument)=>DraftDocument,id=doc?.id)=>{
    if(!id||disabled)return
    revision.current++
    setDocs(prev=>prev.map(d=>d.id===id?{...change(d),reviewed:false,...(outcome==="error"?{operationId:uuid()}:{} )}:d))
    setValidation([]);if(outcome==="error")setOutcome(null)
  }
  const patchRow=(rowId:string,patch:Partial<ReceiptReviewRow>)=>edit(d=>({...d,rows:d.rows.map(r=>r.id===rowId?{...r,...patch}:r)}))
  const chooseIngredient=(row:ReceiptReviewRow,i:Ingredient)=>patchRow(row.id,{ingredientId:i.id,selectedUnit:i.unit,quantity:"",unitCost:"",taxRate:"",package:undefined})
  const addManual=()=>edit(d=>({...d,rows:[...d.rows,emptyReceiptReviewRow(uuid())]}))

  const handleFiles=async(files:File[])=>{
    if(!allowOcr||!files.length||working.current||commitLock.current||disabled)return
    working.current=true;const run=++generation.current
    const abort=new AbortController();controller.current=abort
    setReading(true);setReadError(null);setProgress(null)
    try{
      const {readReceiptDocuments}=await import("@/lib/receipt-document")
      const lang=OCR_LANG[language]||"spa",latin=lang==="chi_sim"?"eng":lang
      const group=combine&&files.every(f=>documentKind(f)==="image")?files.map(()=>"same-photos"):undefined
      const raw=await readReceiptDocuments(files,{ocrLang:lang,fallbackLatin:latin,signal:abort.signal,documentGroupByFile:group,onProgress:p=>{if(run===generation.current&&!abort.signal.aborted)setProgress(p)}})
      if(run!==generation.current||abort.signal.aborted)return
      const prefix=uuid(),pages=raw.map(p=>({...p,id:`${prefix}:${p.id}`,documentId:`${prefix}:${p.documentId}`}))
      const parsed=parseReceivingReceipt(pages,{businessCurrency})
      const newDocs:DraftDocument[]=parsed.documents.map((summary,index)=>({id:summary.documentId,operationId:uuid(),labelNumber:index+1,pages:pages.filter(p=>p.documentId===summary.documentId),summary,rows:parsed.lines.filter(l=>l.documentId===summary.documentId).map(receiptReviewRowFromOcr),supplierId:null,currency:null,reference:summary.referenceSuggestion||"",reviewed:false}))
      revision.current++
      setDocs(prev=>[...prev.filter(d=>d.pages.length>0||d.rows.length>0),...newDocs])
      setSelected(newDocs[0]?.id??null)
    }catch(error){
      if(run!==generation.current||abort.signal.aborted)return
      const code=typeof error==="object"&&error&&"code" in error?String(error.code):""
      setReadError(code==="page_limit"||code==="file_limit"?copy.pageLimit:code.includes("size_limit")?copy.sizeLimit:code==="unsupported_file"?copy.unsupported:copy.readFailed)
    }finally{
      if(run===generation.current){working.current=false;controller.current=null;setReading(false);setProgress(null)}
    }
  }
  const cancelRead=()=>controller.current?.abort()
  const stage=(selections:readonly ReceiptReviewScannedSelection[]):boolean=>{
    const current=live.current
    if(!current.open||current.disabled||working.current||commitLock.current||frozen.current||revision.current!==expectedScannerRevision||
      current.doc?.id!==doc.id||current.doc?.operationId!==doc.operationId||current.doc?.supplierId!==doc.supplierId||
      !selections.length||current.doc.rows.length+selections.length>2000)return false
    const stageRows:ReceiptReviewRow[]=[]
    for(const result of selections){
      const i=current.ingredients.find(x=>x.id===result.ingredientId)
      if(!i||i.unit!==result.unit||!Number.isFinite(result.quantity)||result.quantity<=0||result.quantity>1e9)return false
      stageRows.push({...emptyReceiptReviewRow(uuid()),origin:"scan",ingredientId:i.id,selectedUnit:i.unit,quantity:String(result.quantity),package:result.package})
    }
    const check=prepareReceiptReviewDraft({operationId:doc.operationId,rows:stageRows,ingredients:current.ingredients,suppliers:current.suppliers,supplierId:doc.supplierId,currency:null,allowCosts:false,reviewed:true,sourceDocumentCount:0})
    if(!check.ok)return false
    revision.current++
    setDocs(prev=>prev.map(d=>d.id===doc.id?{...d,rows:[...d.rows,...stageRows],reviewed:false}:d))
    setValidation([]);setOutcome(null)
    return true
  }
  const runScan=async()=>{
    if(!onScan||disabled||working.current)return
    const docId=doc.id,run=++generation.current
    working.current=true;setScanning(true);setReadError(null)
    try{
      const result=await onScan()
      if(!result||run!==generation.current)return
      const i=ingredients.find(x=>x.id===result.ingredientId)
      if(!i||i.unit!==result.unit||!Number.isFinite(result.quantity)||result.quantity<=0){setReadError(copy.invalidQty);return}
      // Stage only: never a stock/purchase write from scanning.
      const row:ReceiptReviewRow={...emptyReceiptReviewRow(uuid()),origin:"scan",ingredientId:i.id,selectedUnit:i.unit,quantity:String(result.quantity),package:result.package}
      const check=prepareReceiptReviewDraft({operationId:doc.operationId,rows:[row],ingredients:live.current.ingredients,suppliers:live.current.suppliers,supplierId:doc.supplierId,currency:null,allowCosts:false,reviewed:true,sourceDocumentCount:0})
      if(!check.ok){setReadError(copy.invalidPackage);return}
      revision.current++
      setDocs(prev=>prev.map(d=>d.id===docId?{...d,rows:[...d.rows,row],reviewed:false}:d))
    }catch{if(run===generation.current)setReadError(copy.readFailed)}
    finally{if(run===generation.current){working.current=false;setScanning(false)}}
  }

  const submit=async()=>{
    if(commitLock.current||working.current||!doc)return
    let snapshot=frozen.current
    if(!snapshot){
      const checked=prepareReceiptReviewDraft({operationId:doc.operationId,rows:doc.rows,ingredients,suppliers,supplierId:doc.supplierId,currency:doc.currency,allowCosts,reviewed:doc.reviewed,sourceDocumentCount:doc.pages.length?1:0,reference:doc.reference,taxToCost})
      if(!checked.ok){setValidation(checked.issues);return}
      snapshot={draft:checked.draft,docId:doc.id,callback:onConfirm}
      frozen.current=snapshot
    }
    revision.current++;commitLock.current=true;setSaving(true);setValidation([])
    let status:ReceiptReviewCommitStatus["status"]
    try{status=(await snapshot.callback(snapshot.draft)).status}
    catch{status="uncertain"}
    finally{commitLock.current=false;setSaving(false)}
    if(status==="confirmed"){
      frozen.current=null;setOutcome(null);setReadError(null)
      const remaining=docs.filter(d=>d.id!==snapshot!.docId)
      if(remaining.length){setDocs(remaining);setSelected(remaining[0].id)}
      else {setDocs([manualDocument()]);setSelected(null);onOpenChange(false)}
    }else if(status==="error"){
      frozen.current=null;setOutcome("error")
    }else setOutcome("uncertain")
  }
  const close=(next:boolean)=>{
    if(!next&&(commitLock.current||outcome==="uncertain"||frozen.current))return
    if(!next){generation.current++;revision.current++;controller.current?.abort();working.current=false}
    onOpenChange(next)
  }

  const validationLabel=(code:ReceiptReviewValidationCode)=>({
    empty:copy.noItems,ingredient:copy.missingIngredient,quantity:copy.invalidQty,price:copy.invalidPrice,tax:copy.invalidTax,currency:copy.selectCurrency,supplier:copy.invalidSupplier,package:copy.invalidPackage,reference:copy.invalidReference,review:copy.reviewMissing,
  })[code]
  const currencies=[...new Set([businessCurrency,...CURRENCY_OPTIONS.map(c=>c.code),doc?.summary?.currencySuggestion??""].filter(x=>/^[A-Z]{3}$/.test(x)))]
  const included=doc?.rows.filter(r=>!r.excluded)??[]
  const unknown=allowCosts?included.filter(r=>r.unitCost.trim()===""||receiptReviewNumber(r.unitCost)===null).length:included.length
  const known=included.reduce((sum,r)=>{
    if(!allowCosts)return sum
    const q=receiptReviewNumber(r.quantity),c=r.unitCost.trim()?receiptReviewNumber(r.unitCost):null
    return q!==null&&c!==null?sum+q*c:sum
  },0)
  const summary=doc?.summary
  return <Dialog open={open} onOpenChange={close}>
    <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto grid-cols-[minmax(0,1fr)]" data-testid="receipt-ocr-review" onEscapeKeyDown={e=>{if(saving||outcome==="uncertain")e.preventDefault()}} onPointerDownOutside={e=>{if(saving||outcome==="uncertain")e.preventDefault()}}>
      <DialogHeader><DialogTitle>{copy.title}</DialogTitle><DialogDescription>{copy.desc}</DialogDescription></DialogHeader>
      {doc&&<div className="space-y-4 min-w-0">
        <section className="rounded-lg border border-border p-3 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            {allowOcr&&<><Button type="button" variant="outline" disabled={disabled} onClick={()=>inputRef.current?.click()}>{copy.files}</Button>
            <input ref={inputRef} data-testid="receipt-ocr-file" type="file" multiple accept="application/pdf,image/*,.txt" aria-label={copy.files} className="hidden" onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value="";void handleFiles(files)}}/></>}
            {renderScanner&&!disabled&&renderScanner(stage,{supplierId:doc.supplierId,market:null})}
            {!renderScanner&&onScan&&<Button type="button" variant="outline" disabled={disabled} onClick={()=>void runScan()}>{copy.scan}</Button>}
            <Button type="button" variant="outline" disabled={disabled} onClick={addManual}>{copy.add}</Button>
          </div>
          {!allowOcr&&<p data-testid="receipt-ocr-locked" className="text-xs text-muted-foreground">{copy.ocrLocked}</p>}
          {allowOcr&&<><p className="text-xs text-muted-foreground">{copy.local}</p>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={combine} disabled={disabled} onChange={e=>setCombine(e.target.checked)} className="mt-1"/> {copy.combine}</label></>}
          {reading&&<div className="space-y-2" role="status">
            <p className="text-sm">{progress?copy.progress.replace("{file}",String(progress.fileIndex+1)).replace("{page}",String(progress.pageNumber)).replace("{section}",String(progress.sectionNumber)):copy.files}</p>
            <progress className="w-full h-3" max={1} value={progress?.fraction??0}/>
            <Button type="button" variant="outline" onClick={cancelRead}>{copy.cancelRead}</Button>
          </div>}
          {readError&&<p role="alert" className="text-sm text-destructive">{readError}</p>}
        </section>

        {docs.length>1&&<div className="space-y-1">
          <Label htmlFor="receipt-review-doc">{copy.docs}</Label>
          <select id="receipt-review-doc" className="w-full rounded-md border border-input bg-background p-2 text-sm" disabled={disabled} value={doc.id} onChange={e=>{revision.current++;setSelected(e.target.value);setValidation([]);setOutcome(null)}}>
            {docs.map((d,i)=><option key={d.id} value={d.id}>{d.pages.length?copy.doc.replace("{n}",String(i+1)):copy.manual}{d.reference?` · ${d.reference}`:""}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">{copy.sourceDocs}</p>
        </div>}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="receipt-review-supplier">{copy.supplier}</Label>
            <select id="receipt-review-supplier" value={doc.supplierId??""} disabled={disabled} onChange={e=>edit(d=>({...d,supplierId:e.target.value||null}))} className="w-full rounded-md border border-input bg-background p-2 text-sm">
              <option value="">{copy.unknownSupplier}</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {summary?.supplierSuggestion&&<p className="text-xs text-muted-foreground">{copy.suggestion}: {summary.supplierSuggestion}</p>}
          </div>
          {allowCosts&&<div className="space-y-1"><Label htmlFor="receipt-review-currency">{copy.currency}</Label>
            <Input id="receipt-review-currency" list="receipt-review-currency-list" value={doc.currency??""} maxLength={3} placeholder={copy.unknownCurrency} disabled={disabled} onChange={e=>edit(d=>({...d,currency:e.target.value.toUpperCase()||null}))}/>
            <datalist id="receipt-review-currency-list">{currencies.map(c=><option key={c} value={c}/>)}</datalist>
            {summary?.currencySuggestion&&<p className="text-xs text-muted-foreground">{copy.suggestion}: {summary.currencySuggestion}</p>}
            {doc.currency&&doc.currency!==businessCurrency&&<p className="text-xs text-warning">{copy.foreign}</p>}
          </div>}
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="receipt-review-reference">{copy.reference}</Label><Input id="receipt-review-reference" value={doc.reference} maxLength={200} disabled={disabled} onChange={e=>edit(d=>({...d,reference:e.target.value}))}/><p className="text-xs text-muted-foreground">{copy.referenceHelp}</p></div>
        </div>

        {summary&&<section className="space-y-2 rounded-lg border border-border p-3">
          <p data-testid="receipt-ocr-pages" data-page-count={doc.pages.length} className="text-xs text-muted-foreground">{copy.readPages.replace("{count}",String(doc.pages.length))}</p>
          {allowCosts&&<div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
            {([[copy.printedSubtotal,summary.subtotal],[copy.printedTotal,summary.total],[copy.printedTax,summary.tax],[copy.printedDiscount,summary.discount],[copy.printedCharges,summary.charges],[copy.difference,summary.discrepancy]] as [string,number|null][]).map(([label,n])=><div key={label} className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p data-testid={label===copy.difference?"receipt-ocr-discrepancy":undefined} className="font-medium tabular-nums break-words">{formatAmount(n)}</p></div>)}
          </div>}
          {summary.issues.length>0&&<div className="space-y-1"><p className="text-sm font-medium">{copy.warnings}</p><ul className="list-disc pl-5 text-xs text-warning">{[...new Set(summary.issues.map(i=>receiptReviewIssue(language,i)))].map(txt=><li key={txt}>{txt}</li>)}</ul></div>}
          {allowCosts&&doc.pages.map(page=>page.textLayer&&<details key={page.id} className="text-xs"><summary className="cursor-pointer">{copy.mixedText} · {copy.page} {page.pageNumber}</summary><pre className="whitespace-pre-wrap break-all max-h-40 overflow-auto">{page.textLayer}</pre></details>)}
        </section>}

        <div className="space-y-3">
          {doc.rows.length===0&&<p className="text-sm text-muted-foreground">{copy.noRows}</p>}
          {doc.rows.map((row,index)=>{
            const i=ingredients.find(item=>item.id===row.ingredientId)
            const suggestion=receiptSuggestedQuantity(row.source,i?.unit??"")
            const packageContent=i?.presentation?getPackageContent(i):0
            return <section key={row.id} data-receipt-review-row={row.id} className={`space-y-2 rounded-lg border border-border p-3 min-w-0 ${row.excluded?"opacity-70":""}`}>
              <div className="flex justify-between gap-2 items-start"><p className="min-w-0 break-words font-medium text-sm">{index+1}. {row.source?.name||i?.name||copy.ingredient}</p>
                {row.origin==="manual"?<Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={()=>edit(d=>({...d,rows:d.rows.filter(r=>r.id!==row.id)}))}>{copy.remove}</Button>:<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>patchRow(row.id,{excluded:!row.excluded})}>{row.excluded?copy.include:copy.exclude}</Button>}
              </div>
              {row.source&&<div className="space-y-1">
                <p className="text-xs text-muted-foreground">{copy.suggestion}: {row.source.quantity??"—"} {row.source.quantityUnit?getUnitLabel(row.source.quantityUnit,language):""}{row.source.packageContent&&row.source.packageUnit?` · ${row.source.packageContent} ${getUnitLabel(row.source.packageUnit,language)}/${getUnitLabel("unidad",language)}`:""}</p>
                {allowCosts&&<details className="text-xs"><summary className="cursor-pointer">{copy.source} · {copy.page} {doc.pages.find(p=>p.id===row.source?.source.pageId)?.pageNumber??"—"} · {copy.line} {row.source.source.lineNumber}</summary><pre className="whitespace-pre-wrap break-all">{row.source.source.raw}</pre></details>}
                {!!row.source.issues.length&&<p className="text-xs text-warning">{[...new Set(row.source.issues.map(code=>receiptReviewIssue(language,code)))].join(" · ")}</p>}
              </div>}
              {!row.excluded&&<>
                <IngredientPicker ingredients={ingredients} value={row.ingredientId} label={`${copy.ingredient} ${index+1}`} disabled={disabled} onChange={ing=>chooseIngredient(row,ing)}/>
                {i&&packageContent>0&&<p className="text-xs text-muted-foreground">{copy.currentPack}: {i.presentation} · {packageContent} {getUnitLabel(i.unit,language)}</p>}
                {suggestion&&<div className="space-y-1"><Button type="button" variant="outline" size="sm" className="min-h-9 h-auto w-full whitespace-normal text-left justify-start" disabled={disabled} onClick={()=>patchRow(row.id,{quantity:String(suggestion.quantity),package:undefined})}>{copy.useSuggestion}: {suggestion.fromQuantity} {suggestion.packageContent&&suggestion.packageUnit?`× ${suggestion.packageContent} ${getUnitLabel(suggestion.packageUnit,language)}`:getUnitLabel(suggestion.fromUnit,language)} = {suggestion.quantity} {getUnitLabel(suggestion.targetUnit,language)}</Button><p className="text-xs text-muted-foreground">{copy.packageHelp}</p></div>}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="space-y-1"><Label htmlFor={`rec-q-${row.id}`}>{copy.quantity} {i?`(${getUnitLabel(i.unit,language)})`:""}</Label><Input id={`rec-q-${row.id}`} type="text" inputMode="decimal" value={row.quantity} disabled={disabled||!i} onChange={e=>patchRow(row.id,{quantity:e.target.value,package:undefined})}/></div>
                  {allowCosts&&<><div className="space-y-1"><Label htmlFor={`rec-price-${row.id}`}>{copy.price}</Label><Input id={`rec-price-${row.id}`} type="text" inputMode="decimal" value={row.unitCost} disabled={disabled||!i} onChange={e=>patchRow(row.id,{unitCost:e.target.value})}/></div>
                  <div className="space-y-1"><Label htmlFor={`rec-tax-${row.id}`}>{copy.tax}</Label><Input id={`rec-tax-${row.id}`} type="text" inputMode="decimal" value={row.taxRate} disabled={disabled||!i} onChange={e=>patchRow(row.id,{taxRate:e.target.value})}/></div></>}
                </div>
                {allowCosts&&<p className="text-xs text-muted-foreground">{copy.priceHelp}</p>}
                {validation.filter(v=>v.rowId===row.id).map((v,n)=><p key={n} role="alert" className="text-xs text-destructive">{validationLabel(v.code)}</p>)}
              </>}
            </section>
          })}
        </div>

        <div className="rounded-lg border border-border p-3 space-y-2">
          {allowCosts?<div className="flex items-center justify-between text-sm"><span>{copy.known}</span><strong className="tabular-nums">{formatAmount(known)} {doc.currency??""}</strong></div>:<p className="text-xs text-muted-foreground">{copy.costHidden}</p>}
          {allowCosts&&<p className="text-xs text-muted-foreground">{copy.unknownPrice}: {unknown}</p>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={doc.reviewed} disabled={disabled} onChange={e=>{revision.current++;const checked=e.target.checked;setDocs(prev=>prev.map(d=>d.id===doc.id?{...d,reviewed:checked}:d));setValidation([])}} className="mt-1"/> {copy.review}</label>
        </div>
        {validation.filter(v=>!v.rowId).map((v,n)=><p key={n} role="alert" className="text-sm text-destructive">{validationLabel(v.code)}</p>)}
        {outcome==="error"&&<p role="alert" className="text-sm text-destructive">{copy.error}</p>}
        {outcome==="uncertain"&&<p role="alert" className="text-sm text-warning">{copy.uncertain}</p>}
      </div>}
      <DialogFooter><Button type="button" variant="outline" disabled={saving||outcome==="uncertain"} onClick={()=>close(false)}>{copy.close}</Button>
      <Button type="button" data-testid="receipt-ocr-confirm" disabled={reading||scanning||saving} onClick={()=>void submit()}>{saving?copy.saving:outcome==="uncertain"?copy.retry:copy.confirm}</Button></DialogFooter>
    </DialogContent>
  </Dialog>
}
