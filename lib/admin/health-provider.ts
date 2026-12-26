/** Bounded provider list. A failing later page is not a successful sample. An intentional
 * page cap is represented explicitly as incomplete, so absence of sampled failures is not
 * interpreted as complete coverage. Never fetch message bodies. */
export async function collectHealthProviderPages<Row extends {id:string}>(load:(after?:string)=>Promise<{rows:Row[];hasMore:boolean;error?:string}>,maxPages=3):Promise<{rows:Row[];complete:boolean;error?:string}> {
  const rows:Row[]=[]
  const seen=new Set<string>()
  let after:string|undefined
  for(let i=0;i<maxPages;i++){
    const page=await load(after)
    if(page.error)return {rows:[],complete:false,error:page.error}
    if(!Array.isArray(page.rows)||page.rows.some(r=>!r.id||seen.has(r.id)))return {rows:[],complete:false,error:"invalid_page"}
    for(const row of page.rows){if(seen.has(row.id))return {rows:[],complete:false,error:"invalid_page"};seen.add(row.id);rows.push(row)}
    if(!page.hasMore)return {rows,complete:true}
    if(!page.rows.length)return {rows:[],complete:false,error:"invalid_page"}
    after=page.rows[page.rows.length-1].id
  }
  return {rows,complete:false}
}
