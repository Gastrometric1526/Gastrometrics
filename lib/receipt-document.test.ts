import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { receiptPdfNeedsOcr,receiptPdfText } from "./receipt-pdf-layout"
import { planReceiptImageSlices,ReceiptReadError } from "./receipt-document-limits"

const mocks=vi.hoisted(()=>({
  pdfOpen:vi.fn(),getPage:vi.fn(),destroy:vi.fn(),ocr:vi.fn(),photo:vi.fn(),cleanup:vi.fn(),
  ops:{save:1,restore:2,transform:3,paintImageXObject:4,paintFormXObjectBegin:5,paintFormXObjectEnd:6},
}))
vi.mock("pdfjs-dist/legacy/build/pdf.min.mjs",()=>({GlobalWorkerOptions:{},OPS:mocks.ops,getDocument:mocks.pdfOpen}))
vi.mock("@/lib/recipe-import/ocr",()=>({recognizeWithLanguageCheck:mocks.ocr,recognizeReceiptPhotoSections:mocks.photo}))
import { readReceiptDocuments } from "./receipt-document"
import { readReceiptPdfPages } from "./recipe-import/pdf"
import { parseReceivingReceipt } from "./receiving-receipt"

const item=(str:string,x:number,y:number,width=40)=>({str,transform:[10,0,0,10,x,y],width,height:10})
const file=(name:string,type:string,size=100,text="")=>({name,type,size,arrayBuffer:async()=>new ArrayBuffer(size),text:async()=>text}) as File
const pdf=file("synthetic.pdf","application/pdf")
const textPage=[item("Description",10,700),item("Qty",180,700),item("Unit price",250,700),item("Amount",350,700),item("Rice 2kg",10,680),item("2",180,680,8),item("3.00",250,680,20),item("6.00",350,680,20)]
const defaultOps={fnArray:[],argsArray:[]}
const scannedOps={fnArray:[1,3,4,2],argsArray:[null,[300,0,0,350,0,0],["im"],null]}
const logoOps={fnArray:[1,3,4,2],argsArray:[null,[25,0,0,25,0,0],["logo"],null]}
const fakePage=(items:unknown[],operators:unknown=defaultOps)=>({
  getTextContent:async()=>({items}),getOperatorList:async()=>operators,
  getViewport:({scale}:{scale:number})=>({width:400*scale,height:600*scale}),
  render:()=>({promise:Promise.resolve(),cancel:vi.fn()}),cleanup:mocks.cleanup,
})
function doc(pages:Array<ReturnType<typeof fakePage>>){
  mocks.getPage.mockImplementation(async(n:number)=>pages[n-1])
  mocks.pdfOpen.mockReturnValue({promise:Promise.resolve({numPages:pages.length,getPage:mocks.getPage}),destroy:mocks.destroy})
}
const ocrResult=(text:string,confidence=91)=>({text,lines:text.split("\n").map(t=>({text:t,confidence})),confidence,lang:"eng"})
beforeEach(()=>{
  vi.clearAllMocks()
  mocks.destroy.mockResolvedValue(undefined)
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue({} as never)
  vi.spyOn(HTMLCanvasElement.prototype,"toBlob").mockImplementation(cb=>cb(new Blob(["synthetic"],{type:"image/png"})))
  mocks.ocr.mockImplementation(async(_f,_l,_lang,progress)=>{progress?.(.5);progress?.(1);return ocrResult("Oil 2 x 5.00 10.00")})
  mocks.photo.mockImplementation(async(_f,_l,_lang,options)=>{options.onSectionProgress?.(1,1,1);return [{...ocrResult("Milk 1 x 4.00 4.00"),sectionNumber:1}]})
})
afterEach(()=>vi.restoreAllMocks())

