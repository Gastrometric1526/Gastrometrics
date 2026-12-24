import { barcodeIdentityKey,type BarcodeIdentity,type PrivateCodeContext } from "./identity"
import { BarcodeDecoder,type BarcodeDecodeResult } from "./decoder"
import { captureFrame } from "./image-frame"

export type BarcodeCameraError="permission-denied"|"unavailable"|"insecure"|"decode-failed"|"interrupted"
export type BarcodeCameraOptions={onCode:(identity:BarcodeIdentity)=>void;onError:(error:BarcodeCameraError)=>void;context?:PrivateCodeContext;onReading?:(result:BarcodeDecodeResult)=>void}
/** Two independently captured consecutive frames must agree, not two symbols
 * or retries from a single image. A miss/conflict resets the streak. */
export class BarcodeConsensus{
  private key:string|null=null
  private count=0
  reset(){this.key=null;this.count=0}
  accept(result:BarcodeDecodeResult):BarcodeIdentity|null{
    if(result.kind!=="found"){this.reset();return null}
    const key=barcodeIdentityKey(result.identity)
    if(key!==this.key){this.key=key;this.count=1;return null}
    this.count++
    if(this.count<2)return null
    this.reset()
    return result.identity
  }
}
function stopTracks(stream:MediaStream|null){stream?.getTracks().forEach(track=>track.stop())}
const cameraError=(error:unknown):BarcodeCameraError=>{
  const name=error instanceof Error||error instanceof DOMException?error.name:""
  return name==="NotAllowedError"||name==="SecurityError"?"permission-denied":"unavailable"
}
/** Lifecycle belongs to the scan dialog. Instantiate and call start only after
 * an explicit user gesture. stop on scope switch, dialog close or unmount.
 * No audio, no geolocation, no persisted frames. */
export class BarcodeCameraSession{
  private stream:MediaStream|null=null
  private video:HTMLVideoElement|null=null
  private canvas:HTMLCanvasElement|null=null
  private decoder=new BarcodeDecoder()
  private generation=0
  private running=false
  private timer:ReturnType<typeof setTimeout>|null=null
  private lastFrame=-1
  private consensus=new BarcodeConsensus()
  private readonly hide=()=>{if(document.visibilityState==="hidden"){this.stop();this.options.onError("interrupted")}}
  private readonly pageHide=()=>this.stop()
  constructor(private readonly options:BarcodeCameraOptions){}
  async start(video:HTMLVideoElement):Promise<void>{
    this.stop()
    const token=++this.generation
    if(!window.isSecureContext){this.options.onError("insecure");return}
    if(!navigator.mediaDevices?.getUserMedia){this.options.onError("unavailable");return}
    this.video=video
    document.addEventListener("visibilitychange",this.hide)
    window.addEventListener("pagehide",this.pageHide)
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:15,max:20}},audio:false})
      if(token!==this.generation||document.visibilityState==="hidden"){stopTracks(stream);return}
      this.stream=stream
      for(const track of stream.getVideoTracks())track.addEventListener("ended",()=>{
        if(this.stream===stream){this.stop();this.options.onError("interrupted")}
      },{once:true})
      video.muted=true;video.playsInline=true;video.srcObject=stream
      await video.play()
      if(token!==this.generation)return
      this.running=true;this.canvas=document.createElement("canvas")
      this.lastFrame=-1;this.consensus.reset();this.schedule(token)
    }catch(error){if(token===this.generation){this.stop();this.options.onError(cameraError(error))}}
  }
  private schedule(generation:number){
    if(!this.running||this.generation!==generation)return
    this.timer=setTimeout(()=>void this.frame(generation),260)
  }
  private async frame(generation:number){
    const video=this.video,canvas=this.canvas
    if(!this.running||generation!==this.generation||!video||!canvas)return
    if(video.readyState<2||video.videoWidth<1||video.videoHeight<1||video.currentTime===this.lastFrame){this.schedule(generation);return}
    this.lastFrame=video.currentTime
    try{
      const frame=captureFrame(video,video.videoWidth,video.videoHeight,canvas,1280)
      const result=await this.decoder.decode(frame,undefined,this.options.context)
      if(!this.running||generation!==this.generation)return
      this.options.onReading?.(result)
      const confirmed=this.consensus.accept(result)
      if(confirmed){this.pause();this.options.onCode(confirmed);return}
      this.schedule(generation)
    }catch(error){
      if(generation!==this.generation||!this.running)return
      this.stop();this.options.onError("decode-failed")
    }
  }
  pause(){
    this.generation++
    this.running=false;this.consensus.reset()
    if(this.timer!==null)clearTimeout(this.timer);this.timer=null
    this.decoder.stop()
    this.stream?.getVideoTracks().forEach(track=>{track.enabled=false})
    this.video?.pause()
    if(this.canvas){this.canvas.width=1;this.canvas.height=1}
  }
  async resume():Promise<void>{
    if(!this.stream||!this.video||this.running)return
    const generation=++this.generation
    if(document.visibilityState==="hidden"){this.stop();this.options.onError("interrupted");return}
    try{
      this.consensus.reset();this.lastFrame=-1
      this.stream.getVideoTracks().forEach(track=>{track.enabled=true})
      await this.video.play()
      if(generation!==this.generation)return
      this.running=true;this.schedule(generation)
    }catch(error){if(generation===this.generation){this.stop();this.options.onError(cameraError(error))}}
  }
  async setTorch(enabled:boolean):Promise<boolean>{
    const track=this.stream?.getVideoTracks()[0]
    if(!track)return false
    try{
      const capabilities=track.getCapabilities() as MediaTrackCapabilities & {torch?:boolean}
      if(!capabilities.torch)return false
      await track.applyConstraints({advanced:[{torch:enabled} as MediaTrackConstraintSet]})
      return true
    }catch{return false}
  }
  stop(){
    this.pause()
    const stream=this.stream;this.stream=null
    stopTracks(stream)
    if(this.video){this.video.srcObject=null;this.video=null}
    this.canvas=null
    if(typeof document!=="undefined")document.removeEventListener("visibilitychange",this.hide)
    if(typeof window!=="undefined")window.removeEventListener("pagehide",this.pageHide)
  }
}
