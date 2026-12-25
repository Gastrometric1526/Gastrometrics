import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {act} from "react"
import {createRoot,type Root} from "react-dom/client"
import translations from "@/lib/i18n/all-translations"
import type {Ingredient} from "@/types/ingredient"
import type {ReceiptSourcePage} from "@/lib/receiving-receipt"
const read=vi.hoisted(()=>vi.fn())
vi.mock("@/lib/receipt-document",()=>({readReceiptDocuments:read}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({language:"es",t:(k:string)=>(translations.es as Record<string,string>)[k]??k})}))
import {ReceiptOcrReviewDialog,type ReceiptOcrReviewDialogProps,type ReceiptReviewScannedSelection} from "./receipt-ocr-review-dialog"
;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
globalThis.ResizeObserver??=class{observe(){}unobserve(){}disconnect(){}} as unknown as typeof ResizeObserver
Element.prototype.scrollIntoView??=()=>{}
const catalog=[
  {id:"oil-existing",name:"Aceite",unit:"mililitros",supplier:"Proveedor A",presentation:"Botella",originalNetContent:500,pricing:{netContent:450}},
  {id:"oil-other",name:"Aceite",unit:"mililitros",supplier:"Proveedor B"},
  {id:"rice-1",name:"Arroz",unit:"gramos",supplier:"Proveedor B"},
] as Ingredient[]
let root:Root,container:HTMLElement
const onConfirm=vi.fn(),onOpenChange=vi.fn()
const props=():ReceiptOcrReviewDialogProps=>({open:true,onOpenChange,ingredients:catalog,suppliers:[{id:"s1",name:"Proveedor A"}],businessCurrency:"DKK",allowCosts:true,allowOcr:true,onConfirm})
const button=(txt:string,scope:ParentNode=document.body)=>[...scope.querySelectorAll("button")].find(b=>b.textContent?.trim()===txt)!
const partialButton=(txt:string,scope:ParentNode=document.body)=>[...scope.querySelectorAll("button")].find(b=>b.textContent?.includes(txt))!
const rows=()=>[...document.querySelectorAll<HTMLElement>("[data-receipt-review-row]")]
async function click(el:HTMLElement){expect(el).toBeTruthy();await act(async()=>el.click())}
async function setValue(input:HTMLInputElement,value:string){
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!
 await act(async()=>{setter.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));input.dispatchEvent(new Event("change",{bubbles:true}))})
}
async function selectValue(input:HTMLSelectElement,value:string){await act(async()=>{input.value=value;input.dispatchEvent(new Event("change",{bubbles:true}))})}
async function choose(row:HTMLElement,supplier:string){
 const trigger=row.querySelector("button[role=combobox]") as HTMLButtonElement
 await act(async()=>{trigger.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0}));trigger.click()})
 const item=[...document.querySelectorAll<HTMLElement>("[data-receipt-ingredient-option]")].find(i=>i.textContent?.includes(supplier))!
 await click(item)
}
async function review(){
 const tick=[...document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].find(i=>i.parentElement?.textContent?.includes("Confirmo que revisé"))!
 await click(tick)
}
const sourcePage=(id:string,pageNumber:number,text:string):ReceiptSourcePage=>({id,documentId:"doc",fileIndex:0,pageNumber,source:"ocr",text,confidence:92})
beforeEach(()=>{container=document.body.appendChild(document.createElement("div"));root=createRoot(container);vi.clearAllMocks();onConfirm.mockResolvedValue({status:"confirmed"})})
afterEach(()=>{act(()=>root.unmount());container.remove()})

