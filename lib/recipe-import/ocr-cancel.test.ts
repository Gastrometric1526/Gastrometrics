import { describe, expect, it, vi } from "vitest"
import { abortOcrWait, monotonicOcrProgress, throwIfOcrCancelled } from "./ocr-cancel"
import { readGray } from "./ocr-engine"

describe("abort-safe OCR progress", () => {
  it("rejects immediately on cancel and absorbs late underlying rejection", async()=>{
    const controller=new AbortController()
    let reject!: (e:Error)=>void
    const underlying=new Promise<never>((_,r)=>{reject=r})
    const result=abortOcrWait(underlying,controller.signal)
    controller.abort()
    await expect(result).rejects.toMatchObject({name:"AbortError"})
    reject(new Error("late worker failure"))
    await Promise.resolve()
    expect(()=>throwIfOcrCancelled(controller.signal)).toThrow()
  })
  it("never regresses, overshoots, or emits after cancellation",()=>{
    const values:number[]=[]
    const controller=new AbortController()
    const progress=monotonicOcrProgress(p=>values.push(p),controller.signal)
    for(const p of [0.2,0.8,0.1,0.9,NaN,1.3])progress(p)
    controller.abort();progress(1)
    expect(values).toEqual([0.2,0.8,0.9,1])
  })
  it("cancels a blocked recognizer without starting a retry",async()=>{
    const controller=new AbortController()
    const worker={
      setParameters:vi.fn(async()=>{}),
      recognize:vi.fn(()=>new Promise<never>(()=>{})),
    }
    const result=readGray(worker,{data:new Uint8ClampedArray(400).fill(255),width:20,height:20},()=>new Uint8Array(),{signal:controller.signal,tuning:{flatten:false,deskew:false,pad:false}})
    await vi.waitFor(()=>expect(worker.recognize).toHaveBeenCalledTimes(1))
    controller.abort()
    await expect(result).rejects.toMatchObject({name:"AbortError"})
    expect(worker.recognize).toHaveBeenCalledTimes(1)
  })
})
