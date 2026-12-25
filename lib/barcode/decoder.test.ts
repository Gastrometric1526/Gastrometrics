import {describe,it,expect,vi} from "vitest"
import {BarcodeDecoder} from "./decoder"
const frame={width:1,height:1,data:new Uint8ClampedArray([255,255,255,255])}
function fixture(){
  const target=new EventTarget()
  const worker=Object.assign(target,{postMessage:vi.fn(),terminate:vi.fn()})
  const decoder=new BarcodeDecoder(()=>worker as unknown as Worker)
  return {worker,decoder}
}
describe("one in-flight local decode and cancel",()=>{
  it("transfers only an owned copy of raster bytes, matches reply IDs and terminates on stop",async()=>{
    const {worker,decoder}=fixture()
    const pending=decoder.decode(frame)
    expect(worker.postMessage).toHaveBeenCalledOnce()
    const [request,transfer]=worker.postMessage.mock.calls[0]
    expect(request.frame.data).not.toBe(frame.data)
    expect(transfer).toEqual([request.frame.data.buffer])
    worker.dispatchEvent(new MessageEvent("message",{data:{id:99,result:{kind:"none"}}}))
    await expect(decoder.decode(frame)).rejects.toThrow("decoder-busy")
    worker.dispatchEvent(new MessageEvent("message",{data:{id:request.id,result:{kind:"none"}}}))
    await expect(pending).resolves.toEqual({kind:"none"})
    decoder.stop();expect(worker.terminate).toHaveBeenCalledOnce()
  })
  it("abort destroys the worker and never publishes a late result",async()=>{
    const {worker,decoder}=fixture(),abort=new AbortController()
    const pending=decoder.decode(frame,abort.signal)
    abort.abort()
    await expect(pending).rejects.toThrow("Aborted")
    expect(worker.terminate).toHaveBeenCalledOnce()
  })
})
