import { jsPDF } from "jspdf"
import { readReceiptDocuments } from "@/lib/receipt-document"
import { parseReceivingReceipt } from "@/lib/receiving-receipt"
function scanImage(rows:string[],width=1200,height=1500,font=40,gap=85){
 const c=document.createElement("canvas");c.width=width;c.height=height
 const x=c.getContext("2d")!;x.fillStyle="#fff";x.fillRect(0,0,width,height);x.fillStyle="#111";x.font=`bold ${font}px monospace`
 rows.forEach((row,i)=>x.fillText(row,45,95+gap*i))
 return c
}
;(window as any).runReceiptSmoke=async()=>{
 const doc=new jsPDF({orientation:"portrait",unit:"mm",format:"a4"})
 doc.setFontSize(13)
 doc.text("SYNTHETIC RECEIPT / USD",12,20)
 ;[["Description",12],["Qty",90],["Unit price",120],["Amount",166]].forEach(([s,x])=>doc.text(String(s),Number(x),40))
 ;[["BROWN RICE 2KG",12],["2",90],["3.00",120],["6.00",166]].forEach(([s,x])=>doc.text(String(s),Number(x),50))
 doc.addPage()
 const scan=scanImage(["OIL 2 x 5.00 10.00","SALT 1 x 3.00 3.00","FLOUR 1 x 8.00 8.00","SUGAR 2 x 2.00 4.00","BEANS 1 x 7.00 7.00","HERBS 1 x 1.00 1.00"])
 doc.addImage(scan.toDataURL("image/png"),"PNG",12,12,175,219)
 doc.addPage()
 doc.text("SYNTHETIC DIGITAL HEADER WITH SCANNED ITEMS",12,15)
 const mixed=scanImage(["MILK 1 x 4.00 4.00","CHEESE 2 x 6.00 12.00","BREAD 3 x 2.00 6.00","BUTTER 1 x 5.00 5.00","CREAM 1 x 4.00 4.00","TOTAL 70.00"])
 doc.addImage(mixed.toDataURL("image/png"),"PNG",12,28,175,219)
 const file=new File([doc.output("blob")],"synthetic.pdf",{type:"application/pdf"})
 const events:any[]=[]
 const pages=await readReceiptDocuments([file],{ocrLang:"eng",fallbackLatin:"eng",onProgress:p=>events.push(p)})
 const parsed=parseReceivingReceipt(pages,{currency:"USD"})
 return {pages:pages.map(p=>({number:p.pageNumber,source:p.source,confidence:p.confidence,text:p.text,layer:p.textLayer??null})),lines:parsed.lines.map(l=>[l.name,l.quantity,l.unitPrice,l.lineTotal]),events:events.map(e=>e.fraction),done:events.at(-1),issues:parsed.documents[0]?.issues}
}
;(window as any).runLongSmoke=async()=>{
 const rows=Array.from({length:35},(_,i)=>i===0?"FIRST RICE 1 x 2.00 2.00":i===34?"LAST OIL 2 x 5.00 10.00":`PRODUCT ${String(i+1).padStart(2,"0")} 1 x 1.00 1.00`)
 const long=scanImage(rows,900,4500,30,121)
 const blob=await new Promise<Blob>((r,j)=>long.toBlob(b=>b?r(b):j("no blob"),"image/png"))
 const events:any[]=[]
 const pages=await readReceiptDocuments([new File([blob],"synthetic-long.png",{type:"image/png"})],{ocrLang:"eng",fallbackLatin:"eng",onProgress:e=>events.push(e)})
 const r=parseReceivingReceipt(pages,{currency:"USD"})
 return {sections:pages.map(p=>({section:p.sectionNumber,text:p.text,confidence:p.confidence})),lines:r.lines.map(l=>[l.name,l.quantity,l.unitPrice,l.lineTotal]),overlaps:r.overlaps.length,events:events.map(e=>e.fraction),done:events.at(-1)}
}
