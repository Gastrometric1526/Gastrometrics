import { decodeBarcodePixels,type PixelFrame } from "./reader"
import type { PrivateCodeContext } from "./identity"
const scope=self as unknown as {
  addEventListener(type:"message",fn:(event:MessageEvent<{id:number;frame:PixelFrame;context?:PrivateCodeContext}>)=>void):void
  postMessage(data:unknown):void
}
let busy=false
scope.addEventListener("message",async({data})=>{
  if(busy){scope.postMessage({id:data.id,error:"decoder-busy"});return}
  busy=true
  try{scope.postMessage({id:data.id,result:await decodeBarcodePixels(data.frame,data.context)})}
  catch{scope.postMessage({id:data.id,error:"decoder-failed"})}
  finally{busy=false}
})