describe("PDF rows, raster detection, long receipt limits",()=>{
  it("uses positions rather than arbitrary PDF item order; does not merge unrelated prices",()=>{
    const result=receiptPdfText([...textPage].reverse())
    expect(result.text.split("\n")).toEqual(["Description\tQty\tUnit price\tAmount","Rice 2kg\t2\t3.00\t6.00"])
    expect(result.lines[1].bounds).toEqual({x0:10,y0:680,x1:370,y1:690})
  })
  it("major image on mixed PDF needs OCR, digital receipt with tiny logo does not",()=>{
    const opts={text:"Description Qty Unit price Amount\nRice 2kg 2 3.00 6.00\nMilk 1 4.00 4.00",width:400,height:600,ops:mocks.ops}
    expect(receiptPdfNeedsOcr({...opts,...logoOps})).toBe(false)
    expect(receiptPdfNeedsOcr({...opts,...scannedOps})).toBe(true)
    expect(receiptPdfNeedsOcr({...opts,text:"Invoice heading only, no items",...scannedOps})).toBe(true)
    expect(receiptPdfNeedsOcr({...opts,text:"",...defaultOps})).toBe(true)
    expect(receiptPdfNeedsOcr({...opts,...defaultOps})).toBe(false)
  })
  it("long strips have overlapping sections, reach final pixel and reject limits without truncation",()=>{
    const slices=planReceiptImageSlices(800,8000)
    expect(slices.length).toBeGreaterThan(3)
    expect(slices[0].y).toBe(0)
    expect(slices.at(-1)!.y+slices.at(-1)!.height).toBe(8000)
    expect(slices[1].y).toBeLessThan(slices[0].height)
    expect(()=>planReceiptImageSlices(800,8000,2)).toThrow("page_limit")
    expect(()=>planReceiptImageSlices(10000,10000)).toThrow("image_size_limit")
    expect(()=>planReceiptImageSlices(100,100,0)).toThrow("page_limit")
  })
})
describe("receipt file ingestion via actual shared PDF reader with synthetic dependencies",()=>{
  it("reads every page, preserves mixed text layer for review, OCRs later scanned page, one PDF task",async()=>{
    doc([fakePage(textPage,logoOps),fakePage([],scannedOps),fakePage([item("Digital invoice heading",10,700,140)],scannedOps)])
    mocks.ocr.mockImplementationOnce(async()=>ocrResult("Oil 2 x 5.00 10.00")).mockImplementationOnce(async()=>ocrResult("Milk 1 x 4.00 4.00"))
    const progress:number[]=[]
    const pages=await readReceiptDocuments([pdf],{ocrLang:"eng",fallbackLatin:"eng",onProgress:p=>progress.push(p.fraction)})
    expect(mocks.pdfOpen).toHaveBeenCalledTimes(1)
    expect(mocks.getPage.mock.calls.map(a=>a[0])).toEqual([1,2,3])
    expect(mocks.ocr).toHaveBeenCalledTimes(2)
    expect(mocks.destroy).toHaveBeenCalledTimes(1)
    expect(mocks.cleanup).toHaveBeenCalledTimes(3)
    expect(pages.map(p=>[p.pageNumber,p.source])).toEqual([[1,"pdf-text"],[2,"ocr"],[3,"ocr"]])
    expect(pages[2]).toMatchObject({textLayer:"Digital invoice heading",issues:["uncertain_page"]})
    expect(parseReceivingReceipt(pages).lines.map(l=>[l.name,l.quantity,l.lineTotal])).toEqual([["Rice 2kg",2,6],["Oil",2,10],["Milk",1,4]])
    expect(progress.at(-1)).toBe(1)
    expect(progress.every((p,i)=>i===0||p>=progress[i-1])).toBe(true)
  })
  it("groups only by explicit file grouping; manual receipt no file is valid",async()=>{
    const a=file("a.jpg","image/jpeg"),b=file("b.jpg","image/jpeg")
    expect(await readReceiptDocuments([],{ocrLang:"eng",fallbackLatin:"eng"})).toEqual([])
    const first=await readReceiptDocuments([a,b],{ocrLang:"eng",fallbackLatin:"eng"})
    expect(first.map(p=>p.documentId)).toEqual(["document-1","document-2"])
    const same=await readReceiptDocuments([a,b],{ocrLang:"eng",fallbackLatin:"eng",documentGroupByFile:["same","same"]})
    expect(same.map(p=>p.documentId)).toEqual(["same","same"])
    expect(mocks.photo.mock.calls[0][3].maxSections).toBe(19)
  })
  it("rejects oversize, unsupported and too many PDF pages without starting scan",async()=>{
    await expect(readReceiptDocuments([file("big.pdf","application/pdf",21*1024*1024)],{ocrLang:"eng",fallbackLatin:"eng"})).rejects.toMatchObject({code:"file_size_limit",fileIndex:0})
    await expect(readReceiptDocuments([file("bad.docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document")],{ocrLang:"eng",fallbackLatin:"eng"})).rejects.toMatchObject({code:"unsupported_file"})
    doc(Array.from({length:21},()=>fakePage([])))
    await expect(readReceiptDocuments([pdf],{ocrLang:"eng",fallbackLatin:"eng"})).rejects.toMatchObject({code:"page_limit"})
    expect(mocks.getPage).not.toHaveBeenCalled()
    expect(mocks.ocr).not.toHaveBeenCalled()
    expect(mocks.destroy).toHaveBeenCalledTimes(1)
  })
  it("aborts pending PDF page text and destroys the task; returns no partial document",async()=>{
    let started:()=>void=()=>{}
    const blocker=new Promise<void>(r=>{started=r})
    const first=fakePage(textPage)
    const blocked=fakePage([])
    blocked.getTextContent=()=>{started();return new Promise(()=>{})}
    doc([first,blocked])
    const controller=new AbortController()
    const promise=readReceiptPdfPages(pdf,{ocrLang:"eng",fallbackLatin:"eng",maxPages:20,fileIndex:0,documentId:"receipt",signal:controller.signal})
    await blocker
    controller.abort()
    await expect(promise).rejects.toMatchObject({name:"AbortError"})
    expect(mocks.destroy).toHaveBeenCalledTimes(1)
    expect(mocks.cleanup).toHaveBeenCalledTimes(2)
  })
  it("rejects unreadable second image batch rather than returning first file as a completed receipt",async()=>{
    mocks.photo.mockResolvedValueOnce([{...ocrResult("Rice 1 x 2.00 2.00"),sectionNumber:1}]).mockRejectedValueOnce(new Error("synthetic failure, no raw output"))
    await expect(readReceiptDocuments([file("a.jpg","image/jpeg"),file("b.jpg","image/jpeg")],{ocrLang:"eng",fallbackLatin:"eng"})).rejects.toMatchObject({name:"ReceiptReadError",code:"read_failed",fileIndex:1})
  })
})
