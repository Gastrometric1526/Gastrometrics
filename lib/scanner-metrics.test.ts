import {describe,expect,it} from "vitest"
import {parseScannerMetric,scannerBrowserFamily,scannerMetricSummary} from "./scanner-metrics"
describe("scanner diagnostics privacy",()=>{
 const valid={context:"inventory",outcome:"read",method:"camera"}
 it("accepts only fixed context/method/outcome, bounded numeric dimensions, optional scope",()=>{
  expect(parseScannerMetric({...valid,businessId:"main"})).toEqual({...valid,businessId:null,count:1})
  expect(parseScannerMetric({...valid,durationMs:120,count:4,businessId:"branch"})).toMatchObject({durationMs:120,count:4,businessId:"branch"})
  for(const extra of [{barcode:"1234567"},{price:20},{photo:"data:image/png"},{invoice:"private"},{userId:"private"},{error:"raw error private"},{context:"custom"},{count:0},{count:1001},{durationMs:-1},{durationMs:600001},{businessId:"a\nraw"}])expect(parseScannerMetric({...valid,...extra})).toBeNull()
 })
 it("reduces raw user agent to coarse family",()=>{
  expect(scannerBrowserFamily("Mozilla/5.0 Chrome/120.0 Edg/120.0")).toBe("edge")
  expect(scannerBrowserFamily("Mozilla/5.0 Safari/605.1")).toBe("safari")
  expect(scannerBrowserFamily("private actual user-agent")).toBe("other")
 })
 it("admin projection drops arbitrary payloads, actor, scope and refuses unknown labels",()=>{
  const result={windowDays:30,events:3,items:2,workspaces:3,confirmedWorkspaces:1,readEvents:2,confirmedEvents:1,rejectedEvents:0,duplicateEvents:0,errorEvents:0,durationAvgMs:null,breakdown:[{dimension:"context",label:"inventory",events:3,items:3,rawBarcode:"private"}],source:"private",actor_id:"private",scope_key:"private"}
  const projected=scannerMetricSummary(result)
  expect(projected?.breakdown).toEqual([{dimension:"context",label:"inventory",events:3,items:3}])
  expect(JSON.stringify(projected)).not.toContain("private")
  expect(scannerMetricSummary({...result,breakdown:[{dimension:"context",label:"raw private barcode",events:3,items:3}]})).toBeNull()
 })
})
