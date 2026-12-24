import { snapshotStatus,unlockSnapshot,clearSnapshot } from "/offline-snapshot-store.mjs"
const langs={
es:["Copia privada (solo lectura)","Datos confirmados el","No reflejan cambios posteriores. Comprueba los datos al reconectar.","Frase secreta","Desbloquear","No se pudo desbloquear. Revisa la frase o la fecha de caducidad.","Borrar copia","Recetas","Inventario","Menús","Sin registros guardados","Rendimiento","Existencias","Porciones"],
en:["Private copy (read-only)","Data confirmed on","Does not reflect later changes. Verify records when connected.","Secret phrase","Unlock","Could not unlock. Check the phrase or expiry.","Delete copy","Recipes","Inventory","Menus","No saved records","Yield","Stock","Servings"],
da:["Privat kopi (skrivebeskyttet)","Data bekræftet","Viser ikke senere ændringer. Kontrollér data, når du er online.","Hemmelig sætning","Lås op","Kunne ikke låses op. Tjek sætningen eller udløbsdatoen.","Slet kopi","Opskrifter","Lager","Menuer","Ingen gemte poster","Udbytte","Lagerbeholdning","Portioner"],
fr:["Copie privée (lecture seule)","Données confirmées le","Ne reflète pas les modifications ultérieures. Vérifiez à la reconnexion.","Phrase secrète","Déverrouiller","Impossible de déverrouiller. Vérifiez la phrase ou l’expiration.","Supprimer la copie","Recettes","Stocks","Menus","Aucun enregistrement","Rendement","Stock","Portions"],
pt:["Cópia privada (somente leitura)","Dados confirmados em","Não reflete alterações posteriores. Confira os registros ao reconectar.","Frase secreta","Desbloquear","Não foi possível desbloquear. Confira a frase ou a validade.","Apagar cópia","Receitas","Estoque","Menus","Sem registros guardados","Rendimento","Estoque","Porções"],
zh:["私密副本（只读）","数据确认时间","不包含之后的更改。联网时请核对记录。","秘密短语","解锁","无法解锁，请检查短语或有效期。","删除副本","食谱","库存","菜单","没有已保存的记录","产量","库存","份数"]
}
const lockedLabels={
  es:"No incluido en el plan confirmado al guardar esta copia.",
  en:"Not included in the plan confirmed when this copy was saved.",
  da:"Ikke inkluderet i abonnementet, der blev bekræftet ved lagring.",
  fr:"Non inclus dans le forfait confirmé lors de l’enregistrement.",
  pt:"Não incluído no plano confirmado ao guardar esta cópia.",
  zh:"不包含在保存此副本时确认的套餐中。"
}
const route=location.pathname.split("/")[1]
const businessId=route==="business"?decodeURIComponent(location.pathname.split("/")[2]||"main"):new URL(location.href).searchParams.get("business")||"main"
const lang=document.documentElement.lang.split("-")[0]||navigator.language.split("-")[0]
const t=langs[lang]??langs.en
const section=document.createElement("section")
section.id="offline-private-snapshot"
section.style.marginTop="18px"
const element=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);return x}
const supported=["dashboard","business","negocios","mis-recetas","ficha-tecnica","menus","inventario"].includes(route)
const status=supported?await snapshotStatus(businessId).catch(()=>null):null
if(status){
  const title=element("h2",t[0]), date=element("p",t[1]+" "+new Date(status.createdAt).toLocaleString(lang)), stale=element("p",t[2])
  const form=document.createElement("form"),input=document.createElement("input"),unlock=element("button",t[4]),erase=element("button",t[6]),message=element("p",""),list=document.createElement("div")
  form.style.display="flex";form.style.flexWrap="wrap";form.style.gap="8px"
  input.type="password";input.required=true;input.minLength=12;input.autocomplete="off";input.placeholder=t[3];input.setAttribute("aria-label",t[3]);input.style.padding="12px";input.style.maxWidth="100%"
  erase.type="button";unlock.type="submit";message.setAttribute("role","status")
  form.append(input,unlock,erase);section.append(title,date,stale,form,message,list)
  document.querySelector("main")?.append(section)
  const paragraph=(name,value)=>element("p",name+": "+value)
  const amount=(value,unit="")=>value===null||value===undefined?"—":String(value)+(unit?" "+unit:"")
  const group=(title,rows,appendRow,allowed=true)=>{
    list.append(element("h3",title))
    if(!allowed){list.append(element("p",lockedLabels[lang]??lockedLabels.en));return}
    if(!rows.length){list.append(element("p",t[10]));return}
    const ul=element("ul");for(const row of rows){const li=element("li");appendRow(li,row);ul.append(li)}list.append(ul)
  }
  let opened=false
  const verify=async()=>{
    if(!opened)return
    const latest=await snapshotStatus(businessId).catch(()=>null)
    if(!latest||latest.createdAt!==status.createdAt){list.replaceChildren();opened=false;section.remove()}
  }
  const timer=setInterval(()=>void verify(),1000)
  addEventListener("pagehide",()=>{clearInterval(timer);list.replaceChildren();input.value=""},{once:true})
  erase.addEventListener("click",async()=>{try{await clearSnapshot();list.replaceChildren();input.value="";section.remove();clearInterval(timer)}catch{message.textContent=t[5]}})
  form.addEventListener("submit",async e=>{
    e.preventDefault();unlock.disabled=true;list.replaceChildren();message.textContent=""
    try{
      const data=await unlockSnapshot(businessId,input.value)
      opened=true
      const recipes=route==="mis-recetas"||route==="ficha-tecnica"
      const inventory=route==="inventario"
      const menus=route==="menus"
      const overview=route==="dashboard"||route==="business"||route==="negocios"
      if(recipes||overview)group(t[7],data.recipes,(li,r)=>{
        li.append(element("strong",r.name),paragraph(t[11],amount(r.yieldAmount,r.yieldUnit)))
        if(r.ingredients.length){const nested=element("ul");for(const i of r.ingredients)nested.append(element("li",i.name+" · "+amount(i.quantity,i.unit)));li.append(nested)}
      })
      if(inventory||overview)group(t[8],data.inventory,(li,r)=>li.append(element("strong",r.name),paragraph(t[12],amount(r.currentStock,r.unit))),data.capabilities.inventory)
      if(menus||overview)group(t[9],data.menus,(li,r)=>{
        li.append(element("strong",r.name),paragraph(t[13],amount(r.plannedServings)))
        const nested=element("ul");for(const item of r.items)nested.append(element("li",item.name+" · "+amount(item.quantity)));li.append(nested)
      },data.capabilities.menus)
      if(!recipes&&!inventory&&!menus&&!overview)list.append(element("p",t[10]))
      await verify()
    }catch{message.textContent=t[5]}
    finally{input.value="";unlock.disabled=false}
  })
}
