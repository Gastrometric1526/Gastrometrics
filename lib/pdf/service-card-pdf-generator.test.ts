import { beforeEach, describe, expect, it } from "vitest"
import { writeFileSync } from "node:fs"
import { generateServiceCardPDF, type ServiceCardPdfLabels } from "./service-card-pdf-generator"
import { createServiceCardDraft, newServiceCardRow } from "@/lib/service-card"
import { setMainPdfBranding } from "./pdf-branding"

const labels: ServiceCardPdfLabels = { title:"Ficha de servicio",table:"Mesa",event:"Evento",pax:"Comensales",
  arrival:"Llegada",seated:"Sentados",exit:"Salida",menu:"Menu",attention:"Atencion: restricciones y alergias",
  dish:"Plato",quantity:"Ud.",called:"Llamado",sent:"Enviado",time:"Hora",notes:"Notas / cambios",verify:"Confirmar restricciones y alergias con cocina antes de servir.",choice:"Confirmar eleccion" }
const options={businessId:"main",businessName:"Restaurant Demo",labels}
const card=()=> ({...createServiceCardDraft(null,[],"es","2026-12-24"), tableOrEvent:"07", pax:"4",serviceName:"Cena", menuName:"Degustacion 7 pasos",
 arrival:"18:30",seated:"18:45",restrictions:"Asiento 3: frutos secos",rows:["Snack","Pan","Entrada","Pescado","Carne","Prepostre","Postre"].map((label,i)=>newServiceCardRow(String(i),"4",label))})
describe("printable service card",()=>{
  beforeEach(()=>{localStorage.clear();setMainPdfBranding({})})
  it("prints the compact card with table, guests and seven courses, readable restrictions and brand",()=>{
    const doc=generateServiceCardPDF(card(),options)
    const out=doc.output()
    expect(doc.internal.pageSize.getWidth()).toBeCloseTo(105,0)
    expect(doc.getNumberOfPages()).toBe(1)
    for(const text of ["07","4 PAX","18:30","18:45","frutos secos","Snack","Postre","GastroMetrics"])expect(out).toContain(text)
    if(process.env.SERVICE_CARD_PREVIEW_PATH)writeFileSync(process.env.SERVICE_CARD_PREVIEW_PATH,Buffer.from(doc.output("arraybuffer")))
  })
  it("paginates long text without dropping the final course or notes",()=>{
    const draft=card()
    draft.rows=Array.from({length:18},(_,i)=>newServiceCardRow(String(i),"4",("Long dish ".repeat(30))+" ENDROW"+i))
    draft.notes="Note ".repeat(200)+"ENDNOTES"
    const doc=generateServiceCardPDF(draft,options)
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    expect(doc.output()).toContain("ENDROW17")
    expect(doc.output()).toContain("ENDNOTES")
  })
  it("uses A4 four identical A6 copies and A5 physical dimensions",()=>{
    const result=generateServiceCardPDF({...card(),format:"a4-four"},options)
    expect(result.internal.pageSize.getWidth()).toBeCloseTo(210,0)
    expect(result.output().match(/\(Snack\)/g)).toHaveLength(4)
    expect(generateServiceCardPDF({...card(),format:"a5"},options).internal.pageSize.getWidth()).toBeCloseTo(148,0)
  })
})
