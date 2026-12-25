import type { OcrLine } from "@/lib/recipe-import/ocr-constants"
import type { Unit } from "@/types/ingredient"

export type LabelQuantityHint = { label: string; amount: number; unit: Unit }
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,120)
const quantityUnit: Record<string, Unit> = { g:"gramos",kg:"kilogramos",ml:"mililitros",l:"litros" }
/** Literal, confidence-gated OCR hints that the person must select from the
 * actual label. Neither an isolated number nor a serving size becomes content.
 * Explicit multi-packs with both factors are presented as their full size. */
export function labelHints(lines: readonly OcrLine[]) {
 const names:string[] = [], quantities:LabelQuantityHint[] = []
 const seen=new Set<string>()
 for(const line of lines.slice(0,40)){
  if(!Number.isFinite(line.confidence)||line.confidence<70||typeof line.text!=="string")continue
  const label=clean(line.text)
  if(!label)continue
  const normalized=label.toLowerCase()
  // Ignore obvious serving/nutrition rows; avoid proposing them as packaging.
  if(/\b(serving|nutrition|nutri[cç]i[oó]n|per\s*100|porci[oó]n|portion|portions|portioner|prote[ií]na|kcal|sugars|az[uú]car)\b/i.test(normalized))continue
  const match=normalized.match(/(?:^|\s)(?:(\d{1,4})\s*[x×]\s*)?(\d{1,9}(?:[.,]\d{1,5})?)\s*(kg|ml|g|l)(?:$|\s|[.)])/i)
  if(match){
   const count=match[1]?Number(match[1]):1,amount=Number(match[2].replace(",","."))*count,unit=quantityUnit[match[3].toLowerCase()]
   if(unit&&count>=1&&Number.isFinite(amount)&&amount>0&&amount<=1e9){
    const key=`${amount}:${unit}`
    if(!seen.has(key)){quantities.push({label,amount,unit});seen.add(key)}
   }
  } else if(names.length<3 && label.length>=3 && /\p{L}{2}/u.test(label) && !/\d{5,}/.test(label) && !/^(?:net\b|netto\b|contenido\b|poids\b|peso\b|ingredientes\b|ingredients\b|al[l]?erg)/i.test(label) && !names.includes(label)) names.push(label)
 }
 return {names,quantities:quantities.slice(0,4)}
}
