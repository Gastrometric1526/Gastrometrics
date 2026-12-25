import {jsPDF} from "jspdf"
import {pdfColors} from "./pdf-colors"
import {isWhiteLabelPdf,pdfHeaderName,PDF_BRAND} from "./pdf-branding"
import {ensureCjkPdfFont,isCjkPdfFontActive} from "./pdf-cjk-font"
import {safeFilePart} from "./pdf-filename"
import {normalizeBarcode} from "@/lib/barcode/identity"
import type {LanguageCode} from "@/lib/i18n/translations"
export const LABEL_WIDTH=100,LABEL_HEIGHT=43
export function barcodeLabelHeader(businessId:string|null,businessName?:string){
 const name=pdfHeaderName(businessId,businessName)
 return isWhiteLabelPdf(businessId)?name:[...new Set([PDF_BRAND,name].filter(Boolean))].join(" · ")
}
type LabelOptions={name:string;code:string;caption:string;businessId:string|null;businessName?:string;language:LanguageCode;png:Uint8Array}
export function buildIngredientBarcodeLabel(input:LabelOptions){
 const identity=normalizeBarcode(input.code,"Code128")
 if(!identity.ok||identity.identity.kind!=="internal"||identity.identity.entity!=="ingredient"||!input.png.length)throw Error("invalid-label")
 const doc=new jsPDF({orientation:"landscape",unit:"mm",format:[LABEL_WIDTH,LABEL_HEIGHT]})
 const colors=pdfColors(input.businessId),clean=(s:string)=>s.replace(/[\u0000-\u001f\u007f]/g," ").trim()
 const fit=(str:string,w:number,size:number)=>{let s=clean(str);doc.setFontSize(size);while(s.length>1&&doc.getTextWidth(s)>w)s=s.slice(0,-2)+"…";return s}
 doc.setDrawColor(220,213,205);doc.roundedRect(1,1,98,41,.8,.8,"S")
 doc.setFillColor(...colors.fill);doc.rect(1,1,98,1.5,"F")
 doc.setFont("helvetica","normal").setTextColor(...colors.ink);doc.text(fit(barcodeLabelHeader(input.businessId,input.businessName),92,8),3.5,6.6)
 doc.setFont("helvetica","bold").setTextColor(42,33,28);doc.text(fit(input.name,92,14),3.5,12.7)
 doc.setFont("helvetica","normal").setTextColor(...colors.ink);doc.text(fit(input.caption,92,8),3.5,16.9)
 // Exact real Code128 image; monochrome bars/quiet zone untouched. Physical
 // label 100×43 mm, not a crop of an A4 document.
 doc.addImage(input.png,"PNG",4.2,18.5,91.6,15.2)
 doc.setFont("helvetica","normal").setTextColor(42,33,28).setFontSize(9)
 doc.text(input.code,50,37.7,{align:"center"})
 return {doc,filename:`Etiqueta_${safeFilePart(input.name)}.pdf`}
}
export async function downloadIngredientBarcodeLabel(input:Omit<LabelOptions,"png">&{barcode:Blob},stillAllowed:()=>boolean|Promise<boolean>){
 if(!await stillAllowed())throw Error("label-scope-changed")
 if(input.language==="zh"){await ensureCjkPdfFont();if(!isCjkPdfFontActive())throw Error("label-font-unavailable")}
 const png=new Uint8Array(await input.barcode.arrayBuffer())
 const {doc,filename}=buildIngredientBarcodeLabel({...input,png})
 if(!await stillAllowed())throw Error("label-scope-changed")
 doc.save(filename)
}
