/** Only immutable, confirmed receipt rows. Never add attached order receipts to
 * order spend a second time; never infer currency, unit cost or a supplier. */
export type ConfirmedReceiptLine = {ingredientId:string;unit:string;quantity:number;unitCost:number|null;supplierId?:string|null;taxRate?:number|null}
export type ConfirmedReceipt = {id:string;order_id:string|null;currency:string|null;confirmed_at:string;stock_applied:boolean;tax_to_cost?:number|null;lines:ConfirmedReceiptLine[]}
type ObservedPrice = {supplierId:string;price:number;quantity:number;date:string}
export type ConfirmedReceiptReport = {receipts:number;attached:number;standalone:number;stockApplied:number;knownLines:number;unknownLines:number;knownStandalone:{currency:string;amount:number;lines:number}[];comparisons:{ingredientId:string;unit:string;currency:string;suppliers:number;lowest:ObservedPrice;highest:ObservedPrice}[]}
export function summarizeConfirmedReceipts(receipts:readonly ConfirmedReceipt[]):ConfirmedReceiptReport {
  const out:ConfirmedReceiptReport={receipts:0,attached:0,standalone:0,stockApplied:0,knownLines:0,unknownLines:0,knownStandalone:[],comparisons:[]}
  const seen=new Set<string>(), currencies=new Map<string,{amount:number;lines:number}>(),groups=new Map<string,{ingredientId:string;unit:string;currency:string;prices:Map<string,ObservedPrice>}>()
  for(const receipt of receipts){
    if(seen.has(receipt.id)||!Number.isFinite(Date.parse(receipt.confirmed_at)))continue
    seen.add(receipt.id);out.receipts++
    if(receipt.order_id!==null)out.attached++;else out.standalone++
    if(receipt.stock_applied)out.stockApplied++
    const validCurrency=typeof receipt.currency==="string"&&/^[A-Z]{3}$/.test(receipt.currency)?receipt.currency:null
    for(const line of receipt.lines){
      if(!(Number.isFinite(line.quantity)&&line.quantity>0))continue // zero received is not a purchase line
      const known=typeof line.unitCost==="number"&&Number.isFinite(line.unitCost)&&line.unitCost>=0&&validCurrency!==null
      if(!known){out.unknownLines++;continue}
      const price=line.unitCost as number, currency=validCurrency!
      out.knownLines++
      if(receipt.order_id===null){
        const group=currencies.get(currency)??{amount:0,lines:0}
        group.amount+=line.quantity*price;group.lines++;currencies.set(currency,group)
      }
      if(!line.supplierId||!line.ingredientId||!line.unit)continue
      const key=JSON.stringify([line.ingredientId,line.unit,currency])
      const group=groups.get(key)??{ingredientId:line.ingredientId,unit:line.unit,currency,prices:new Map()}
      const prev=group.prices.get(line.supplierId)
      // One latest comparison per supplier; avoid arbitrarily choosing between
      // different lines from the same receipt timestamp by weighting their price.
      if(!prev||receipt.confirmed_at>prev.date)group.prices.set(line.supplierId,{supplierId:line.supplierId,price,quantity:line.quantity,date:receipt.confirmed_at})
      else if(receipt.confirmed_at===prev.date){
        const quantity=prev.quantity+line.quantity
        group.prices.set(line.supplierId,{supplierId:line.supplierId,price:(prev.price*prev.quantity+price*line.quantity)/quantity,quantity,date:prev.date})
      }
      groups.set(key,group)
    }
  }
  out.knownStandalone=[...currencies.entries()].map(([currency,value])=>({currency,...value})).sort((a,b)=>a.currency.localeCompare(b.currency))
  out.comparisons=[...groups.values()].flatMap(g=>{
    if(g.prices.size<2)return []
    const values=[...g.prices.values()].sort((a,b)=>a.price-b.price||a.supplierId.localeCompare(b.supplierId))
    return [{ingredientId:g.ingredientId,unit:g.unit,currency:g.currency,suppliers:g.prices.size,lowest:values[0],highest:values[values.length-1]}]
  }).sort((a,b)=>a.ingredientId.localeCompare(b.ingredientId)||a.unit.localeCompare(b.unit)||a.currency.localeCompare(b.currency))
  return out
}

export type ConfirmedReceiptReturn={id:string;receipt_id:string;order_id:string|null;currency:string|null;confirmed_at:string;stock_applied:boolean;lines:{lineIndex:number;ingredientId:string;unit:string;quantity:number;unitCost:number|null;landedUnitCost:number|null}[]}
