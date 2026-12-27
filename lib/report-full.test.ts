import { describe, expect, it } from "vitest"
import { writeFileSync } from "node:fs"
import { allowedReportOptions, buildReportTables, REPORT_OPTIONS, type ReportData } from "./report-export"
import { aggregateSalesByDish, computeCOGS } from "./sales-analytics"
import { buildImportLines, emptyTicket, ticketsToSave, summarizeTickets } from "./manual-sales"
import { emptyCashUp } from "./cash-up"
import { generateReportPDF } from "./pdf/report-pdf-generator"
import { formatCurrency } from "./currency"
import { setCurrentCurrencyCode } from "./currency"
import translations from "@/lib/i18n/all-translations"
import type { TranslationKey } from "@/lib/i18n/translations"
import type { SalesImport } from "@/types/sales-import"
import type { Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import type { InventoryItem, InventorySnapshot } from "@/types/inventory"
import type { PurchaseOrder } from "@/types/purchase-order"

const range={from:"2026-12-01",to:"2026-12-21"}
const today=range.to
const t=(key:TranslationKey)=>key
const all=REPORT_OPTIONS.map((o)=>o.id)
const recipes = [["r1","Lomo al carbón",10,30],["r2","Pescado de temporada",12,35],["r3","Risotto de hongos",5,22]].map(([id,name,cost,price])=>({id,name,costPerServing:cost,totalCost:cost,unitPrice:price,classification:"Carnes y asados (Rôtisseur)",ingredients:[],businessId:"demo"} as unknown as Recipe))
const ingredients = [["i1","Lomo de res",18],["i2","Pescado",12],["i3","Arroz",3]].map(([id,name,price])=>({id,name,unit:"kilogramos",category:"RES",pricing:{pricePerUnit:price,purchasePrice:price,netContent:0.9},originalNetContent:1,merma:{enabled:true,useGlobal:false,customPercentage:10}} as unknown as Ingredient))
const inventory=ingredients.map((ing,i)=>({id:ing.id,name:ing.name,unit:ing.unit,currentStock:10+i*2,price:ing.pricing.purchasePrice,stockCountedAt:i===2?null:today,status:"normal"} as InventoryItem))
const order=(id:string,date:string,price:number,unit="kilogramos",ingredientId="i1")=>({id,name:id,number:1,date,receivedAt:date,status:"received",supplier:"Distribuidora Norte",total:price*10,recipes:[],items:[{ingredientId,name:"Lomo de res",unit,totalQuantity:10,quantityToBuy:10,costPerUnit:price,purchaseCost:price*10,supplier:"Distribuidora Norte"}]} as PurchaseOrder)
const orders=[order("o1","2026-12-02",18),order("o2","2026-12-09",19),order("o3","2026-12-16",20),order("o4","2026-12-10",99,"gramos"),order("future","2026-12-22",999),{...order("cancel","2026-12-14",555),status:"cancelled" as const}]
const snap=(type:"initial"|"final",date:string,quantity:number)=>({id:type,type,date,division:"Inventario Global",modifiedItems:3,totalValue:0,items:ingredients.map((ing)=>({id:ing.id,name:ing.name,unit:ing.unit,category:ing.category,quantity,price:ing.pricing.purchasePrice,totalPrice:quantity*ing.pricing.purchasePrice}))} as InventorySnapshot)
const sale=(date:string,n:number)=> {
  const tickets=recipes.map((r,i)=>{
    const tk=emptyTicket(date+"-"+i,{guests:4,channel:i===0?"dine_in":"takeaway",payment:i===0?"cash":"card",tip:10})
    return {...tk,items:[{id:tk.id+"-item",sourceType:"recipe" as const,refId:r.id,name:r.name,unitPrice:r.unitPrice!,unitCost:r.costPerServing!,quantity:n}]}
  })
  return {id:date,businessId:"demo",fileName:"DEMO",source:"manual",importedAt:date,periodStart:date,periodEnd:date,totalRevenue:0,totalTheoreticalCost:0,lineCount:3,unmatchedDishNames:[],lines:buildImportLines(tickets,date),tickets:ticketsToSave(tickets),cashUp:{...emptyCashUp(date),countedCash:30*n+7,terminalTotal:57*n+24,transferTotal:0}} as SalesImport
}
const sales=[sale("2026-11-30",9),sale("2026-12-02",20),sale("2026-12-09",24),sale("2026-12-16",28),sale("2026-12-20",16),sale("2026-12-22",999)]
const data: ReportData={
  recipes,sellables:recipes,ingredients,inventory,menus:[],orders,sales,
  inventoryHistory:[snap("initial",range.from,8),snap("final",range.to,9)],
  stations:{stations:[{id:"s1",name:"Calientes",classifications:[],productIds:["i1","i2"]},{id:"s2",name:"Fríos",classifications:[],productIds:["i2","i3"]}]},
  staff:{staff:[{id:"a",name:"Cocina A",role:"Cocina",hourlyRate:15},{id:"b",name:"Sala B",role:"Sala",hourlyRate:12}],shifts:[{id:"s1",staffId:"a",date:"2026-12-09",start:"08:00",end:"16:00",hours:8,rate:15},{id:"s2",staffId:"b",date:"2026-12-16",start:"08:00",end:"16:00",hours:8,rate:12}]},
  changes:[],valuationMethod:"last_purchase",expenses:{laborCosts:500,rent:200,utilities:50,operationalCosts:30,marketing:20,otherExpenses:30}
}
function report(input=data,selection=all,full=true) {return buildReportTables(input,selection,range,"week",t,today,full)}
describe("complete report, real data and permitted scope",()=>{
  it("uses the six ordered chapter groups and preserves every selected detailed row",()=>{
    const full=report()
    expect([...new Set(full.map((x)=>x.group))]).toEqual([0,1,2,3,4,5])
    const plain=report(data,all,false)
    expect(full.filter((x)=>!x.summaryOnly).map((x)=>x.title).sort()).toEqual(plain.map((x)=>x.title).sort())
    for(const table of plain) expect(full.find((x)=>x.title===table.title&&!x.summaryOnly)?.rows).toEqual(table.rows)
    expect(new Set(allowedReportOptions({finance:true,staff:true,cash:true}).map(o=>o.id)).size).toBe(15)
    expect(allowedReportOptions({finance:true,staff:true,cash:true,serviceTiming:true})).toHaveLength(16)
    const limited=allowedReportOptions({finance:false,staff:false,cash:false}).map(o=>o.id)
    expect(report(data,limited).some((x)=>x.group===1||x.group===5)).toBe(false)
    expect(report(data,limited).some((x)=>x.summaryOnly)).toBe(false)
  })
  it("sales weekly chart reconciles with the filtered sales and never uses dates outside range",()=>{
    const chart=report().find(x=>x.title==="report_chart_sales_weeks")!.charts![0]
    const filtered=sales.filter(s=>s.periodStart!>=range.from&&s.periodStart!<=range.to)
    const expected=aggregateSalesByDish(filtered,recipes).reduce((sum,d)=>sum+d.revenue,0)
    expect(chart.points.reduce((sum,p)=>sum+(p.amount??0),0)).toBeCloseTo(expected)
    const channel=report().find(x=>x.title==="report_export_sales_channels")!.charts![0]
    expect(channel.points.reduce((sum,p)=>sum+(p.amount??0),0)).toBeCloseTo(summarizeTickets(sales,range).revenue)
  })
  it("shows individual price observations only with stable ingredient ID and matching unit",()=>{
    const tb=report().find(x=>x.title==="estadisticas_price_history_title")!
    expect(tb.charts).toHaveLength(1)
    expect(tb.charts![0].points.map(p=>p.amount)).toEqual([18,19,20])
    expect(tb.rows.length).toBeGreaterThan(3)
    expect(tb.rows.some((r) => r[3].endsWith("/gramos"))).toBe(true)
  })
  it("station bars are individual count progress and forecast gaps remain missing",()=>{
    const station=report().find(x=>x.title==="stats_stations_title")!
    expect(station.charts![0].points.map(p=>p.display)).toEqual(["2 / 2","1 / 2"])
    expect(station.charts![0].points.map(p=>p.amount)).toEqual([100,50])
    const forecast=report().find(x=>x.title==="forecast_title")!
    expect(forecast.charts![0].points.some(p=>p.amount===null&&p.display==="—")).toBe(true)
  })
  it("finance composition reconciles with existing COGS and net sales, rejects partial/global mismatches and losses",()=>{
    const f=report().find(x=>x.title==="finanzas_pnl_title")!
    const chart=f.charts!.find(x=>x.kind==="composition")!
    expect(chart).toBeTruthy()
    const cogs=computeCOGS({snapshots:data.inventoryHistory,purchaseOrders:orders,periodStart:range.from,periodEnd:range.to,currentInventoryValue:0})
    expect(chart.points[0].amount).toBe(cogs.cogs)
    const sum=chart.points.reduce((s,p)=>s+(p.amount??0),0)
    expect(f.rows[0][1]).toBe(formatCurrency(sum))
    const partial={...data,inventoryHistory:[data.inventoryHistory[0],{...data.inventoryHistory[1],items:data.inventoryHistory[1].items!.slice(0,2)}]}
    const p=report(partial).find(x=>x.title==="finanzas_pnl_title")!
    expect(p.charts?.some(c=>c.kind==="composition")??false).toBe(false)
    expect(p.rows.find(r=>r[0]==="finanzas_pnl_cogs")?.[1]).toBe("—")
    const loss=report({...data,expenses:{...data.expenses!,rent:1e6}}).find(x=>x.title==="finanzas_pnl_title")!
    expect(loss.charts?.some(c=>c.kind==="composition")??false).toBe(false)
  })
  it("renders a synthetic complete PDF using the actual model and renderer",()=>{
    setCurrentCurrencyCode("USD")
    const es=(key:TranslationKey)=>(translations.es as Record<string,string>)[key]??key
    const tables=buildReportTables(data,all,range,"week",es,today,true)
    const pdf=generateReportPDF(tables,{businessId:"demo",businessName:"COCINA DEMO - DATOS FICTICIOS",title:es("report_export_full"),rangeLabel:"01/12/2026 – 21/12/2026",currency:"Moneda: USD",selectionLabel:es("report_export_sections"),emptyLabel:es("report_export_empty"),full:true})
    expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(6)
    expect(pdf.output()).toContain("Panorama del negocio")
    if(process.env.GM_FULL_REPORT_PDF)writeFileSync(process.env.GM_FULL_REPORT_PDF,Buffer.from(pdf.output("arraybuffer")))
    setCurrentCurrencyCode("HNL")
  })
})
