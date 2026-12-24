import {beforeEach,afterEach,describe,it,expect,vi} from "vitest"
import {BarcodeCameraSession,BarcodeConsensus} from "./camera"
import {normalizeBarcode} from "./identity"
const mocks=vi.hoisted(()=>({decode:vi.fn(),stop:vi.fn(),capture:vi.fn()}))
vi.mock("./decoder",()=>({BarcodeDecoder:class{decode=mocks.decode;stop=mocks.stop}}))
vi.mock("./image-frame",()=>({captureFrame:mocks.capture}))
const value=normalizeBarcode("5701234567899","EAN13")
if(!value.ok)throw Error()
const found={kind:"found" as const,identity:value.identity}
function fixture(){
  const track={stop:vi.fn(),enabled:true,addEventListener:vi.fn(),getCapabilities:()=>({torch:true}),applyConstraints:vi.fn().mockResolvedValue(undefined)}
  const stream={getTracks:()=>[track],getVideoTracks:()=>[track]} as unknown as MediaStream
  const video={pause:vi.fn(),play:vi.fn().mockResolvedValue(undefined),srcObject:null,readyState:4,videoWidth:1280,videoHeight:720,currentTime:1} as unknown as HTMLVideoElement
  const getUserMedia=vi.fn().mockResolvedValue(stream)
  Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia}})
  return {track,stream,video,getUserMedia}
}
describe("camera session privacy and independent frames",()=>{
  beforeEach(()=>{
    vi.useFakeTimers();vi.clearAllMocks();mocks.decode.mockResolvedValue(found)
    Object.defineProperty(window,"isSecureContext",{configurable:true,value:true})
    Object.defineProperty(document,"visibilityState",{configurable:true,value:"visible"})
  })
  afterEach(()=>{vi.useRealTimers();Reflect.deleteProperty(navigator,"mediaDevices");Reflect.deleteProperty(window,"isSecureContext");Reflect.deleteProperty(document,"visibilityState")})
  it("two consecutive independent frames must agree; misses and ambiguity reset",()=>{
    const c=new BarcodeConsensus()
    expect(c.accept(found)).toBeNull()
    expect(c.accept({kind:"ambiguous"})).toBeNull()
    expect(c.accept(found)).toBeNull()
    expect(c.accept(found)).toEqual(found.identity)
    expect(c.accept(found)).toBeNull()
  })
  it("does not request camera on construction and closes late permission resolution after cancel",async()=>{
    const f=fixture(),onCode=vi.fn(),onError=vi.fn(),session=new BarcodeCameraSession({onCode,onError})
    let resolve!:(s:MediaStream)=>void
    f.getUserMedia.mockImplementation(()=>new Promise(r=>resolve=r))
    expect(f.getUserMedia).not.toHaveBeenCalled()
    const pending=session.start(f.video)
    expect(f.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({audio:false,video:expect.objectContaining({facingMode:{ideal:"environment"}})}))
    session.stop();resolve(f.stream);await pending
    expect(f.track.stop).toHaveBeenCalledOnce();expect(f.video.srcObject).toBeNull();expect(onCode).not.toHaveBeenCalled()
  })
  it("does not count the same paused frame twice, pauses on confirmation and resumes with reset streak",async()=>{
    const f=fixture(),onCode=vi.fn(),onError=vi.fn(),session=new BarcodeCameraSession({onCode,onError})
    await session.start(f.video)
    await vi.advanceTimersByTimeAsync(260)
    expect(mocks.decode).toHaveBeenCalledTimes(1);expect(onCode).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(260)
    expect(mocks.decode).toHaveBeenCalledTimes(1)
    f.video.currentTime=2
    await vi.advanceTimersByTimeAsync(260)
    expect(onCode).toHaveBeenCalledOnce();expect(f.track.enabled).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onCode).toHaveBeenCalledOnce()
    await session.resume();expect(f.track.enabled).toBe(true)
    f.video.currentTime=3;await vi.advanceTimersByTimeAsync(260);expect(onCode).toHaveBeenCalledOnce()
    session.stop();expect(f.track.stop).toHaveBeenCalledOnce();expect(f.video.srcObject).toBeNull();expect(onError).not.toHaveBeenCalled()
  })
  it("reports denial without retaining media and stops on page hide",async()=>{
    const f=fixture(),onError=vi.fn(),session=new BarcodeCameraSession({onCode:vi.fn(),onError})
    f.getUserMedia.mockRejectedValueOnce(new DOMException("Denied","NotAllowedError"))
    await session.start(f.video);expect(onError).toHaveBeenCalledWith("permission-denied");expect(f.video.srcObject).toBeNull()
    await session.start(f.video)
    window.dispatchEvent(new Event("pagehide"));expect(f.track.stop).toHaveBeenCalledOnce()
    expect(f.video.srcObject).toBeNull()
  })
})
