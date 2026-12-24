import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { recognizeWithLanguageCheck } from "./ocr"

const createWorkerMock = vi.hoisted(()=>vi.fn())
const readGrayMock = vi.hoisted(()=>vi.fn())
vi.mock("tesseract.js",()=>({createWorker:createWorkerMock,OEM:{LSTM_ONLY:1}}))
vi.mock("./ocr-engine",()=>({initialScale:()=>1,readGray:readGrayMock}))

const bitmapClose=vi.fn()
function setupBitmap(){
 vi.stubGlobal("createImageBitmap",vi.fn(async()=>({width:2,height:2,close:bitmapClose})))
 vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue({fillRect:vi.fn(),drawImage:vi.fn(),getImageData:()=>({data:new Uint8ClampedArray(16)})} as never)
}
beforeEach(()=>{createWorkerMock.mockReset();readGrayMock.mockReset();bitmapClose.mockReset();setupBitmap()})
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})

describe("per-file language reads and cancellation",()=>{
 it("decodes once, uses independent workers and retains best actual reading",async()=>{
  const worker1={terminate:vi.fn(async()=>{})},worker2={terminate:vi.fn(async()=>{})}
  createWorkerMock.mockResolvedValueOnce(worker1).mockResolvedValueOnce(worker2)
  readGrayMock.mockResolvedValueOnce({text:"ambiguous",confidence:60,lines:[]}).mockResolvedValueOnce({text:"fine",confidence:95,lines:[]})
  const result=await recognizeWithLanguageCheck(new File(["x"],"x.jpg"),"spa","eng")
  expect(result).toMatchObject({text:"fine",confidence:95,lang:"chi_sim"})
  expect(createImageBitmap).toHaveBeenCalledTimes(1)
  expect(bitmapClose).toHaveBeenCalledTimes(1)
  expect(createWorkerMock).toHaveBeenCalledTimes(2)
  expect(worker1.terminate).toHaveBeenCalledTimes(1)
  expect(worker2.terminate).toHaveBeenCalledTimes(1)
 })
 it("cancel during initialization terminates the worker when it eventually becomes available",async()=>{
  let resolve!: (w:unknown)=>void
  const worker={terminate:vi.fn(async()=>{})}
  createWorkerMock.mockImplementation(()=>new Promise(r=>{resolve=r}))
  const controller=new AbortController()
  const reading=recognizeWithLanguageCheck(new File(["x"],"x.jpg"),"spa","eng",undefined,{signal:controller.signal})
  await vi.waitFor(()=>expect(createWorkerMock).toHaveBeenCalledTimes(1))
  controller.abort()
  await expect(reading).rejects.toMatchObject({name:"AbortError"})
  resolve(worker)
  await vi.waitFor(()=>expect(worker.terminate).toHaveBeenCalledTimes(1))
  expect(readGrayMock).not.toHaveBeenCalled()
 })
 it("cancel a blocked active worker, release it and never retry",async()=>{
  const worker={terminate:vi.fn(async()=>{})}
  createWorkerMock.mockResolvedValue(worker)
  readGrayMock.mockImplementation(()=>new Promise(()=>{}))
  const controller=new AbortController()
  const reading=recognizeWithLanguageCheck(new File(["x"],"x.jpg"),"spa","eng",undefined,{signal:controller.signal})
  await vi.waitFor(()=>expect(readGrayMock).toHaveBeenCalledTimes(1))
  controller.abort()
  await expect(reading).rejects.toMatchObject({name:"AbortError"})
  expect(worker.terminate).toHaveBeenCalledTimes(1)
  expect(createWorkerMock).toHaveBeenCalledTimes(1)
 })
})
