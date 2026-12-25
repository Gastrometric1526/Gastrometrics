/**
 * Receipt for receiving goods, not the legacy ingredient price import.
 * All values are suggestions from local text. Nothing maps to stock, establishes
 * a purchase price, confirms currency or implies the goods actually arrived.
 */
import type { Unit } from "@/types/ingredient"

export type ReceiptIssueCode =
  | "empty_page" | "uncertain_page" | "low_confidence" | "unparsed_line"
  | "missing_quantity" | "missing_line_total" | "ambiguous_number" | "ambiguous_unit"
  | "line_arithmetic_mismatch" | "negative_amount" | "possible_overlap"
  | "currency_unconfirmed" | "currency_conflict" | "foreign_currency"
  | "subtotal_conflict" | "total_conflict" | "adjustment_conflict"
  | "subtotal_mismatch" | "total_mismatch" | "tax_treatment_ambiguous" | "summary_missing"
  | "ambiguous_date" | "multiple_documents"

export interface ReceiptTextLine {
  text: string
  confidence?: number
  /** Positions in the source page/selected OCR variant; not cross-page geometry. */
  bounds?: { x0: number; y0: number; x1: number; y1: number }
}
export interface ReceiptSourcePage {
  id: string
  documentId: string
  fileIndex: number
  pageNumber: number
  /** Subsection of an unusually long image/page. Each is ordered by the reader. */
  sectionNumber?: number
  source: "pdf-text" | "ocr" | "text"
  text: string
  confidence: number | null
  lines?: ReceiptTextLine[]
  /** A partially digital PDF page may have an independent text layer; retained for review, not double counted. */
  textLayer?: string
  textLayerLines?: ReceiptTextLine[]
  issues?: ReceiptIssueCode[]
}