describe("actual receipt review dialog",()=>{
 it("lower plan has manual receipt but not OCR; explicit duplicate ingredient ID, no costs when restricted",async()=>{
  await act(async()=>root.render(<ReceiptOcrReviewDialog {...props()} allowOcr={false} allowCosts={false}/>))
  expect(document.querySelector('[data-testid="receipt-ocr-file"]')).toBeNull()
  expect(document.querySelector('[data-testid="receipt-ocr-locked"]')?.textContent).toContain("Sous Chef")
  await click(button("Agregar ingrediente"))
  expect(rows()).toHaveLength(1)
  await choose(rows()[0],"Proveedor B ·")
  // The actual selected ingredient is the duplicate supplier B, not the first name.
  await setValue(rows()[0].querySelector('input[id^="rec-q-"]') as HTMLInputElement,"1000")
  expect(rows()[0].querySelector('input[id^="rec-price-"]')).toBeNull()
  await review()
  await click(button("Confirmar recepción"))
  expect(onConfirm).toHaveBeenCalledTimes(1)
  expect(onConfirm.mock.calls[0][0]).toMatchObject({currency:null,sourceDocumentCount:0,lines:[{ingredientId:"oil-other",unit:"mililitros",quantity:1000,unitCost:null}]})
  expect(onOpenChange).toHaveBeenCalledWith(false)
 })
 it("OCR reviews actual parsed rows, no automatic match, explicit presentation suggestion and excluded line",async()=>{
  read.mockResolvedValue([sourcePage("a",1,"DKK\nOIL 500ml 2 x 5.00 10.00"),sourcePage("b",2,"RICE 1 x 6.00 6.00\nTOTAL 16.00")])
  await act(async()=>root.render(<ReceiptOcrReviewDialog {...props()}/>))
  const upload=document.querySelector('[data-testid="receipt-ocr-file"]') as HTMLInputElement
  Object.defineProperty(upload,"files",{value:[new File(["fixture"],"receipt.pdf",{type:"application/pdf"})],configurable:true})
  await act(async()=>upload.dispatchEvent(new Event("change",{bubbles:true})))
  await vi.waitFor(()=>expect(rows()).toHaveLength(2))
  expect(document.querySelector('[data-testid="receipt-ocr-pages"]')?.getAttribute("data-page-count")).toBe("2")
  expect(rows()[0].textContent).toContain("OIL 500ml")
  expect(rows()[0].querySelector("button[role=combobox]")?.textContent).toContain("Seleccionar ingrediente")
  expect((rows()[0].querySelector('input[id^="rec-q-"]') as HTMLInputElement).disabled).toBe(true)
  expect(onConfirm).not.toHaveBeenCalled()
  await choose(rows()[0],"Proveedor A")
  expect((rows()[0].querySelector('input[id^="rec-q-"]') as HTMLInputElement).value).toBe("")
  await click(partialButton("Usar cantidad sugerida",rows()[0]))
  expect((rows()[0].querySelector('input[id^="rec-q-"]') as HTMLInputElement).value).toBe("1000")
  await setValue(rows()[0].querySelector('input[id^="rec-price-"]') as HTMLInputElement,"0")
  await setValue(document.querySelector("#receipt-review-currency") as HTMLInputElement,"DKK")
  await selectValue(document.querySelector("#receipt-review-supplier") as HTMLSelectElement,"s1")
  await click(button("Excluir de esta recepción",rows()[1]))
  await review()
  await click(button("Confirmar recepción"))
  expect(onConfirm.mock.calls[0][0]).toMatchObject({currency:"DKK",sourceDocumentCount:1,lines:[{ingredientId:"oil-existing",quantity:1000,unit:"mililitros",unitCost:0,supplierId:"s1"}]})
 })
 it("scanner stages entire batch or nothing; uncertain retry uses exact same payload and no duplicate mutation",async()=>{
  let stage:((lines:readonly ReceiptReviewScannedSelection[])=>boolean)|null=null
  let scanContext:unknown
  const p={...props(),allowOcr:false,renderScanner:(fn:any,ctx:any)=>{stage=fn;scanContext=ctx;return <span>Scanner synthetic adapter</span>}}
  onConfirm.mockResolvedValueOnce({status:"uncertain"}).mockResolvedValueOnce({status:"confirmed"})
  await act(async()=>root.render(<ReceiptOcrReviewDialog {...p}/>))
  await selectValue(document.querySelector("#receipt-review-supplier") as HTMLSelectElement,"s1")
  expect(scanContext).toEqual({supplierId:"s1",market:null})
  const valid={ingredientId:"oil-existing",quantity:1000,unit:"mililitros",package:{presentationId:"verified-pack",packageQuantity:2,packageContent:500,packageUnit:"mililitros"}}
  await act(async()=>{expect(stage!([valid,{ingredientId:"not-in-business",unit:"gramos",quantity:100}])).toBe(false)})
  expect(rows()).toHaveLength(0)
  await act(async()=>{expect(stage!([valid])).toBe(true)})
  expect(rows()).toHaveLength(1)
  expect(onConfirm).not.toHaveBeenCalled()
  const oldStage=stage!
  await review()
  expect(oldStage([valid])).toBe(false)
  await click(button("Confirmar recepción"))
  expect(onConfirm).toHaveBeenCalledTimes(1)
  const first=onConfirm.mock.calls[0][0]
  expect(first.lines[0]).toMatchObject({ingredientId:"oil-existing",quantity:1000,unitCost:null,presentationId:"verified-pack",packageQuantity:2,supplierId:"s1"})
  expect(button("Cerrar").disabled).toBe(true)
  expect((rows()[0].querySelector('input[id^="rec-q-"]') as HTMLInputElement).disabled).toBe(true)
  expect(oldStage([valid])).toBe(false)
  await click(button("Reintentar la misma operación"))
  expect(onConfirm).toHaveBeenCalledTimes(2)
  expect(onConfirm.mock.calls[1][0]).toEqual(first)
  expect(onOpenChange).toHaveBeenCalledWith(false)
 })
 it("cancelled reading never replaces a prior manual draft",async()=>{
  read.mockImplementation((_files,opts)=>new Promise((_,reject)=>opts.signal.addEventListener("abort",()=>reject(new DOMException("cancel","AbortError")))))
  await act(async()=>root.render(<ReceiptOcrReviewDialog {...props()}/>))
  await click(button("Agregar ingrediente"))
  const upload=document.querySelector('[data-testid="receipt-ocr-file"]') as HTMLInputElement
  Object.defineProperty(upload,"files",{value:[new File(["x"],"photo.png",{type:"image/png"})],configurable:true})
  await act(async()=>upload.dispatchEvent(new Event("change",{bubbles:true})))
  await vi.waitFor(()=>expect(button("Cancelar lectura")).toBeTruthy())
  await click(button("Cancelar lectura"))
  await vi.waitFor(()=>expect(button("Cancelar lectura")).toBeFalsy())
  expect(rows()).toHaveLength(1)
  expect(onConfirm).not.toHaveBeenCalled()
 })
})
