import { describe,it,expect } from "vitest"
import {fitFrame,inspectBarcodeImage} from "./image-frame"
function png(w:number,h:number){
  const b=new Uint8Array(24);b.set([137,80,78,71,13,10,26,10]);b.set([0,0,0,13,73,72,68,82],8)
  const v=new DataView(b.buffer);v.setUint32(16,w);v.setUint32(20,h);return b
}
describe("safe raster preflight",()=>{
  it("accepts bounded image dimensions and rejects huge decoded rasters, SVG or arbitrary data",()=>{
    expect(inspectBarcodeImage(png(4000,3000))).toEqual({width:4000,height:3000,type:"png"})
    expect(inspectBarcodeImage(png(12000,12000))).toBeNull()
    expect(inspectBarcodeImage(png(0,100))).toBeNull()
    expect(inspectBarcodeImage(new TextEncoder().encode('<svg>malicious</svg>'))).toBeNull()
    expect(inspectBarcodeImage(new Uint8Array())).toBeNull()
    expect(fitFrame(4000,3000)).toEqual({width:1600,height:1200})
    expect(fitFrame(1200,2400)).toEqual({width:800,height:1600})
  })
})
