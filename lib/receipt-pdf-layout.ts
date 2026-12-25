import type { ReceiptTextLine } from "./receiving-receipt"

/** PDF.js text positions are sufficient to preserve table row/column ordering in digital PDFs. */
type TextItem = { str?:string; hasEOL?:boolean; transform?:number[]; width?:number; height?:number }
type Positioned = { text:string; x:number; y:number; width:number; height:number }
export function receiptPdfText(items:readonly TextItem[]):{text:string;lines:ReceiptTextLine[];orientationUncertain?:boolean}{
  const parts:Positioned[]=[]
  let rotated=0
  for(const item of items){
    if(typeof item.str!=="string"||!item.str.trim())continue
    if(!item.transform||item.transform.length!==6||!Number.isFinite(item.transform[4])||!Number.isFinite(item.transform[5])){
      // Non-positioned items: preserve original PDF.js line breaks, never invent a column.
      const text=items.map(x=>typeof x.str==="string"?x.str+(x.hasEOL?"\n":" "):"").join("").trim()
      return {text,lines:text.split("\n").map(text=>({text}))}
    }
    const [a,b,_c,d,x,y]=item.transform
    if(Math.abs(b)>Math.abs(a)*.5)rotated++
    const height=Math.max(1,Math.abs(item.height||0),Math.hypot(a,b),Math.abs(d))
    parts.push({text:item.str,x,y,width:Math.max(0,item.width||0),height})
  }
  parts.sort((a,b)=>b.y-a.y||a.x-b.x)
  const grouped:Positioned[][]=[]
  for(const p of parts){
    const row=grouped[grouped.length-1]
    if(row&&Math.abs(row[0].y-p.y)<= Math.max(2,Math.min(row[0].height,p.height)*.40))row.push(p)
    else grouped.push([p])
  }
  const lines=grouped.map(row=>{
    row.sort((a,b)=>a.x-b.x)
    let text="",right=-Infinity,previousHadSpace=false
    for(const p of row){
      if(text){
        const gap=p.x-right
        // Explicit tab only for a clear table-sized gap; smaller gap is word separation.
        text+=gap>Math.max(9,p.height*.9)?"\t":gap>Math.max(1,p.height*.10)||previousHadSpace?" ":""
      }
      text+=p.text.trim()
      previousHadSpace=/\s$/.test(p.text)
      right=Math.max(right,p.x+p.width)
    }
    const x0=Math.min(...row.map(p=>p.x)),y0=Math.min(...row.map(p=>p.y)),x1=Math.max(...row.map(p=>p.x+p.width)),y1=Math.max(...row.map(p=>p.y+p.height))
    return {text:text.trim(),bounds:{x0,y0,x1,y1}}
  }).filter(l=>l.text)
  return {text:lines.map(l=>l.text).join("\n"),lines,orientationUncertain:parts.length>0&&rotated>parts.length*.2}
}

type Matrix = [number,number,number,number,number,number]
const identity:Matrix=[1,0,0,1,0,0]
const multiply=(a:Matrix,b:Matrix):Matrix=>[
 a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],
 a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],
 a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5],
]
/**
 * Major raster coverage means a sparse digital text layer (e.g. invoice header)
 * may hide actual scanned line items. Small logos alone don't force image OCR.
 * Unknown operator encodings fall back to review/scan rather than trusting header.
 */
export function receiptPdfNeedsOcr(input:{text:string; width:number;height:number;fnArray:readonly number[];argsArray:readonly unknown[];ops:Record<string,number>}):boolean{
  const {text,width,height,fnArray,argsArray,ops}=input
  if(text.replace(/\s/g,"").length<20)return true
  const area=width*height
  if(!Number.isFinite(area)||area<=0)return true
  const imageOps=new Set([ops.paintImageXObject,ops.paintInlineImageXObject,ops.paintImageMaskXObject,ops.paintImageXObjectRepeat,ops.paintInlineImageXObjectGroup,ops.paintImageMaskXObjectGroup,ops.paintImageMaskXObjectRepeat].filter(n=>typeof n==="number"))
  let ctm:Matrix=[...identity],unknownRaster=false,totalCoverage=0
  const stack:Matrix[]=[]
  for(let i=0;i<fnArray.length;i++){
    const op=fnArray[i],args=argsArray[i]
    if(op===ops.save){stack.push([...ctm]);continue}
    if(op===ops.restore){ctm=stack.pop()??[...identity];continue}
    if(op===ops.transform&&Array.isArray(args)&&args.length===6&&args.every(Number.isFinite)){ctm=multiply(ctm,args as Matrix);continue}
    if(op===ops.paintFormXObjectBegin){stack.push([...ctm]);if(Array.isArray(args)&&Array.isArray(args[0])&&args[0].length===6)ctm=multiply(ctm,args[0] as Matrix);continue}
    if(op===ops.paintFormXObjectEnd){ctm=stack.pop()??[...identity];continue}
    if(!imageOps.has(op))continue
    const coverage=Math.abs(ctm[0]*ctm[3]-ctm[1]*ctm[2])/area
    if(!Number.isFinite(coverage)||coverage<.00001)unknownRaster=true
    else totalCoverage+=Math.min(1,coverage)
  }
  // Raster occupying a substantial part of a page is read even when the page
  // has a header/footer text layer. Preserve both layers for review.
  const pricedLines=text.split("\n").filter(line=>/\p{L}/u.test(line)&&/\d+[.,]\d{2}\s*(?:[A-Z]|[€$])?\s*$/i.test(line)).length
  return unknownRaster||totalCoverage>=.12||totalCoverage>=.03&&pricedLines<2
}