export interface ReceiptLineSource {
  pageId: string
  lineNumber: number
  raw: string
  confidence: number | null
  confidenceKind?: "line" | "page"
  bounds?: ReceiptTextLine["bounds"]
  /** For explicitly joined wrapped rows; both source line numbers are retained. */
  lineNumbers?: number[]
}
export interface ReceivingReceiptLine {
  id: string
  documentId: string
  source: ReceiptLineSource
  name: string
  quantity: number | null
  quantityUnit: Unit | null
  /** Original receipt values, retained when cl/dl are normalized to ml. */
  printedQuantity?: number | null
  printedUnit?: string
  printedUnitPrice?: number | null
  quantityScale?: number
  /** A packaging hint from the printed name, never a catalogue conversion. */
  packageContent: number | null
  packageUnit: Unit | null
  unitPrice: number | null
  lineTotal: number | null
  discount: number | null
  taxRate: number | null
  taxAmount: number | null
  issues: ReceiptIssueCode[]
}
export interface ReceiptIssue {
  code: ReceiptIssueCode
  documentId: string
  pageId?: string
  lineId?: string
}
export interface ReceiptOverlap {
  documentId: string
  precedingPageId: string
  followingPageId: string
  precedingLineIds: string[]
  followingLineIds: string[]
  /** Only a review suggestion. Even identical-looking repeated lines stay in the result. */
  lineCount: number
}
export interface ReceiptSummaryEntry {
  kind: "subtotal"|"total"|"discount"|"tax"|"charges"
  amount: number|null
  source: ReceiptLineSource
}
export interface ReceiptDocumentSummary {
  documentId: string
  currencySuggestion: string | null
  /** Only a caller-confirmed currency; never the business default or OCR guess. */
  currency: string | null
  decimalSeparator: "." | "," | null
  supplierSuggestion: string | null
  referenceSuggestion: string | null
  dateSuggestion: string | null
  subtotal: number | null
  total: number | null
  discount: number | null
  tax: number | null
  charges: number | null
  lineSum: number | null
  calculatedTotal: number | null
  discrepancy: number | null
  reconciliationCandidates: number[]
  summaryEntries: ReceiptSummaryEntry[]
  issues: ReceiptIssueCode[]
}
export interface ReceivingReceipt {
  documents: ReceiptDocumentSummary[]
  lines: ReceivingReceiptLine[]
  issues: ReceiptIssue[]
  overlaps: ReceiptOverlap[]
}
export interface ReceiptParseOptions {
  currency?: string
  businessCurrency?: string
  decimalSeparator?: "." | ","
}
export const RECEIPT_MAX_TEXT_LINES = 5000
export const RECEIPT_MAX_TEXT_CHARS = 500_000
const MAX_AMOUNT = 1e12
const MONEY_CODES = ["HNL","MXN","BRL","EUR","USD","CAD","DKK","SEK","NOK","GBP","CHF","CNY","RMB","JPY","CRC","COP","CLP","ARS","PEN","AUD","NZD","PLN","CZK","INR","UYU","PYG","VES","BOB","GTQ","NIO","DOP","PAB","BZD","BGN","RON","HKD","SGD","TWD","KRW","ZAR","AED","SAR","THB","IDR","MYR","PHP","VND","TRY","ILS"] as const
const KNOWN_CODE = new Set<string>(MONEY_CODES)
const codes = MONEY_CODES.join("|")
const CURRENCY_MARK = String.raw`(?:${codes}|R\$|US\$|CA\$|RD\$|BZ\$|C\$|B/\.|S/|Bs|[€$£¥₡₲]|kr\.?|[LQ]\.?)`
const DIGITS = "-?(?:\\d{1,3}(?:[\\u00a0\\u202f '’]\\d{3})+|\\d+)(?:[.,]\\d+)*"
const NUM_AT_END = new RegExp(String.raw`(?:^|\s|[:=])(?:${CURRENCY_MARK}\s*)?(${DIGITS})(?:\s*${CURRENCY_MARK})?(?:\s*[A-Z])?\s*$`,"i")
const ANY_NUM = new RegExp(DIGITS,"g")
const norm = (value:string) => value.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu,"").replace(/ø/g,"o").toLowerCase().trim()
const uniq = <T>(a: T[]) => [...new Set(a)]
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const near = (a: number,b: number) => Math.abs(round2(a-b)) <= 0.02
const hasLetters = (s:string) => /\p{L}{2,}/u.test(s)
const quantityUnits: Record<string,[Unit,number]> = {
  kg:["kilogramos",1], kgs:["kilogramos",1], kilogram:["kilogramos",1], kilogramos:["kilogramos",1],
  g:["gramos",1], gr:["gramos",1], grams:["gramos",1], gramos:["gramos",1],
  l:["litros",1], lt:["litros",1], litre:["litros",1], liter:["litros",1], litros:["litros",1],
  ml:["mililitros",1], cl:["mililitros",10], dl:["mililitros",100],
  lb:["libras",1], lbs:["libras",1], oz:["onzas",1], "fl oz":["onzas líquidas",1], gal:["galones",1],
  un:["unidad",1], und:["unidad",1], unidad:["unidad",1], unidades:["unidad",1], pc:["unidad",1], pcs:["unidad",1], ea:["unidad",1], stk:["unidad",1], st:["unidad",1], piece:["unidad",1], pieces:["unidad",1], ud:["unidad",1], 个:["unidad",1], 件:["unidad",1], 千克:["kilogramos",1], 克:["gramos",1], 毫升:["mililitros",1], 升:["litros",1],
}
const unitPattern = Object.keys(quantityUnits).sort((a,b)=>b.length-a.length).join("|")
const sizePattern = new RegExp(`(?<![\\p{L}\\d])(?:(\\d+)\\s*[x×]\\s*)?(${DIGITS})\\s*(${unitPattern})(?![\\p{L}])`,"giu")

/**
 * Strict number reader: single separator with exactly three trailing digits
 * is ambiguous without explicit/observed decimal convention. No arbitrary
 * character stripping (OCR O/I substitutions must be reviewed).
 */
