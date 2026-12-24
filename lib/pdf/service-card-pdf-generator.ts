import { jsPDF } from "jspdf"
import type { ServiceCardDraft, ServiceCardRow } from "@/lib/service-card"
import { validateServiceCard } from "@/lib/service-card"
import { formatDate } from "@/lib/date-format"
import { pdfColors, type Rgb } from "./pdf-colors"
import { drawBusinessLogo } from "./pdf-logo"
import { pdfHeaderName, pdfFooterPrefix } from "./pdf-branding"

export interface ServiceCardPdfLabels {
  title: string; table: string; event: string; pax: string; arrival: string; seated: string; exit: string
  menu: string; attention: string; dish: string; quantity: string; called: string; sent: string; time: string
  notes: string; verify: string; choice: string
}
export interface ServiceCardPdfOptions {
  businessId: string
  businessName?: string | null
  businessLogo?: string | null
  labels: ServiceCardPdfLabels
}
type RowFragment = { kind: "row"; row: ServiceCardRow; index: number; lines: string[]; continued: boolean; y: number; height: number }
type NoteFragment = { kind: "notes-title" | "notes-line" | "notes-blank"; text?: string; y: number; height: number }
type Fragment = RowFragment | NoteFragment
type Page = Fragment[]
const DARK: Rgb = [34, 34, 34]
const MUTED: Rgb = [90, 90, 90]
const BORDER: Rgb = [165, 165, 165]
const LIGHT: Rgb = [244, 244, 244]

function clean(text: string | null | undefined): string {
  // Retain meaningful Unicode and explicit newlines; remove control characters.
  return (text || "").replace(/[\x00-\x09\x0B-\x1F\x7F]/g, "").trim()
}
const upper = (text: string) => text.toUpperCase()

/** Physical card layout. A4 prints four identical A6 copies of each card page,
 * not four different tables. All text is measured before pagination. */
