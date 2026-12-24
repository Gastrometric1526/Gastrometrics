"use client"

/**
 * Recibir una orden revisándola (docs/322): por cada producto, cuánto llegó y a qué precio lo
 * cobró el proveedor. Arriba se ve la diferencia en dinero contra lo pedido, con su «¿Cómo se
 * calcula?». Al confirmar, entra al inventario lo que llegó (no lo pedido) y a Finanzas lo
 * que se compró de verdad.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { ContextualScannerButton, type ScannerAdapter, type ScannerCandidate, type ScannerLookup } from "@/components/barcode/contextual-scanner"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NumericInput } from "@/components/ui/numeric-input"
import { CalcHelp } from "@/components/calc-help"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/utils"
import { getUnitLabel } from "@/lib/ingredient-labels"
import { lineKey, orderPurchaseValue, receiptLines, receiptSummary } from "@/lib/purchase-receipt"
import { cn } from "@/lib/utils"
import type { PurchaseOrder, PurchaseReceipt } from "@/types/purchase-order"

import { resolveCatalogBarcode } from "@/lib/storage/barcode-catalog"
import { catalogIdentity } from "@/lib/barcode-sale-adapter"
import type { BarcodeIdentity, PrivateCodeContext } from "@/lib/barcode/identity"
import type { BarcodeResolution } from "@/lib/barcode-catalog-contract"
import { applyScannedReceiptDraft, type ScannedReceiptLine } from "@/lib/scanned-receipt-draft"
import { crossesMassVolume, unitFactor } from "@/lib/unit-change"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { receiptScannerCopy } from "./purchase-receive-scanner-copy"

export type PurchaseScannerContext = {userId:string;businessId:string|null;active?:()=>boolean;privateContext?:PrivateCodeContext}
type PackSnapshot=NonNullable<PurchaseReceipt["lines"][number]["presentationSnapshot"]>
type MatchedLine={candidate:ScannerCandidate;key:string;ingredientId:string;presentation?:Omit<PackSnapshot,"packs">}
const validPositive=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>0&&n<=1e9
const physicalFactor=(from:string,to:string)=>crossesMassVolume(from,to)?null:unitFactor(from,to)
const orderFingerprint=(order:PurchaseOrder|null)=>order?JSON.stringify([order.id,order.status,order.supplier,order.tax,order.items.map((item,i)=>[lineKey(item,i),item.ingredientId,item.name,item.unit,item.totalQuantity,item.costPerUnit,item.supplier,item.presentation,item.presentationQuantity])]):""

/** The candidate id is a stable exact order line + current alias/presentation, not its name.
 * A duplicated ingredient produces multiple explicit choices, even for equal labels. */
function matchReceiptLines(order:PurchaseOrder,resolution:BarcodeResolution,code:BarcodeIdentity,lineLabel:string,displayUnit:(u:string)=>string):MatchedLine[] {
  if(resolution.status!=="matched"&&resolution.status!=="ambiguous")return []
  const keys=order.items.map(lineKey)
  if(new Set(keys).size!==keys.length)return []
  const found:MatchedLine[]=[]
  for(const match of resolution.matches){
    if(match.archived||match.canonical!==code.canonical||match.kind!==code.kind||!match.ingredientId||match.productId||match.recipeId||!match.ingredientUnit)continue
    for(const [index,item] of order.items.entries()){
      if(item.ingredientId!==match.ingredientId||!validPositive(physicalFactor(match.ingredientUnit,item.unit)))continue
      const key=keys[index]
      let factor:number|null=null
      let presentation:MatchedLine["presentation"]
      if(match.presentationId){
        if(!match.unit||!validPositive(match.content))continue
        const f=physicalFactor(match.unit,item.unit)
        if(!validPositive(f)||!validPositive(match.content*f))continue
        if(!code.requiresQuantity&&!match.requiresQuantity){
          factor=match.content*f
          presentation={id:match.presentationId,unit:match.unit,content:match.content}
        }
      }
      const label=lineLabel+" "+String(index+1)+" · "+item.name+" · "+String(item.totalQuantity)+" "+displayUnit(item.unit)
      const candidate:ScannerCandidate={id:JSON.stringify([key,match.aliasId,match.presentationId]),label,baseUnit:item.unit,factor,
        ...(presentation?{presentationId:presentation.id,presentation:String(presentation.content)+" "+displayUnit(presentation.unit)}:{})}
      found.push({candidate,key,ingredientId:match.ingredientId,presentation})
    }
  }
  return [...new Map(found.map(x=>[x.candidate.id,x])).values()]
}
function lookupFromMatches(resolution:BarcodeResolution,matches:MatchedLine[]):ScannerLookup {
  if(resolution.status==="archived"||resolution.status==="limit")return {kind:"unavailable",reason:resolution.status}
  if(resolution.status==="unknown")return {kind:"unknown"}
  return matches.length?{kind:matches.length===1?"matched":"ambiguous",candidates:matches.map(m=>m.candidate)}:{kind:"unavailable",reason:"scope"}
}