export function parseReceiptNumber(raw:string, decimalSeparator?:"."|","):number|null {
  let s = raw.normalize("NFKC").trim()
    .replace(new RegExp(`^${CURRENCY_MARK}\\s*|\\s*${CURRENCY_MARK}$`,"gi"),"").trim()
  const groupedSpaces = /^-?\d{1,3}(?:[\u00a0\u202f '’]\d{3})+(?:[.,]\d+)?$/.test(s)
  if (/[\s'’]/.test(s)) {
    if (!groupedSpaces) return null
    s=s.replace(/[\s'’]/g,"")
  }
  if (!/^-?\d+(?:[.,]\d+)*$/.test(s)) return null
  const dot=s.lastIndexOf("."), comma=s.lastIndexOf(",")
  if (dot>=0 && comma>=0) {
    const dec=dot>comma?".":",", group=dec==="."?",":"."
    if (decimalSeparator && dec!==decimalSeparator) return null
    const [int, fraction,...other]=s.split(dec)
    if(other.length||!fraction||!new RegExp(`^-?\\d{1,3}(?:\\${group}\\d{3})+$ `.trim()).test(int))return null
    s=int.split(group).join("")+"."+fraction
  }else if(dot>=0||comma>=0){
    const sep=dot>=0?".":",", parts=s.split(sep)
    if(parts.length>2){
      if(decimalSeparator===sep||!/^\-?\d{1,3}$/.test(parts[0])||parts.slice(1).some(p=>!/^\d{3}$/.test(p)))return null
      s=parts.join("")
    }else{
      const [int,frac]=parts
      if(decimalSeparator===sep)s=int+"."+frac
      else if(decimalSeparator){
        if(!/^-?\d{1,3}$/.test(int)||frac.length!==3)return null
        s=int+frac
      }else if(frac.length===3&&/^\-?[1-9]\d{0,2}$/.test(int))return null
      else s=int+"."+frac
    }
  }
  const n=Number(s)
  return Number.isFinite(n)&&Math.abs(n)<=MAX_AMOUNT?n:null
}

function inferDecimal(pages: readonly ReceiptSourcePage[]):"."|","|null{
  const styles=new Set<"."|",">()
  for(const p of pages)for(const match of p.text.matchAll(ANY_NUM)){
    const s=match[0].replace(/[\s'’]/g,""), dot=s.lastIndexOf("."), comma=s.lastIndexOf(",")
    if(dot>=0&&comma>=0) styles.add(dot>comma?".":",")
    else{
      const idx=Math.max(dot,comma)
      // Two decimal places are strong receipt evidence. Dates, times and
      // strings containing more than one same separator are not evidence.
      if(idx>=0&&s.length-idx-1===2&&s.split(s[idx]).length===2) styles.add(s[idx] as "."|",")
    }
  }
  return styles.size===1?[...styles][0]:null
}

type Column = "name"|"quantity"|"unit"|"unitPrice"|"total"|"discount"|"taxRate"|"taxAmount"|"package"
const columns: Record<Column,string[]> = {
 name:["name","item","product","description","descripcion","articulo","producto","concepto","vare","produkt","beskrivelse","designation","article","produit","descricao","nome","品名","名称","商品","描述"],
 quantity:["qty","quantity","cantidad","cant","ant","antal","maengde","quantite","qte","qtd","quantidade","数量"],
 unit:["unit","uom","unidad","um","enhed","unite","unidade","单位"],
 unitPrice:["unit price","price each","price","precio unitario","precio","p unit","enhedspris","pris","prix unitaire","prix","preco unitario","preco","单价"],
 total:["line total","amount","total","importe","valor","belob","linjetotal","montant","total ligne","valor total","金额","合计"],
 discount:["discount","descuento","dcto","rabat","remise","desconto","折扣"],
 taxRate:["tax %","vat %","iva %","isv %","moms %","tva %","tax rate","taux","taxa","税率"],
 taxAmount:["tax amount","vat amount","importe iva","momsbelob","montant tva","valor imposto","税额"],
 package:["package","pack","presentacion","contenido","embalagem","conditionnement","pakning","规格"],
}
function cells(raw:string){return raw.trim().split(/\t+|\s*\|\s*| {2,}/).map(c=>c.trim())}
function findHeader(raw:string):Column[]|null {
  const values=cells(raw)
  if(values.length<3)return null
  const labels=values.map(v=>Object.entries(columns).find(([,aliases])=>aliases.includes(norm(v.replace(/[:.]$/,""))))?.[0] as Column|undefined)
  return labels.every(Boolean)&&labels.includes("name")&&labels.includes("total")&&labels.includes("quantity")&&new Set(labels).size===labels.length?labels as Column[]:null
}
const summaryLabels: Array<[keyof Pick<ReceiptDocumentSummary,"subtotal"|"total"|"discount"|"tax"|"charges">,RegExp]> = [
 ["subtotal",/^(?:sub\s*total|netto(?:belob)?|belob ekskl\.? moms|total (?:ht|neto|sin impuesto)|sous[- ]total|base imponible|base tributavel|小计|未税金额)(?:\s|:|$)/iu],
 ["discount",/^(?:descuentos?|dcto|discounts?|rabat|remise|descontos?|优惠|折扣)(?:\s|:|$)/iu],
 ["tax",/^(?:tax(?:es)?|vat|iva|isv|igv|itbms|moms|tva|impostos?|sales tax|gst|hst|pst|税额|税款)(?:\s|:|$)/iu],
 ["charges",/^(?:shipping|freight|delivery fee|service charge|flete|envio|cargos?|transporte|fragt|gebyr|livraison|frais|frete|运费|服务费)(?:\s|:|$)/iu],
 ["total",/^(?:grand total|total amount due|total amount|total payable|total(?:\s+(?:a pagar|due|ttc|general|con impuesto|incl\.? moms))?|amount due|balance due|i alt|til betaling|montant total|a payer|valor total|total a pagar|应付|应收|总计|合计)(?:\s|:|$)/iu],
]
// No arbitrary user-supplied regex and no fuzzy edits of digits.
const NON_ITEM=/^(?:invoice|factura|faktura|facture|nota fiscal|receipt|ticket|paragon|documento|发票|收据|date|fecha|dato|data|日期|supplier|vendor|proveedor|leverandor|fournisseur|fornecedor|供应商|customer|cliente|kunde|client|客户|cvr|rtn|rfc|nif|siret|vat id|tax id|iban|tel|phone|fax|adresse|address|direccion|email|cash|card|tarjeta|efectivo|payment|pago|change|vuelto|kontant|kort|byttepenge|mastercard|visa|especes|carte|dinheiro|cartao|thank you|gracias|tak|merci|obrigado|page|pagina|side|第\d+页)(?:\s|[:#.]|$)/iu
const genericHeader=/^(?:description|descripcion|producto|productos|item|items|product|products|vare|articulo|designation|品名)[:.]?$/i

function endAmount(raw:string, decimal:"."|","|null) {
  const m=raw.match(NUM_AT_END)
  if(!m)return null
  return {value:parseReceiptNumber(m[1],decimal||undefined), raw:m[1], index:(m.index??0)+(m[0].length-m[0].trimStart().length)}
}
function amountCell(raw:string|undefined, decimal:"."|","|null) {
  if(raw==null||!raw.trim())return null
  return parseReceiptNumber(raw.replace(/\s*%$/,""),decimal||undefined)
}
function packageSize(name:string, decimal:"."|","|null) {
  const matches=[...name.matchAll(sizePattern)].filter(m=>quantityUnits[norm(m[3])]?.[0]!=="unidad")
  if(matches.length!==1)return {content:null,unit:null,ambiguous:matches.length>1}
  const m=matches[0],def=quantityUnits[norm(m[3])]
  const amount=amountCell(m[2],decimal), count=m[1]?Number(m[1]):1
  const content=amount===null?null:amount*count*def[1]
  return {content:content!==null&&Number.isFinite(content)&&content>0?content:null,unit:content!==null&&content>0?def[0]:null,ambiguous:content===null}
}
function quantityCell(raw:string, unitRaw:string|undefined, decimal:"."|","|null){
  const m=raw.trim().match(new RegExp(`^(${DIGITS})\\s*(${unitPattern})?$`,"iu"))
  if(!m)return {quantity:null,unit:null,ambiguous:true,printedQuantity:null,printedUnit:unitRaw||"",factor:1}
  const u=unitRaw?.trim()||m[2]||"un"
  const def=quantityUnits[norm(u)]
  if(!def||unitRaw&&m[2]&&norm(unitRaw)!==norm(m[2]))return {quantity:null,unit:null,ambiguous:true,printedQuantity:null,printedUnit:unitRaw||"",factor:1}
  const n=amountCell(m[1],decimal)
  return {quantity:n===null?null:n*def[1],unit:def[0],ambiguous:n===null,printedQuantity:n,printedUnit:u,factor:def[1]}
}
function sourceLines(page:ReceiptSourcePage):ReceiptLineSource[]{
  const actual=page.text.replace(/\r/g,"").split("\n")
  // The OCR text keeps ledger columns together. Bounding boxes/line confidence
  // are matched only on an exact normalized string, never a fuzzy reassignment.
  const positions=new Map<string,ReceiptTextLine[]>()
  for(const l of page.lines??[]){const key=l.text.replace(/\s+/g," ").trim();const arr=positions.get(key)??[];arr.push(l);positions.set(key,arr)}
  return actual.map((raw,i)=>{
    const key=raw.replace(/\s+/g," ").trim(), exact=positions.get(key)?.shift()
    return {pageId:page.id,lineNumber:i+1,raw,confidence:exact?.confidence??(page.source==="ocr"?page.confidence:null),confidenceKind:exact?.confidence!==undefined?"line":page.source==="ocr"&&page.confidence!==null?"page":undefined,bounds:exact?.bounds}
  })
}
function makeLine(page:ReceiptSourcePage,source:ReceiptLineSource, name:string):ReceivingReceiptLine{
  return {id:`${page.id}:L${source.lineNumber}`,documentId:page.documentId,source,name:name.trim(),quantity:null,quantityUnit:null,packageContent:null,packageUnit:null,unitPrice:null,lineTotal:null,discount:null,taxRate:null,taxAmount:null,issues:[]}
}
function finishLine(line:ReceivingReceiptLine,decimal:"."|","|null,packageHint?:string){
  const pack=packageSize(packageHint||line.name,decimal)
  line.packageContent=pack.content;line.packageUnit=pack.unit
  if(pack.ambiguous)line.issues.push("ambiguous_unit")
  if(line.unitPrice!==null&&line.quantityScale&&line.quantityScale!==1){line.printedUnitPrice=line.unitPrice;line.unitPrice=line.unitPrice/line.quantityScale}
  if(line.source.confidence!==null&&line.source.confidence<70)line.issues.push("low_confidence")
  if(line.quantity===null)line.issues.push("missing_quantity")
  if(line.lineTotal===null)line.issues.push("missing_line_total")
  if([line.quantity,line.unitPrice,line.lineTotal,line.taxAmount].some(n=>n!==null&&n<0))line.issues.push("negative_amount")
  if(line.quantity!==null&&line.unitPrice!==null&&line.lineTotal!==null){
    const raw=line.quantity*line.unitPrice
    const base=raw-Math.abs(line.discount??0)
    const candidates=[base,base+(line.taxAmount??(line.taxRate===null?0:base*line.taxRate/100))]
    if(!candidates.some(v=>near(v,line.lineTotal!)))line.issues.push("line_arithmetic_mismatch")
  }
  line.issues=uniq(line.issues)
  return line
}
function parseTableLine(page:ReceiptSourcePage, source:ReceiptLineSource, header:Column[], decimal:"."|","|null){
  const values=cells(source.raw)
  if(values.length!==header.length)return null
  const get=(k:Column)=>values[header.indexOf(k)]||""
  if(!hasLetters(get("name")))return null
  const line=makeLine(page,source,get("name"))
  const qty=quantityCell(get("quantity"),get("unit"),decimal)
  line.quantity=qty.quantity;line.quantityUnit=qty.unit as Unit|null;line.printedQuantity=qty.printedQuantity;line.printedUnit=qty.printedUnit;line.quantityScale=qty.factor
  if(qty.ambiguous)line.issues.push("ambiguous_number")
  for(const [col,field] of [["unitPrice","unitPrice"],["total","lineTotal"],["discount","discount"],["taxRate","taxRate"],["taxAmount","taxAmount"]] as const){
    line[field]=amountCell(get(col),decimal)
    if(get(col)&&line[field]===null)line.issues.push("ambiguous_number")
  }
  if(line.taxRate!==null&&(line.taxRate<0||line.taxRate>100)){line.taxRate=null;line.issues.push("ambiguous_number")}
  return finishLine(line,decimal,get("package"))
}
function fallbackLine(page:ReceiptSourcePage,source:ReceiptLineSource,decimal:"."|","|null){
  const raw=source.raw.trim(), end=endAmount(raw,decimal)
  if(!end||!hasLetters(raw))return null
  let before=raw.slice(0,end.index).trim().replace(/[:=]$/,"").trim()
  const m=before.match(new RegExp(`^(.*?)\\s+(${DIGITS})\\s*(${unitPattern})?\\s*[x×*]{1,2}\\s*(?:${CURRENCY_MARK}\\s*)?(${DIGITS})(?:\\s*\\/\\s*(${unitPattern}))?$`,"iu"))
  if(m&&hasLetters(m[1])){
    const line=makeLine(page,source,m[1])
    const q=quantityCell(m[2]+(m[3]?' '+m[3]:''),undefined,decimal)
    line.quantity=q.quantity;line.quantityUnit=q.unit as Unit|null;line.printedQuantity=q.printedQuantity;line.printedUnit=q.printedUnit;line.quantityScale=q.factor
    line.unitPrice=amountCell(m[4],decimal);line.lineTotal=end.value
    if(q.ambiguous||line.unitPrice===null||line.lineTotal===null)line.issues.push("ambiguous_number")
    if(/[x×*]{2}/i.test(before))line.issues.push("unparsed_line")
    if(m[5]&&quantityUnits[norm(m[5])]?.[0]!==line.quantityUnit)line.issues.push("ambiguous_unit")
    return finishLine(line,decimal)
  }
  // Explicit multiplication with no separate total: displayed amount is unit
  // price, not line total. The review must supply the actual line total.
  const onlyPrice=before.match(new RegExp(String.raw`^(.*?)\s+(${DIGITS})\s*(${unitPattern})?\s*[x×*]{1,2}$`,"iu"))
  if(onlyPrice&&hasLetters(onlyPrice[1])){
    const line=makeLine(page,source,onlyPrice[1])
    const q=quantityCell(onlyPrice[2]+(onlyPrice[3]?' '+onlyPrice[3]:''),undefined,decimal)
    line.quantity=q.quantity;line.quantityUnit=q.unit as Unit|null;line.printedQuantity=q.printedQuantity;line.printedUnit=q.printedUnit;line.quantityScale=q.factor;line.unitPrice=end.value
    if(q.ambiguous||line.unitPrice===null)line.issues.push("ambiguous_number")
    return finishLine(line,decimal)
  }
  // Common weighed-goods second line: NAME + quantity kg unit-price /kg total.
  const weighed=before.match(new RegExp(`^(.*?)\\s+(${DIGITS})\\s*(${unitPattern})\\s+(${DIGITS})\\s*(?:${CURRENCY_MARK}\\s*)?\\/\\s*(${unitPattern})$`,"iu"))
  if(weighed&&hasLetters(weighed[1])){
    const line=makeLine(page,source,weighed[1]),q=quantityCell(weighed[2]+" "+weighed[3],undefined,decimal)
    line.quantity=q.quantity;line.quantityUnit=q.unit as Unit|null;line.printedQuantity=q.printedQuantity;line.printedUnit=q.printedUnit;line.quantityScale=q.factor
    line.unitPrice=amountCell(weighed[4],decimal);line.lineTotal=end.value
    if(q.ambiguous||line.unitPrice===null||line.lineTotal===null)line.issues.push("ambiguous_number")
    if(norm(weighed[3])!==norm(weighed[5]))line.issues.push("ambiguous_unit")
    return finishLine(line,decimal)
  }
  // No table or explicit multiplication: a displayed amount is not a unit price
  // or proof of quantity. Keep the candidate and let the chef confirm.
  const tax=before.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*%\s*$/)
  if(tax)before=before.slice(0,tax.index).trim()
  if(!hasLetters(before))return null
  const line=makeLine(page,source,before)
  const integer=!/[.,]/.test(end.raw)
  const explicitCurrency=new RegExp(CURRENCY_MARK,"i").test(raw)
  line.lineTotal=integer&&!explicitCurrency?null:end.value
  if(tax)line.taxRate=amountCell(tax[1],decimal)
  if(line.lineTotal===null)line.issues.push("ambiguous_number")
  line.issues.push("unparsed_line")
  return finishLine(line,decimal)
}

function inferCurrency(text: string){
  const found=new Set<string>()
  for(const m of text.matchAll(new RegExp(`(?<![A-Z])(${codes})(?![A-Z])`,"g")))found.add(m[1]==="RMB"?"CNY":m[1])
  if(text.includes("€"))found.add("EUR")
  if(text.includes("£"))found.add("GBP")
  if(/R\$/.test(text))found.add("BRL")
  if(/US\$/.test(text))found.add("USD")
  if(/CA\$/.test(text))found.add("CAD")
  if(text.includes("₡"))found.add("CRC")
  if(text.includes("₲"))found.add("PYG")
  // Bare $, ¥ and kr are intentionally not resolved.
  return {suggestion:found.size===1?[...found][0]:null,found}
}
function dateSuggestion(text:string):{date:string|null;ambiguous:boolean}{
  const m=text.match(/(?:^|\n)(?:date|fecha|dato|data|日期)\s*[:\-]?\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})/i)
  if(!m)return {date:null,ambiguous:false}
  const parts=m[1].split(/[-/.]/),nums=parts.map(Number)
  let year:number,month:number,day:number
  if(parts[0].length===4){[year,month,day]=nums}
  else if(nums[0]>12){[day,month,year]=nums}
  else if(nums[1]>12){[month,day,year]=nums}
  else return {date:null,ambiguous:true}
  const iso=`${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`
  const parsed=new Date(iso+"T00:00:00Z")
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===iso?{date:iso,ambiguous:false}:{date:null,ambiguous:true}
}
function metadata(text:string){
  const refs=uniq([...text.matchAll(/(?:^|\n)(?:invoice|factura|faktura|facture|nota fiscal|发票)\s*(?:no\.?|nr\.?|n[º°o]\.?|number|#|número|nummer|号码)\s*[:#]?\s*([A-Z0-9][A-Z0-9./-]{0,80})/gi)].map(m=>m[1]))
  const supplier=text.match(/(?:^|\n)(?:supplier|vendor|proveedor|leverandør|leverandor|fournisseur|fornecedor|供应商)\s*[:：]\s*([^\n]{2,100})/i)?.[1]?.trim()||null
  const date=dateSuggestion(text)
  return {referenceSuggestion:refs.length===1?refs[0]:null,supplierSuggestion:supplier,dateSuggestion:date.date,ambiguousDate:date.ambiguous,multiple:refs.length>1}
}

function findOverlaps(pages:ReceiptSourcePage[], lines:ReceivingReceiptLine[]):ReceiptOverlap[]{
  const matches:ReceiptOverlap[]=[]
  const byPage=new Map<string,ReceivingReceiptLine[]>()
  for(const l of lines){const arr=byPage.get(l.source.pageId)??[];arr.push(l);byPage.set(l.source.pageId,arr)}
  const comparable=(l:ReceivingReceiptLine)=>norm(l.source.raw).replace(/\s+/g," ")
  for(let i=1;i<pages.length;i++){
    const a=pages[i-1],b=pages[i]
    if(a.documentId!==b.documentId||a.source!=="ocr"||b.source!=="ocr")continue
    const la=byPage.get(a.id)??[],lb=byPage.get(b.id)??[]
    for(let n=Math.min(la.length,lb.length,12);n>=2;n--){
      const suffix=la.slice(-n),prefix=lb.slice(0,n)
      // Require a multi-line exact suffix/prefix with at least two distinct rows;
      // repetitions of one identical product are never considered overlap.
      if(new Set(suffix.map(comparable)).size<2||!suffix.every((l,j)=>comparable(l)===comparable(prefix[j])))continue
      const m={documentId:a.documentId,precedingPageId:a.id,followingPageId:b.id,precedingLineIds:suffix.map(l=>l.id),followingLineIds:prefix.map(l=>l.id),lineCount:n}
      matches.push(m)
      for(const row of [...suffix,...prefix])row.issues=uniq([...row.issues,"possible_overlap"])
      break
    }
  }
  return matches
}

export function parseReceivingReceipt(pages:readonly ReceiptSourcePage[],options:ReceiptParseOptions={}):ReceivingReceipt{
  const ordered=[...pages]
  const ids=new Set<string>()
  let chars=0,numberOfLines=0
  for(const p of ordered){
    if(ids.has(p.id))throw new Error("receipt_duplicate_page_id")
    ids.add(p.id);chars+=p.text.length;numberOfLines+=p.text.split("\n").length
    if(chars>RECEIPT_MAX_TEXT_CHARS||numberOfLines>RECEIPT_MAX_TEXT_LINES)throw new Error("receipt_text_limit")
  }
  const documents:ReceiptDocumentSummary[]=[], lines:ReceivingReceiptLine[]=[], issues:ReceiptIssue[]=[]
  const groups=new Map<string,ReceiptSourcePage[]>()
  for(const p of ordered){const list=groups.get(p.documentId)??[];list.push(p);groups.set(p.documentId,list)}
  for(const [documentId,group] of groups){
    const docIssues:ReceiptIssueCode[]=[]
    const issue=(code:ReceiptIssueCode,pageId?:string,lineId?:string)=>{docIssues.push(code);issues.push({code,documentId,pageId,lineId})}
    const text=group.map(p=>p.text).join("\n")
    const decimal=options.decimalSeparator??inferDecimal(group)
    const currencyInfo=inferCurrency(text)
    const rawCurrency=options.currency?.toUpperCase()
    const confirmed=rawCurrency==="RMB"?"CNY":rawCurrency
    const currency=confirmed&&KNOWN_CODE.has(confirmed)?confirmed:null
    if(!currency)issue("currency_unconfirmed")
    if(currencyInfo.found.size>1||currency&&currencyInfo.found.size>0&&!currencyInfo.found.has(currency))issue("currency_conflict")
    if(currency&&options.businessCurrency&&currency!==options.businessCurrency.toUpperCase())issue("foreign_currency")
    const meta=metadata(text)
    if(meta.ambiguousDate)issue("ambiguous_date")
    if(meta.multiple)issue("multiple_documents")
    const sums:Record<"subtotal"|"total"|"discount"|"tax"|"charges",number[]>={subtotal:[],total:[],discount:[],tax:[],charges:[]}
    const start=lines.length
    const summaryEntries:ReceiptSummaryEntry[]=[]
    let header:Column[]|null=null
    for(const page of group){
      for(const code of page.issues??[])issue(code,page.id)
      if(!page.text.trim())issue("empty_page",page.id)
      if(page.source==="ocr"&&page.confidence!==null&&page.confidence<70)issue("uncertain_page",page.id)
      let pending:ReceiptLineSource|null=null
      for(const source of sourceLines(page)){
        const raw=source.raw.trim();if(!raw)continue
        const h=findHeader(raw);if(h){header=h;pending=null;continue}
        const normalized=norm(raw)
        const summary=summaryLabels.find(([,re])=>{
          const match=normalized.match(re)
          if(!match)return false
          // A product can start with words such as "Total", "Shipping" or "Tax".
          // Quantified adjustments only have numbers, currency/rate symbols after the label.
          const rest=normalized.slice(match[0].length).replace(new RegExp(CURRENCY_MARK,"gi"),"").trim()
          return !hasLetters(rest)||/^(?:rate|tasa|taux|sats)\b/i.test(rest)
        })
        if(summary){
          const end=endAmount(raw,decimal)
          summaryEntries.push({kind:summary[0],amount:end?.value??null,source})
          if(end?.value!==null&&end?.value!==undefined){
            let v=end.value
            if(summary[0]==="discount")v=Math.abs(v)
            sums[summary[0]].push(v)
          }else if(/\d/.test(raw))issue("ambiguous_number",page.id)
          pending=null;continue
        }
        if(KNOWN_CODE.has(raw.toUpperCase())||NON_ITEM.test(normalized)||genericHeader.test(normalized)||!hasLetters(raw)&&!/\d/.test(raw)){pending=null;continue}
        let parsed=header?parseTableLine(page,source,header,decimal):null
        if(!parsed&&pending&&new RegExp(`^${DIGITS}\\s*(${unitPattern})\\s+(?:[x×*]{1,2}\\s*|${DIGITS})`,"iu").test(raw)){
          const joined={...pending,raw:pending.raw.trim()+" "+raw,lineNumbers:[pending.lineNumber,source.lineNumber],confidence:pending.confidence===null?source.confidence:source.confidence===null?pending.confidence:Math.min(pending.confidence,source.confidence)}
          parsed=fallbackLine(page,joined,decimal)
        }
        if(!parsed)parsed=fallbackLine(page,source,decimal)
        if(parsed){
          lines.push(parsed);for(const code of parsed.issues)issue(code,page.id,parsed.id)
          pending=null;continue
        }
        // Unparsed rows with digits/branded lines are explicit review warnings,
        // not an assumption of stock/quantity. Wrapped names can join one next row.
        if(/\d/.test(raw)){
          if(hasLetters(raw)||/[.,]/.test(raw))issue("unparsed_line",page.id)
          pending=null
        }else pending=hasLetters(raw)?source:null
      }
    }
    const one=(key:keyof typeof sums):number|null=>{
      const unique=uniq(sums[key])
      if(unique.length>1||sums[key].length>1&&key!=="subtotal"&&key!=="total"){issue(key==="total"?"total_conflict":key==="subtotal"?"subtotal_conflict":"adjustment_conflict");return null}
      return unique[0]??null
    }
    const subtotal=one("subtotal"),total=one("total"),discount=one("discount"),tax=one("tax"),charges=one("charges")
    const own=lines.slice(start)
    const lineSum=own.length&&own.every(l=>l.lineTotal!==null)?round2(own.reduce((sum,l)=>sum+l.lineTotal!,0)):null
    if(subtotal===null&&total===null)issue("summary_missing")
    if(lineSum!==null&&subtotal!==null&&!near(lineSum,subtotal)&&!(discount!==null&&near(lineSum-discount,subtotal)))issue("subtotal_mismatch")
    const candidates: number[]=[]
    if(lineSum!==null){
      // Possible interpretations of the printed amounts only. No default
      // assumption about tax included, pre/post-discount or charge treatment.
      for(const base of uniq([lineSum,...(subtotal===null?[]:[subtotal])]))
        for(const disc of discount===null?[0]:[0,discount])
          for(const extra of tax===null?[0]:[0,tax])
            for(const fee of charges===null?[0]:[0,charges])
              candidates.push(round2(base-disc+extra+fee))
    }
    const reconciliationCandidates=uniq(candidates).sort((a,b)=>a-b)
    const matching=total===null?[]:reconciliationCandidates.filter(n=>near(n,total))
    let calculatedTotal:number|null=null,discrepancy:number|null=null
    if(reconciliationCandidates.length>1)issue("tax_treatment_ambiguous")
    if(matching.length===1){calculatedTotal=matching[0];discrepancy=round2(total!-calculatedTotal)}
    else if(reconciliationCandidates.length===1){
      calculatedTotal=reconciliationCandidates[0]
      if(total!==null){discrepancy=round2(total-calculatedTotal);if(!near(total,calculatedTotal))issue("total_mismatch")}
    }else if(total!==null&&reconciliationCandidates.length){
      if(!matching.length)issue("total_mismatch")
    }
    documents.push({documentId,currencySuggestion:currencyInfo.suggestion,currency,decimalSeparator:decimal,supplierSuggestion:meta.supplierSuggestion,referenceSuggestion:meta.referenceSuggestion,dateSuggestion:meta.dateSuggestion,subtotal,total,discount,tax,charges,lineSum,calculatedTotal,discrepancy,reconciliationCandidates,summaryEntries,issues:uniq(docIssues)})
  }
  const overlaps=findOverlaps(ordered,lines)
  for(const overlap of overlaps){
    const doc=documents.find(d=>d.documentId===overlap.documentId)
    if(doc)doc.issues=uniq([...doc.issues,"possible_overlap"])
    issues.push({code:"possible_overlap",documentId:overlap.documentId,pageId:overlap.followingPageId})
  }
  return {documents,lines,issues,overlaps}
}
