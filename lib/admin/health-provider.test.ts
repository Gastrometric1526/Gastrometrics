import {describe,expect,it,vi} from "vitest"
import {collectHealthProviderPages} from "./health-provider"
describe("provider health pagination",()=>{
  it("rejects all partial rows after a later query failure",async()=>{
    const read=vi.fn().mockResolvedValueOnce({rows:[{id:"1"}],hasMore:true}).mockResolvedValueOnce({rows:[],hasMore:false,error:"restricted"})
    expect(await collectHealthProviderPages(read)).toEqual({rows:[],complete:false,error:"restricted"})
    expect(read).toHaveBeenNthCalledWith(2,"1")
  })
  it("distinguishes bounded coverage from complete list",async()=>{
    expect(await collectHealthProviderPages(async()=>({rows:[{id:"a"}],hasMore:false}))).toEqual({rows:[{id:"a"}],complete:true})
    expect(await collectHealthProviderPages(async(after)=>({rows:[{id:after?"b":"a"}],hasMore:true}),2)).toEqual({rows:[{id:"a"},{id:"b"}],complete:false})
  })
  it("does not mark duplicated or empty cursors healthy",async()=>{
    expect(await collectHealthProviderPages(async()=>({rows:[{id:"a"}],hasMore:true}))).toEqual({rows:[],complete:false,error:"invalid_page"})
    expect(await collectHealthProviderPages(async()=>({rows:[],hasMore:true}))).toEqual({rows:[],complete:false,error:"invalid_page"})
  })
})