export function generateServiceCardPDF(draft: ServiceCardDraft, options: ServiceCardPdfOptions): jsPDF {
  if (validateServiceCard(draft)) throw new Error("invalid_service_card")
  const four = draft.format === "a4-four"
  const large = draft.format === "a5"
  const doc = new jsPDF({ format: four ? "a4" : large ? "a5" : "a6", unit: "mm", orientation: "portrait" })
  const cardW = four ? 105 : doc.internal.pageSize.getWidth()
  const cardH = four ? 148 : doc.internal.pageSize.getHeight()
  const margin = large ? 8 : 4.5
  const width = cardW - 2*margin
  const fs = large ? 10 : 8
  const headingFs = large ? 11 : 9
  const labelFs = large ? 9 : 7.5
  const lh = fs*25.4/72*1.25
  const lhl = labelFs*25.4/72*1.28
  const lhh = headingFs*25.4/72*1.28
  const theme = pdfColors(options.businessId)
  const { labels } = options
  const businessName = pdfHeaderName(options.businessId, options.businessName)
  const footerBrand = pdfFooterPrefix(options.businessId).replace(/\s*\|\s*$/, "").trim()
  const tableLabel = draft.template === "restaurant" ? labels.table : labels.event
  const meta = [clean(draft.serviceName), draft.date ? formatDate(draft.date) : ""].filter(Boolean).join(" · ")
  const cardTitle = upper(labels.title)
  const logoBox = large ? 10 : 7
  const logoGap = 2
  // The compact card needs a smaller header than the A4 management-report header.
  const logoOffset = options.businessLogo ? logoBox + logoGap : 0
  const leftWidth = width*.52
  const rightWidth = width*.45
  const brandFs = large ? 11 : 9

  function font(size: number, bold = false, color: Rgb = DARK) {
    doc.setFont("helvetica", bold ? "bold" : "normal")
    doc.setFontSize(size)
    doc.setTextColor(...color)
  }
  function wrap(text: string, w: number, size = fs, bold = false): string[] {
    font(size, bold)
    return (doc.splitTextToSize(clean(text), Math.max(w, 1)) as string[]).flatMap((line) => line.split("\n"))
  }
  function drawLines(lines: string[], x: number, y: number, lineHeight: number, align: "left" | "right" | "center" = "left") {
    lines.forEach((line, i) => { if (line) doc.text(line, x, y + lineHeight*i, { align }) })
  }
  function hLine(x1: number, x2: number, y: number) {
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(.18)
    doc.line(x1, y, x2, y)
  }

  const brandLines = wrap(businessName, leftWidth-logoOffset, brandFs, true)
  const brandLH = brandFs*25.4/72*1.2
  const metaLines = wrap(meta, leftWidth-logoOffset, labelFs)
  const titleLines = wrap(cardTitle, rightWidth, headingFs, true)
  const headerH = Math.max(logoBox, brandLines.length*brandLH+metaLines.length*lhl+1, titleLines.length*lhh) + 2*margin - 2
  const bigFs = draft.tableOrEvent.length > 10 ? (large ? 16 : 12) : (large ? 24 : 18)
  const bigLH = bigFs*25.4/72*1.23
  const tableW = width*.53
  const paxW = width*.42
  const tableLabelLines = wrap(upper(tableLabel), tableW, labelFs, true)
  const paxLabelLines = wrap(upper(labels.pax), paxW, labelFs, true)
  const tableValueLines = wrap(clean(draft.tableOrEvent) || "__", tableW, bigFs, true)
  const paxValue = draft.pax ? draft.pax + " PAX" : "__ PAX"
  const paxValueLines = wrap(paxValue, paxW, bigFs, true)
  const labelCount = Math.max(tableLabelLines.length, paxLabelLines.length)
  const bigCount = Math.max(tableValueLines.length, paxValueLines.length)
  const topLabelY = headerH+margin+1.4
  const topValueY = topLabelY+labelCount*lhl+bigFs*25.4/72
  const separatorY = topValueY + (bigCount-1)*bigLH + 1.6
  const timeLabels = [labels.arrival, labels.seated, labels.exit].map((s) => wrap(upper(s), width/3-2, labelFs, true))
  const timeLabelY = separatorY+3.5
  const timeY = timeLabelY + Math.max(...timeLabels.map((a) => a.length))*lhl + .5
  const menuHeading = wrap(upper(labels.menu), width, labelFs, true)
  const menuHeadingY = timeY+5.0
  const menuY = menuHeadingY+menuHeading.length*lhl+.5
  const menuLines = wrap(draft.menuName || "__", width, headingFs+1, true)
  const menuLH = (headingFs+1)*25.4/72*1.24
  const attentionY = menuY+(menuLines.length-1)*menuLH+2.4
  const attentionHeading = wrap(upper(labels.attention), width-3, labelFs, true)
  const attentionLines = wrap(draft.restrictions, width-3, fs, true)
  const attentionH = attentionHeading.length*lhl + Math.max(1, attentionLines.length)*lh + 4
  const tableTop = attentionY+attentionH+2

  // Relative column coordinates: enough space for quantities, writing a time and
  // marking the checkboxes, even in translated labels.
  const colWidths = [width*.40, width*.12, width*.16, width*.16, width*.16]
  const colStarts = colWidths.map((_, i) => margin + colWidths.slice(0, i).reduce((a,b) => a+b, 0))
  const colCenters = colWidths.map((w, i) => colStarts[i]+w/2)
  const columns = [labels.dish, labels.quantity, labels.called, labels.sent, labels.time]
  const columnLabels = columns.map((s, i) => wrap(upper(s), colWidths[i]-1.5, labelFs, true))
  const tableHeaderH = Math.max(...columnLabels.map((a) => a.length))*lhl+2.5
  const contentTop = tableTop+tableHeaderH
  const verifyLines = wrap(labels.verify, width, labelFs)
  const footerLines = wrap(footerBrand, width-13, labelFs)
  const footerH = verifyLines.length*lhl + Math.max(1, footerLines.length)*lhl+3
  const contentBottom = cardH-margin-footerH-1
  const minRow = Math.max(6, lh+2)
  if (contentBottom-contentTop < minRow+1) throw new Error("service_card_header_too_long")

  const pages: Page[] = [[]]
  let y = contentTop
  const addPage = () => { pages.push([]); y = contentTop }
  const page = () => pages[pages.length-1]
  function add(fragment: Fragment) {
    page().push(fragment)
    y += fragment.height
  }

  draft.rows.forEach((row, i) => {
    const numberW = large ? 7 : 6
    const rowLabel = [row.label, row.choice ? "[" + labels.choice + "]" : ""].filter(Boolean).join(" ")
    const lines = wrap(rowLabel, colWidths[0]-numberW-2, fs)
    let offset = 0
    // Empty labels still print a row to write on by hand.
    const allLines = lines.length ? lines : [""]
    while (offset < allLines.length) {
      if (contentBottom-y < minRow) addPage()
      const take = Math.max(1, Math.min(allLines.length-offset, Math.floor((contentBottom-y-2)/lh)))
      const height = Math.max(minRow, take*lh+2)
      if (y+height > contentBottom+.0001) { addPage(); continue }
      add({ kind:"row", row, index:i, lines:allLines.slice(offset,offset+take), continued:offset>0, y, height })
      offset += take
    }
  })

  const notesHeading = wrap(upper(labels.notes), width, labelFs, true)
  const noteTitleHeight = notesHeading.length*lhl+2.1
  const noteLineHeight = Math.max(5, lh+1)
  if (contentBottom-contentTop < noteTitleHeight+noteLineHeight) throw new Error("service_card_header_too_long")
  const addNotesHeading = () => {
    if (contentBottom-y < noteTitleHeight+noteLineHeight) addPage()
    add({ kind:"notes-title", text: notesHeading.join("\n"), y, height:noteTitleHeight })
  }
  addNotesHeading()
  for (const text of (clean(draft.notes) ? wrap(draft.notes, width, fs) : [])) {
    if (contentBottom-y < noteLineHeight) { addPage(); addNotesHeading() }
    add({ kind:"notes-line", text, y, height:noteLineHeight })
  }
  // Always two empty handwriting lines, including when notes were entered beforehand.
  for (let i=0; i<2; i++) {
    if (contentBottom-y < noteLineHeight) { addPage(); addNotesHeading() }
    add({ kind:"notes-blank", y, height:noteLineHeight })
  }

  function box(x: number, y: number, size: number, checked: boolean) {
    doc.setDrawColor(...MUTED)
    doc.setLineWidth(.25)
    doc.rect(x-size/2,y-size/2,size,size)
    if (checked) {
      doc.setDrawColor(...theme.ink)
      doc.setLineWidth(.5)
      doc.line(x-size*.32,y,x-size*.08,y+size*.22)
      doc.line(x-size*.08,y+size*.22,x+size*.33,y-size*.29)
    }
  }
  function drawCard(ox: number, oy: number, fragments: Page, n: number) {
    const X = (x:number) => ox+x
    const Y = (y:number) => oy+y
    const x = X(margin)
    const right = X(cardW-margin)
    doc.setFillColor(...LIGHT)
    doc.rect(ox,oy,cardW,headerH,"F")
    hLine(ox,ox+cardW,Y(headerH))
    if (options.businessLogo) drawBusinessLogo(doc, options.businessLogo, x, Y(margin-.5), logoBox, logoBox)
    font(brandFs,true)
    drawLines(brandLines,x+logoOffset,Y(margin+brandFs*25.4/72-.8),brandLH)
    font(labelFs,false,MUTED)
    drawLines(metaLines,x+logoOffset,Y(margin+brandLines.length*brandLH+labelFs*25.4/72),lhl)
    font(headingFs,true,theme.ink)
    drawLines(titleLines,right,Y(margin+headingFs*25.4/72-.8),lhh,"right")
    font(labelFs,true,MUTED)
    drawLines(tableLabelLines,x,Y(topLabelY),lhl)
    drawLines(paxLabelLines,x+width*.57,Y(topLabelY),lhl)
    font(bigFs,true)
    drawLines(tableValueLines,x,Y(topValueY),bigLH)
    drawLines(paxValueLines,x+width*.57,Y(topValueY),bigLH)
    hLine(x,right,Y(separatorY))
    const times = [draft.arrival,draft.seated,draft.exit]
    times.forEach((time,i) => {
      font(labelFs,true,MUTED)
      drawLines(timeLabels[i],x+width/3*i,Y(timeLabelY),lhl)
      if (time) { font(headingFs+1,true); doc.text(time,x+width/3*i,Y(timeY)) }
      else hLine(x+width/3*i,x+width/3*i+width/3-4,Y(timeY+.2))
    })
    font(labelFs,true,MUTED)
    drawLines(menuHeading,x,Y(menuHeadingY),lhl)
    font(headingFs+1,true)
    drawLines(menuLines,x,Y(menuY),menuLH)
    doc.setFillColor(...theme.tint)
    doc.rect(x,Y(attentionY),width,attentionH,"F")
    font(labelFs,true,theme.ink)
    drawLines(attentionHeading,x+1.5,Y(attentionY+3),lhl)
    const attentionTextY = attentionY+attentionHeading.length*lhl+3.6
    if (clean(draft.restrictions)) {
      font(fs,true)
      drawLines(attentionLines,x+1.5,Y(attentionTextY),lh)
    } else hLine(x+1.5,right-1.5,Y(attentionTextY))
    doc.setFillColor(...LIGHT)
    doc.rect(x,Y(tableTop),width,tableHeaderH,"F")
    font(labelFs,true,MUTED)
    columnLabels.forEach((lines,i) => drawLines(lines, i===0 ? x+1 : X(colCenters[i]), Y(tableTop+2.8), lhl,i===0?"left":"center"))
    for (const fragment of fragments) {
      if (fragment.kind==="row") {
        const {row,index,lines,height,continued} = fragment
        const baseY = fragment.y+1+fs*25.4/72
        font(fs)
        doc.text(String(index+1).padStart(2,"0"),x+1,Y(baseY))
        const dishX=x+(large?7:6)
        drawLines(lines,dishX,Y(baseY),lh)
        if (!row.label && !row.choice) hLine(dishX,X(colStarts[1])-1,Y(baseY+.4))
        if (!continued) {
          const centerY = fragment.y+height/2
          if (row.quantity) {
            let size = fs
            font(size,true)
            while (doc.getTextWidth(row.quantity)>colWidths[1]-1 && size>7.5) { size -= .25; font(size,true) }
            doc.text(row.quantity,X(colCenters[1]),Y(centerY+1),{align:"center"})
          } else hLine(X(colStarts[1])+1,X(colStarts[1]+colWidths[1])-1,Y(centerY+1))
          box(X(colCenters[2]),Y(centerY),large?4:3,row.called)
          box(X(colCenters[3]),Y(centerY),large?4:3,row.sent)
          if (row.dispatchTime) {
            font(labelFs)
            doc.text(row.dispatchTime,X(colCenters[4]),Y(centerY+1),{align:"center"})
          } else hLine(X(colStarts[4])+1,right-1,Y(centerY+1))
        }
        hLine(x,right,Y(fragment.y+height))
      } else if (fragment.kind==="notes-title") {
        font(labelFs,true,MUTED)
        drawLines((fragment.text||"").split("\n"),x,Y(fragment.y+2.8),lhl)
      } else {
        font(fs)
        if (fragment.text) doc.text(fragment.text,x,Y(fragment.y+fs*25.4/72+.6))
        hLine(x,right,Y(fragment.y+fragment.height-.3))
      }
    }
    const footerY=contentBottom+2.5
    hLine(x,right,Y(contentBottom+.4))
    font(labelFs,false,MUTED)
    drawLines(verifyLines,x,Y(footerY),lhl)
    const pageNumberY = footerY+verifyLines.length*lhl
    drawLines(footerLines,x,Y(pageNumberY),lhl)
    doc.text(String(n+1)+"/"+String(pages.length),right,Y(pageNumberY),{align:"right"})
  }

  pages.forEach((fragments,i) => {
    if (i>0) doc.addPage(four?"a4":large?"a5":"a6","portrait")
    if (four) {
      const ph=doc.internal.pageSize.getHeight()
      const yGap=(ph-cardH*2)/2
      for (let r=0;r<2;r++) for(let c=0;c<2;c++) drawCard(c*cardW,yGap+r*cardH,fragments,i)
      doc.setDrawColor(...BORDER); doc.setLineWidth(.15); doc.setLineDashPattern([1,1],0)
      doc.line(cardW,0,cardW,ph)
      doc.line(0,ph/2,cardW*2,ph/2)
      doc.setLineDashPattern([],0)
    } else drawCard(0,0,fragments,i)
  })
  return doc
}
