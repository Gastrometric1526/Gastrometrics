import type { BarcodeDecodeResult,PixelFrame } from "./reader"
import type { PrivateCodeContext } from "./identity"
import { frameFromBarcodeFile } from "./image-frame"
export type { BarcodeDecodeResult } from "./reader"
/** One local worker per scanner session, exactly one request in flight.
 * Cancelling terminates decoding and discards image memory; no upload. */
export class BarcodeDecoder{
  private worker:Worker|null=null
  private nextId=0
  private pending:{reject:(error:Error)=>void;cleanup:()=>void}|null=null
  constructor(private readonly makeWorker=()=>new Worker(new URL("./decoder-worker.ts",import.meta.url),{type:"module"})){}
  async decode(frame:PixelFrame,signal?:AbortSignal,context?:PrivateCodeContext):Promise<BarcodeDecodeResult>{
    if(signal?.aborted)throw new DOMException("Aborted","AbortError")
    if(this.pending)throw new Error("decoder-busy")
    const worker=this.worker??(this.worker=this.makeWorker()),id=++this.nextId
    return new Promise((resolve,reject)=>{
      const cleanup=()=>{clearTimeout(timer);worker.removeEventListener("message",message);worker.removeEventListener("error",failed);signal?.removeEventListener("abort",cancel);this.pending=null}
      const finishError=(error:Error)=>{cleanup();this.stop();reject(error)}
      const cancel=()=>finishError(new DOMException("Aborted","AbortError"))
      const failed=()=>finishError(new Error("decoder-failed"))
      const message=(e:MessageEvent<{id:number;result?:BarcodeDecodeResult;error?:string}>)=>{
        if(e.data?.id!==id)return
        if(!e.data.result){finishError(new Error("decoder-failed"));return}
        cleanup();resolve(e.data.result)
      }
      const timer=setTimeout(()=>finishError(new Error("decoder-timeout")),12000)
      this.pending={reject,cleanup}
      worker.addEventListener("message",message);worker.addEventListener("error",failed);signal?.addEventListener("abort",cancel,{once:true})
      if(signal?.aborted){cancel();return}
      try{
        const data=new Uint8ClampedArray(frame.data)
        worker.postMessage({id,frame:{width:frame.width,height:frame.height,data},context},[data.buffer])
      }catch{finishError(new Error("decoder-failed"))}
    })
  }
  stop(){
    const pending=this.pending
    if(pending){pending.cleanup();pending.reject(new DOMException("Aborted","AbortError"))}
    this.worker?.terminate();this.worker=null
  }
}
export async function decodeBarcodeFile(file:File,signal?:AbortSignal,context?:PrivateCodeContext):Promise<BarcodeDecodeResult>{
  const decoder=new BarcodeDecoder()
  try{return await decoder.decode(await frameFromBarcodeFile(file,signal),signal,context)}
  finally{decoder.stop()}
}