const fmtQty = (n: number) => String(Math.round(n * 1e6) / 1e6)

export function PurchaseReceiveDialog({
  order,
  open,
  onOpenChange,
  onConfirm,
  taxToCost: costShare,
  scanner,
  scannerContext,
}: {
  order: PurchaseOrder | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (receipt: PurchaseReceipt, operationId?:string) => void | Promise<void>
  /** Parte del impuesto que entra al costo (docs/439). */
  taxToCost?: number
  scanner?: ScannerAdapter
  scannerContext?: PurchaseScannerContext
}) {
  const { t, language } = useLanguage()
  const [qty, setQty] = useState<Record<string, number>>({})
  const [cost, setCost] = useState<Record<string, number>>({})
  const [invoice, setInvoice] = useState("")
  const [saving, setSaving] = useState(false)
  const [known,setKnown]=useState<Record<string,boolean>>({})
  const [enteredPrice,setEnteredPrice]=useState<Record<string,string>>({})
  const [staged,setStaged]=useState<Record<string,PackSnapshot|null>>({})
  const [reviewed,setReviewed]=useState(false)
  const [problem,setProblem]=useState<"uncertain"|"rejected"|null>(null)
  const frozen=useRef<{receipt:PurchaseReceipt;operationId:string;scopeKey:string}|null>(null)
  const submitting=useRef(false),mounted=useRef(true)
  const applied=useRef(new Set<string>())
  const copy=receiptScannerCopy[language]??receiptScannerCopy.es
  const fingerprint=orderFingerprint(order)
  const receiptScopeKey=JSON.stringify([scannerContext?.userId,scannerContext?.businessId??null,order?.id])
  const scopeKey=JSON.stringify([receiptScopeKey,fingerprint])
  const latest=useRef({open,order,scannerContext,scopeKey,receiptScopeKey,qty,cost,known,staged})
  latest.current={open,order,scannerContext,scopeKey,receiptScopeKey,qty,cost,known,staged}
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  useEffect(() => {
    if (!order || !open) return
    // A concurrent refresh of this order must not replace an ambiguous submitted receipt.
    if(frozen.current?.scopeKey===receiptScopeKey)return
    const q: Record<string, number> = {}
    const c: Record<string, number> = {}
    const kMap:Record<string,boolean>={},pMap:Record<string,string>={}
    order.items.forEach((item, i) => {
      const k = lineKey(item, i)
      q[k] = item.totalQuantity || 0
      c[k] = item.costPerUnit || 0
      kMap[k]=true
      pMap[k]=String(c[k])
    })
    setQty(q)
    setCost(c)
    setKnown(kMap);setEnteredPrice(pMap);setStaged({});setReviewed(false)
    setProblem(null);frozen.current=null;applied.current.clear()
    setInvoice("")
  // Reset only a newly opened or structurally changed order/scope, not each render.
  }, [scopeKey, open])

  const draft: PurchaseOrder | null = useMemo(() => {
    if (!order) return null
    return {
      ...order,
      receipt: {
        at: new Date().toISOString(),
        lines: order.items.map((item, i) => {
          const k = lineKey(item, i)
          const priceKnown=known[k]!==false
          return {key:k,quantity:qty[k]??0,unitCost:priceKnown?(cost[k]??0):0,
            ...(priceKnown?{}:{priceKnown:false}),
            ...(staged[k]?{presentationSnapshot:staged[k]!}:{})}
        }),
      },
    }
  }, [order, qty, cost, known, staged])

  const currentScope=()=>mounted.current&&latest.current.open&&latest.current.scopeKey===scopeKey&&(latest.current.scannerContext?.active?.()??true)
  const checkSession=async()=>{
    if(!scannerContext||!currentScope())return false
    try{const session=await getSupabaseBrowserClient().auth.getUser()
      return !session.error&&session.data.user?.id===scannerContext.userId&&currentScope()
    }catch{return false}
  }
  const lookup=async(code:BarcodeIdentity)=>{
    if(!order||!scannerContext||!(await checkSession()))throw Error("receipt_scope_changed")
    const resolution=await resolveCatalogBarcode({op:"resolve",context:"purchase",businessId:scannerContext.businessId==="main"?null:scannerContext.businessId,identity:catalogIdentity(code)})
    if(!(await checkSession()))throw Error("receipt_scope_changed")
    const matches=matchReceiptLines(order,resolution,code,copy.line,u=>getUnitLabel(u,language))
    return {resolution,matches}
  }
  const actualScanner:ScannerAdapter|undefined=order&&scannerContext?{
    kind:"receiving",scopeKey,telemetryBusinessId:scannerContext.businessId,recordConfirmation:true,label:order.name,active:currentScope,privateContext:scannerContext.privateContext,
    lookup:async(code)=>{const r=await lookup(code);return lookupFromMatches(r.resolution,r.matches)},
    confirm:async(scans,operationId)=>{
      if(!currentScope()||!scans.length||frozen.current)return {status:"error"}
      if(applied.current.has(operationId))return {status:"confirmed"}
      const normalized:ScannedReceiptLine[]=[]
      const nextPacks=new Map<string,PackSnapshot|null>()
      try{
        for(const scan of scans){
          const {matches}=await lookup(scan.identity)
          const m=matches.find(x=>x.candidate.id===scan.candidate.id)
          if(!m||m.candidate.baseUnit!==scan.candidate.baseUnit||m.candidate.factor!==scan.candidate.factor||m.candidate.presentationId!==scan.candidate.presentationId||!validPositive(scan.quantity))return {status:"error"}
          const isPack=scan.unitMode==="presentation"
          if(isPack&&(!m.presentation||!validPositive(m.candidate.factor)))return {status:"error"}
          const base=scan.quantity*(isPack?m.candidate.factor!:1)
          if(!validPositive(base)||base!==scan.baseQuantity)return {status:"error"}
          normalized.push({orderLineKey:m.key,ingredientId:m.ingredientId,quantity:base,unit:m.candidate.baseUnit,unitCost:null})
          const prior=nextPacks.get(m.key)
          const next=isPack&&m.presentation?{...m.presentation,packs:scan.quantity}:null
          nextPacks.set(m.key,prior===undefined?next:prior&&next&&prior.id===next.id&&prior.unit===next.unit&&prior.content===next.content?{...prior,packs:prior.packs+next.packs}:null)
        }
        if(!currentScope()||applied.current.has(operationId))return {status:applied.current.has(operationId)?"confirmed":"error"}
        const state=latest.current
        const current=order.items.map((item,i)=>{const key=lineKey(item,i);return {key,quantity:state.qty[key]??0,unitCost:state.cost[key]??0,priceKnown:state.known[key]!==false}})
        const result=applyScannedReceiptDraft(order,current,normalized)
        if(!result.ok)return {status:"error"}
        const touched=new Set(normalized.map(x=>x.orderLineKey))
        // Check the final six-decimal base total against its exact package factor.
        for(const line of result.lines){
          const pack=nextPacks.get(line.key),item=order.items.find((x,i)=>lineKey(x,i)===line.key)
          if(pack&&item){const f=physicalFactor(pack.unit,item.unit);if(!validPositive(f)||Math.abs(pack.packs*pack.content*f-line.quantity)>1e-6)nextPacks.set(line.key,null)}
        }
        applied.current.add(operationId)
        setQty(p=>({...p,...Object.fromEntries(result.lines.filter(l=>touched.has(l.key)).map(l=>[l.key,l.quantity]))}))
        // Zero here is a serialization sentinel paired with priceKnown:false, NEVER a confirmed free purchase.
        setCost(p=>({...p,...Object.fromEntries([...touched].map(k=>[k,0]))}))
        setKnown(p=>({...p,...Object.fromEntries([...touched].map(k=>[k,false]))}))
        setEnteredPrice(p=>({...p,...Object.fromEntries([...touched].map(k=>[k,""]))}))
        setStaged(p=>({...p,...Object.fromEntries(nextPacks)}));setReviewed(false)
        return {status:"confirmed"}
      }catch{return {status:"error"}}
    }
  }:undefined

  if (!order || !draft) return null
  const lines = receiptLines(draft)
  const sum = receiptSummary(draft)
  const unit = (u: string) => getUnitLabel(u, language)
  const diffTone = (n: number) => (n > 0.004 ? "text-destructive" : n < -0.004 ? "text-success" : "text-muted-foreground")

  const hasStaged=Object.keys(staged).length>0
  const editingLocked=saving||problem==="uncertain"||!!frozen.current
  const confirm = async () => {
    if (!draft.receipt || submitting.current || (hasStaged&&!reviewed&&!frozen.current)) return
    if(scannerContext&&!(await checkSession())){setProblem("rejected");return}
    if(submitting.current||!currentScope())return
    const previous=frozen.current
    if(previous&&previous.scopeKey!==receiptScopeKey){setProblem("uncertain");return}
    const request=previous??{receipt:{...draft.receipt,at:new Date().toISOString(),...(invoice.trim()?{invoiceNumber:invoice.trim()}:{})},operationId:crypto.randomUUID(),scopeKey:receiptScopeKey}
    frozen.current=request;submitting.current=true
    setSaving(true);setProblem(null)
    try {
      await onConfirm(request.receipt,scannerContext?request.operationId:undefined)
      frozen.current=null
    } catch (e) {
      // Only a positively rejected operation can be edited. An ambiguous request
      // must retry the exact payload and id; do not generate a second receipt.
      const uncertain=!!scannerContext&&(!(e instanceof Error)||e.message!=="receipt_rejected")
      if(!uncertain)frozen.current=null
      if(mounted.current&&latest.current.receiptScopeKey===receiptScopeKey)setProblem(uncertain?"uncertain":"rejected")
    } finally {
      submitting.current=false
      if(mounted.current)setSaving(false)
    }
  }

  const taxPct = Math.round(sum.taxRate * 10000) / 100

  return (
    <Dialog open={open} onOpenChange={next=>{if(!next&&editingLocked)return;onOpenChange(next)}}>
      <DialogContent className="max-w-2xl" data-testid="receive-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {t("receive_title").replace("{name}", order.name)}
          </DialogTitle>
          <DialogDescription>{t("receive_desc")}</DialogDescription>
        </DialogHeader>

        {(actualScanner||scanner)&&<div className="flex flex-wrap gap-2"><ContextualScannerButton adapter={actualScanner??scanner} disabled={editingLocked}/></div>}
        {problem&&<p role="alert" className="text-sm text-warning">{problem==="uncertain"?copy.retry:copy.rejected}</p>}
        {hasStaged&&<p className="text-sm text-muted-foreground" data-testid="receipt-scanned-review">{copy.review}</p>}
        {sum.unknownPriceLineCount>0&&<p role="status" className="text-xs text-warning" data-testid="receipt-unpriced-warning">{copy.unknown}</p>}
        {/* Resumen arriba: lo pedido, lo que te cobran y la diferencia */}
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">{t("receive_ordered_total")}</p>
                <p className="text-base font-semibold tabular-nums">{formatCurrency(order.total || 0)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{sum.unknownPriceLineCount?copy.knownTotal:t("receive_received_total")}</p>
                <p className="text-base font-semibold tabular-nums">{sum.unknownPriceLineCount&&!lines.some(l=>l.priceKnown&&l.receivedQuantity>0)?"—":formatCurrency(sum.receivedTotal)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("receive_difference")}</p>
                <p className={cn("text-base font-semibold tabular-nums", diffTone(sum.differenceTotal))}>
                  {sum.unknownPriceLineCount?"—":(sum.differenceTotal>0?"+":"")+formatCurrency(sum.differenceTotal)}
                </p>
              </div>
            </div>
            {!sum.unknownPriceLineCount&&<CalcHelp
              title={t("receive_calc_title")}
              intro={t("receive_calc_intro")}
              steps={[
                ...lines
                  .filter((l) => l.quantityDiff !== 0 || l.priceDiff !== 0)
                  .slice(0, 3)
                  .map((l) => ({
                    label: l.name,
                    formula: `${fmtQty(l.receivedQuantity)} × ${formatCurrency(l.invoicedUnitCost)} − ${fmtQty(l.orderedQuantity)} × ${formatCurrency(l.orderedUnitCost)} = ${formatCurrency(l.valueDiff)}`,
                    note: t("receive_calc_line_note")
                      .replace("{qty}", formatCurrency(l.quantityEffect))
                      .replace("{price}", formatCurrency(l.priceEffect)),
                  })),
                { label: t("receive_calc_subtotal"), formula: `${lines.map((l) => formatCurrency(l.receivedValue)).join(" + ")} = ${formatCurrency(sum.receivedSubtotal)}` },
                {
                  label: t("receive_calc_total"),
                  formula: `${formatCurrency(sum.receivedSubtotal)} × (1 + ${taxPct} %) = ${formatCurrency(sum.receivedTotal)}`,
                  note: t("receive_calc_tax_note"),
                },
                { label: t("receive_difference"), formula: `${formatCurrency(sum.receivedTotal)} − ${formatCurrency(order.total || 0)} = ${formatCurrency(sum.differenceTotal)}` },
              ]}
            />}
          </div>
          {!sum.unknownPriceLineCount && sum.taxRate > 0 && costShare !== undefined && (
            <p className="mt-2 text-xs text-muted-foreground" data-testid="receive-cost">
              {t("purchase_tax_to_cost")}: <span className="font-medium tabular-nums text-foreground">{formatCurrency(orderPurchaseValue({ ...draft, taxToCost: costShare }))}</span>
            </p>
          )}
          {sum.linesWithDifference > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {t("receive_lines_with_diff").replace("{count}", String(sum.linesWithDifference))}
            </p>
          )}
        </div>

        <div className="max-h-[45vh] space-y-2 overflow-y-auto pr-1">
          {lines.map((l) => (
            <div key={l.key} className="rounded-lg border border-border p-3" data-testid="receive-line">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-medium">{l.name}</p>
                <p className="text-xs text-muted-foreground">
                  {t("receive_you_ordered")
                    .replace("{qty}", `${fmtQty(l.orderedQuantity)} ${unit(l.unit)}`)
                    .replace("{price}", formatCurrency(l.orderedUnitCost))}
                </p>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">{t("receive_arrived").replace("{unit}", unit(l.unit))}</Label>
                  <NumericInput
                    value={qty[l.key] ?? 0}
                    onChange={(v) => {setQty(p=>({...p,[l.key]:Math.max(0,Number(v)||0)}));if(l.key in staged)setStaged(p=>({...p,[l.key]:null}));setReviewed(false)}}
                    disabled={editingLocked}
                    decimalPlaces={scannerContext?6:3}
                    allowZero
                    min={0}
                    aria-label={t("receive_arrived").replace("{unit}", unit(l.unit))}
                  />
                </div>
                <div>
                  <Label className="text-xs">{t("receive_invoice_price")}</Label>
                  <NumericInput
                    value={known[l.key]===false?"":cost[l.key]??0}
                    onChange={scannerContext?undefined:(v)=>setCost(p=>({...p,[l.key]:Math.max(0,Number(v)||0)}))}
                    onValueChange={scannerContext?(raw)=>{
                      const n=Number(raw),valid=/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)&&Number.isFinite(n)&&n>=0&&n<=1e9
                      setEnteredPrice(p=>({...p,[l.key]:valid?raw:""}));setCost(p=>({...p,[l.key]:valid?n:0}));setKnown(p=>({...p,[l.key]:valid}));setReviewed(false)
                    }:undefined}
                    disabled={editingLocked}
                    decimalPlaces={4}
                    min={0}
                    aria-label={t("receive_invoice_price")}
                  />
                  {scannerContext&&<label className="flex items-start gap-2 mt-1 text-xs"><input type="checkbox" checked={known[l.key]!==false} disabled={editingLocked||known[l.key]===false&&(enteredPrice[l.key]??"")===""} onChange={e=>{setKnown(p=>({...p,[l.key]:e.target.checked}));setReviewed(false)}}/>{copy.price}</label>}
                  {scannerContext&&known[l.key]===false&&<p className="text-xs text-warning">{copy.pending}</p>}
                </div>
              </div>
              {l.key in staged&&<p className="text-xs text-muted-foreground mt-2">{staged[l.key]?copy.pack+": "+fmtQty(staged[l.key]!.packs)+" × "+fmtQty(staged[l.key]!.content)+" "+unit(staged[l.key]!.unit):copy.mixed}</p>}
              {(l.quantityDiff !== 0 || l.priceDiff !== 0) && (
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {l.quantityDiff !== 0 && (
                    <span className={l.quantityDiff < 0 ? "text-warning" : "text-muted-foreground"}>
                      {(l.quantityDiff < 0 ? t("receive_missing") : t("receive_extra")).replace("{qty}", `${fmtQty(Math.abs(l.quantityDiff))} ${unit(l.unit)}`)}
                    </span>
                  )}
                  {l.priceDiff !== 0 && (
                    <span className={l.priceDiff > 0 ? "text-destructive" : "text-success"}>
                      {(l.priceDiff > 0 ? t("receive_price_up") : t("receive_price_down")).replace("{amount}", formatCurrency(Math.abs(l.priceDiff)))}
                    </span>
                  )}
                  {l.priceKnown&&<span className={cn("font-medium",diffTone(l.valueDiff))}>{l.valueDiff>0?"+":""}{formatCurrency(l.valueDiff)}</span>}
                </div>
              )}
            </div>
          ))}
        </div>

        <div>
          <Label htmlFor="receive-invoice" className="text-xs">
            {t("receive_invoice_number")}
          </Label>
          <Input id="receive-invoice" value={invoice} onChange={(e) => setInvoice(e.target.value)} disabled={editingLocked} placeholder={t("receive_invoice_placeholder")} />
        </div>

        {hasStaged&&<label className="text-sm flex items-start gap-2"><input type="checkbox" checked={reviewed} disabled={editingLocked} onChange={e=>setReviewed(e.target.checked)}/>{copy.reviewCheck}</label>}
        <DialogFooter>
          <Button variant="outline" disabled={editingLocked} onClick={() => onOpenChange(false)}>
            {t("common_cancel")}
          </Button>
          <Button onClick={confirm} disabled={saving||hasStaged&&!reviewed} data-testid="receive-confirm">
            {problem==="uncertain"?t("scanner_retry"):t("receive_confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
