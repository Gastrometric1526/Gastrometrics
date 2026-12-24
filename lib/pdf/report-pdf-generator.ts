import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { drawPdfHeader, PDF_CONTENT_TOP } from "./pdf-header"
import { pdfColors } from "./pdf-colors"
import { pdfFooterPrefix, pdfHeaderName } from "./pdf-branding"
import { safeFilePart } from "./pdf-filename"
import { getPdfLabels } from "@/lib/i18n/pdf-labels"
import { fileDate, formatDateTime } from "@/lib/date-format"
import { recordPdfExport } from "./track-export"
import type { ReportChart, ReportChartPoint, ReportTable } from "@/lib/report-export"

export interface ReportPdfOptions {
  businessId: string
  businessName?: string
  businessLogo?: string
  title: string
  rangeLabel: string
  emptyLabel: string
  currency: string
  selectionLabel: string
  full?: boolean
}

/** Reportes personalizados: tablas paginadas, mismo encabezado, pie y color de negocio que los otros PDF. */
export function generateReportPDF(tables: ReportTable[], options: ReportPdfOptions): jsPDF {
  if (!tables.length) throw new Error("empty-report")
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  const theme = pdfColors(options.businessId)
  const labels = getPdfLabels()
  const margin = 14
  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()
  let y = PDF_CONTENT_TOP
  const usable = width - margin * 2
  const bottom = height - 19
  function pageRoom(space: number) {
    if (y + space <= bottom) return
    doc.addPage()
    y = PDF_CONTENT_TOP
  }
  // Every block uses the same content boundaries. Charts and long translated
  // labels paginate rather than shrink below legible print size.
  const textBlock = (text: string, size: number, step: number, color: [number,number,number], bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal")
    doc.setFontSize(size)
    doc.setTextColor(...color)
    const lines: string[] = doc.splitTextToSize(text, usable)
    for (const line of lines) {
      pageRoom(step + 1)
      doc.text(line, margin, y + step - 1)
      y += step
    }
    y += options.full ? 1 : 2
  }
  const muted: [number,number,number] = [95,95,95]
  const dark: [number,number,number] = [32,32,32]
  let activeGroup: number | undefined
  let groupIndex = 0
  if (!options.full) {
    textBlock(options.rangeLabel,18,7,dark,true)
    textBlock(options.selectionLabel + ": " + [...new Set(tables.map((t) => t.title))].join(" / "),9,4,muted)
    y += 4
  }

  function drawChart(chart: ReportChart) {
    const points = chart.points.filter((p) => p.amount === null || Number.isFinite(p.amount))
    if (!points.some((p) => p.amount !== null)) return
    pageRoom(30)
    if (chart.title) textBlock(chart.title,10,4,theme.ink,true)
    if (chart.note) textBlock(chart.note,8,3.5,muted)
    const valid = points.filter((p): p is ReportChartPoint & {amount: number} => p.amount !== null)
    if (chart.kind === "composition") {
      const total = valid.reduce((sum,p) => sum + p.amount,0)
      if (valid.length !== points.length || total <= 0 || valid.some((p) => p.amount < 0)) return
      pageRoom(14)
      let x = margin
      valid.forEach((p,i) => {
        const w = usable * p.amount / total
        if (w <= 0) return
        doc.setFillColor(...theme.series[i % theme.series.length]); doc.rect(x,y,w,8,"F")
        x += w
      })
      y += 11
      valid.forEach((p,i) => {
        doc.setFont("helvetica","normal"); doc.setFontSize(8)
        const raw: string[] = doc.splitTextToSize(p.label + " · " + p.display + " · " + (100*p.amount/total).toFixed(1) + "%", usable-7)
        const lines=raw.length>8 ? [...raw.slice(0,7), raw[7].slice(0,-1)+"…"] : raw
        pageRoom(lines.length*3.5+2)
        doc.setFillColor(...theme.series[i % theme.series.length]); doc.rect(margin,y+0.5,3,3,"F")
        doc.setTextColor(...dark); doc.text(lines,margin+6,y+3)
        y += lines.length*3.5+2
      })
      y += 4
      return
    }
    if (chart.kind === "line") {
      // Numeric axis is based on actual observations; missing observations break
      // the line, never become zeros. Two observations on one day have no invented
      // within-day ordering. Forecast uses evenly spaced dates including gaps.
      const min = Math.min(0,...valid.map((p) => p.amount))
      const max = Math.max(0,...valid.map((p) => p.amount))
      const span = max-min || 1
      const explicitX = points.every((p) => typeof p.x === "number" && Number.isFinite(p.x))
      const xs = points.map((p,i) => explicitX ? p.x! : i)
      const minX = Math.min(...xs), maxX = Math.max(...xs)
      const xOf = (i: number) => margin+4+(usable-8)*(maxX === minX ? .5 : (xs[i]-minX)/(maxX-minX))
      pageRoom(38)
      const topY = y+3, h = 23
      const yOf = (n: number) => topY+h-(n-min)/span*h
      doc.setDrawColor(207,207,207); doc.setLineWidth(.3)
      doc.line(margin,yOf(0),width-margin,yOf(0))
      doc.setDrawColor(...theme.ink); doc.setLineWidth(.7)
      let prev: {x:number;y:number;index:number} | undefined
      points.forEach((p,i) => {
        if (p.amount === null) {prev=undefined; return}
        const x=xOf(i), py=yOf(p.amount)
        if (prev && xs[prev.index] !== xs[i]) doc.line(prev.x,prev.y,x,py)
        doc.setFillColor(...theme.ink); doc.circle(x,py,1,"F")
        prev={x,y:py,index:i}
      })
      doc.setFont("helvetica","normal"); doc.setFontSize(7); doc.setTextColor(...muted)
      // End labels are dates only; the precise observed values remain in the table.
      const endpoint = (s: string) => {const a: string[] = doc.splitTextToSize(s,usable/2-5); return a.length>2 ? [a[0], a[1].slice(0,-1)+"…"] : a}
      const first=endpoint(points[0].label)
      const end=endpoint(points.at(-1)!.label)
      doc.text(first,margin,topY+h+4)
      if (points.length>1) doc.text(end,width-margin,topY+h+4,{align:"right"})
      y = topY+h+Math.max(first.length,end.length)*3.2+6
      // Exact values remain in the detailed table; label the observed range
      // compactly, leaving missing points disconnected.
      const low=valid.reduce((a,b)=>a.amount<=b.amount?a:b)
      const high=valid.reduce((a,b)=>a.amount>=b.amount?a:b)
      doc.setFont("helvetica","normal"); doc.setFontSize(8);doc.setTextColor(...dark)
      const interval: string[] = doc.splitTextToSize(low.display===high.display?low.display:low.display+" – "+high.display,usable)
      pageRoom(interval.length*3.5+2)
      doc.text(interval,margin,y+3);y+=interval.length*3.5+1
      y+=4
      return
    }
    const progress = chart.kind === "progress"
    const min = progress ? 0 : Math.min(0,...valid.map((p) => p.amount))
    const max = progress ? 100 : Math.max(0,...valid.map((p) => p.amount))
    const span = max-min || 1
    const plotX=margin+50, plotW=usable-98
    const zero=plotX+plotW*(0-min)/span
    for (const p of points) {
      doc.setFont("helvetica","normal"); doc.setFontSize(8)
      const label: string[] = doc.splitTextToSize(p.label,46)
      const amount: string[] = doc.splitTextToSize(p.display,43)
      // Extremely long strings retain their full text in the table. On charts,
      // use multiple lines with a conservative cap to prevent a page overflow.
      const clip = (lines:string[]) => lines.length>8 ? [...lines.slice(0,7),lines[7].slice(0,-1)+"…"] : lines
      const l=clip(label), a=clip(amount)
      const rowH=Math.max(7,l.length*3.5+2,a.length*3.5+2)
      pageRoom(rowH)
      doc.setFont("helvetica","normal"); doc.setFontSize(8); doc.setTextColor(...dark)
      doc.text(l,margin,y+3.5)
      doc.text(a,width-margin,y+3.5,{align:"right"})
      doc.setFillColor(238,238,238); doc.rect(plotX,y+1,plotW,4,"F")
      if (p.amount !== null && p.amount !== 0) {
        const end=plotX+plotW*(Math.max(min,Math.min(max,p.amount))-min)/span
        doc.setFillColor(...(p.amount < 0 ? theme.series[2] : theme.fill))
        doc.rect(Math.min(zero,end),y+1,Math.abs(end-zero),4,"F")
      }
      if (min<0) {doc.setDrawColor(130,130,130);doc.setLineWidth(.3);doc.line(zero,y,zero,y+6)}
      y+=rowH
    }
    y+=4
  }

  for (const table of tables) {
    if (options.full && (groupIndex===0 || table.group !== activeGroup)) {
      if (groupIndex>0) {doc.addPage(); y=PDF_CONTENT_TOP}
      activeGroup=table.group
      groupIndex++
      textBlock(String(groupIndex).padStart(2,"0")+" · "+(table.groupTitle || table.title),17,7,dark,true)
      doc.setDrawColor(210,210,210); doc.line(margin,y,width-margin,y); y+=5
    }
    pageRoom(table.charts?.length ? 48 : table.highlights?.length ? 40 : options.full ? 23 : 35)
    textBlock(table.title,12,5,theme.ink,true)
    if (table.note) textBlock(table.note,8,3.5,muted)
    if (table.highlights?.length) {
      const gap=3
      for (let offset=0;offset<table.highlights.length;offset+=4) {
        const part=table.highlights.slice(offset,offset+4)
        const tileWidth=(usable-gap*(part.length-1))/part.length
        const tiles=part.map((m)=>{
          doc.setFont("helvetica","normal");doc.setFontSize(8)
          const label:string[]=doc.splitTextToSize(m.label,tileWidth-5)
          doc.setFont("helvetica","bold");doc.setFontSize(12)
          const amount:string[]=doc.splitTextToSize(m.value,tileWidth-5)
          return {label,amount}
        })
        const tileHeight=Math.max(20,...tiles.map((m)=>m.label.length*3.5+m.amount.length*5+7))
        pageRoom(tileHeight+4)
        tiles.forEach((m,i)=>{
          const x=margin+i*(tileWidth+gap)
          doc.setFillColor(...(i===part.length-1?theme.tint:[245,245,245] as [number,number,number]))
          doc.roundedRect(x,y,tileWidth,tileHeight,1,1,"F")
          doc.setFont("helvetica","normal");doc.setFontSize(8);doc.setTextColor(...muted)
          doc.text(m.label,x+2.5,y+4)
          doc.setFont("helvetica","bold");doc.setFontSize(12);doc.setTextColor(...(i===part.length-1?theme.ink:dark))
          doc.text(m.amount,x+2.5,y+6+m.label.length*3.5)
        })
        y+=tileHeight+4
      }
    }
    for (const chart of table.charts ?? []) drawChart(chart.title===table.title?{...chart,title:""}:chart)
    // Keep the original custom-report chart compatible with older callers/tests.
    if (table.chart?.length) drawChart({kind:"bar",title:"",points:table.chart})
    if (table.summaryOnly) {y+=3;continue}
    pageRoom(15)
    autoTable(doc, {
      startY:y, head:[table.columns],
      body:table.rows.length?table.rows:[[{content:options.emptyLabel,colSpan:table.columns.length}]],
      theme:"striped",
      pageBreak: table.rows.length<=5 ? "avoid" : "auto",
      margin:{left:margin,right:margin,top:PDF_CONTENT_TOP,bottom:18},
      styles:{fontSize:8,cellPadding:options.full?1.1:2,overflow:"linebreak",valign:"top"},
      headStyles:{fillColor:[238,238,238],textColor:[45,45,45],fontStyle:"bold"},
      alternateRowStyles:{fillColor:[250,250,250]},
    })
    y=(doc as jsPDF & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+(options.full?5:8)
  }

  const pageCount = doc.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    // Shared header assumes single-line metadata: bound long names/translated
    // titles to their half-page before drawing to avoid text overlap.
    const short = (s: string, size: number, maxWidth: number) => {
      doc.setFont("helvetica", "bold"); doc.setFontSize(size)
      if (doc.getTextWidth(s) <= maxWidth) return s
      let clipped = s
      while (clipped.length && doc.getTextWidth(clipped + "…") > maxWidth) clipped = clipped.slice(0, -1)
      return clipped + "…"
    }
    drawPdfHeader(doc, {
      name: short(pdfHeaderName(options.businessId, options.businessName), 11, options.businessLogo ? 65 : 83),
      logo: options.businessLogo,
      title: short(options.title, 15, 88),
      subtitle: short(options.rangeLabel, 9, 88),
      meta: options.currency,
      primary: theme.ink,
    })
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.setTextColor(100, 100, 100)
    doc.setDrawColor(210,210,210); doc.line(margin, height - 14, width - margin, height - 14)
    doc.text(labels.exportado + ": " + formatDateTime(new Date()), margin, height - 8)
    doc.text(short(pdfFooterPrefix(options.businessId), 8, 92) + labels.pagina + " " + i + " " + labels.de + " " + pageCount, width - margin, height - 8, { align: "right" })
  }
  return doc
}

export function downloadReportPDF(tables: ReportTable[], options: ReportPdfOptions) {
  const name = safeFilePart(options.title, "reporte") + "_" + fileDate() + ".pdf"
  generateReportPDF(tables, options).save(name)
  recordPdfExport("reports", options.businessId, { name, variant: options.full ? "full" : "custom" })
}
