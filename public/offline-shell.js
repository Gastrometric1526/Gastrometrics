(() => {
  // Public labels and cosmetic preferences only. No account data is read or cached.
  const languages = ["es", "en", "da", "fr", "pt", "zh"]
  const readPreference = key => { try { return localStorage.getItem(key) } catch { return null } }
  const saved = readPreference("app_language")
  const browser = navigator.language.toLowerCase().split("-")[0]
  const language = languages.includes(saved) ? saved : languages.includes(browser) ? browser : "en"
  const i = languages.indexOf(language)
  const routes = {
    dashboard:["Inicio","Dashboard","Oversigt","Accueil","Painel","首页"],
    negocios:["Negocios","Businesses","Virksomheder","Établissements","Negócios","业务"],
    business:["Negocio","Business","Virksomhed","Établissement","Negócio","业务"],
    ingredientes:["Ingredientes","Ingredients","Ingredienser","Ingrédients","Ingredientes","食材"],
    "ficha-tecnica":["Ficha técnica","Recipe costing","Opskriftskalkulation","Fiche technique","Ficha técnica","配方成本"],
    "mis-recetas":["Recetas","Recipes","Opskrifter","Recettes","Receitas","配方"],
    menus:["Menús","Menus","Menuer","Menus","Menus","菜单"],
    inventario:["Inventario","Inventory","Lager","Inventaire","Estoque","库存"],
    mep:["Mise en place","Mise en place","Mise en place","Mise en place","Mise en place","备料"],
    estadisticas:["Reportes","Reports","Rapporter","Rapports","Relatórios","报表"],
    ventas:["Ventas","Sales","Salg","Ventes","Vendas","销售"],
    salon:["Salón y POS","Service and POS","Servering og POS","Service et caisse","Salão e PDV","服务与收银"],
    facturas:["Facturas","Invoices","Fakturaer","Factures","Faturas","发票"],
    equipo:["Equipo","Team","Team","Équipe","Equipe","团队"],
    "ordenes-compra":["Órdenes de compra","Purchase orders","Indkøbsordrer","Bons de commande","Ordens de compra","采购单"],
    "menu-y-compras":["Menú y compras","Menu and purchasing","Menu og indkøb","Menu et achats","Menu e compras","菜单与采购"],
    "procesar-ordenes":["Procesar órdenes","Process orders","Behandl ordrer","Traiter les commandes","Processar pedidos","处理订单"],
    "mi-plan":["Mi plan","My plan","Mit abonnement","Mon forfait","Meu plano","我的套餐"],
    invita:["Invita","Invite","Invitér","Inviter","Convidar","邀请"],
    herramientas:["Herramientas","Tools","Værktøjer","Outils","Ferramentas","工具"],
    bienvenida:["Bienvenida","Welcome","Velkommen","Bienvenue","Boas-vindas","欢迎"],
    "completar-perfil":["Perfil","Profile","Profil","Profil","Perfil","个人资料"]
  }
  const labels = {
    status:["Sin conexión","Offline","Ingen forbindelse","Hors ligne","Sem conexão","离线"],
    kicker:["Modo sin conexión","Offline mode","Offlinetilstand","Mode hors ligne","Modo offline","离线模式"],
    message:[
      "Puedes navegar por los módulos, pero aquí no se guardan datos privados del negocio. Conéctate para consultar o editar datos y sincronizar pedidos POS pendientes.",
      "You can navigate the modules, but this screen stores no private business data. Connect to view or edit records and sync pending POS orders.",
      "Du kan navigere mellem modulerne, men ingen private virksomhedsdata gemmes her. Opret forbindelse for at se eller redigere data og synkronisere ventende POS-ordrer.",
      "Vous pouvez parcourir les modules, mais aucune donnée privée de votre établissement n’est stockée ici. Reconnectez-vous pour consulter ou modifier les données et synchroniser les commandes en attente.",
      "Você pode navegar pelos módulos, mas nenhum dado privado do negócio é armazenado aqui. Conecte-se para consultar ou editar dados e sincronizar pedidos pendentes do PDV.",
      "您可以浏览各模块，但此页面不会保存业务的私密数据。重新连接以查看或编辑数据并同步待处理的收银订单。"
    ],
    retry:["Volver a intentar","Retry","Prøv igen","Réessayer","Tentar novamente","重试"],
    modules:["Módulos","Modules","Moduler","Modules","Módulos","模块"]
  }
  const mode = readPreference("theme")
  const display = mode === "light" || mode === "dark" ? mode : "system"
  const dark = display === "dark" || (display === "system" && matchMedia("(prefers-color-scheme: dark)").matches)
  const palette = {
    "naranja-brasa":["14 87% 54%","0 0% 10%"], "carbon":["240 4% 16%","0 0% 98%"],
    "azul-acero":["221.2 83.2% 53.3%","210 40% 98%"],"verde-albahaca":["142 72% 29%","355.7 100% 97.3%"],
    "vino-borgona":["345 100% 25%","355.7 100% 97.3%"],"teal-especia":["175 84% 32%","0 0% 10%"],
    "ambar-miel":["32 95% 44%","32 60% 12%"],"morado":["271 65% 48%","270 60% 97%"],
    "lavanda":["258 55% 58%","258 60% 97%"],"rosa":["340 75% 48%","340 60% 97%"],
    "amarillo":["45 90% 38%","45 60% 12%"],"rosa-pastel":["340 70% 82%","340 45% 20%"],
    "terracota":["12 62% 44%","20 60% 97%"],"oliva":["78 42% 32%","78 40% 97%"],"azul-marino":["222 58% 30%","222 60% 97%"]
  }
  const business = location.pathname.match(/^\/business\/([^/?]+)/)?.[1] || new URLSearchParams(location.search).get("business")
  const businessTheme = business && business !== "main" ? readPreference(`business_${business}_color_theme`) : null
  const desired = businessTheme && businessTheme !== "user" ? businessTheme : readPreference("main_color_theme")
  const legacy = {default:"naranja-brasa",orange:"naranja-brasa",red:"naranja-brasa",lime:"naranja-brasa",indigo:"naranja-brasa",zinc:"carbon",neutral:"carbon",gray:"carbon",slate:"carbon",stone:"carbon",blue:"azul-acero",green:"verde-albahaca",emerald:"verde-albahaca",teal:"teal-especia",sky:"teal-especia",cyan:"teal-especia",amber:"ambar-miel",violet:"lavanda",purple:"morado",rose:"rosa",pink:"rosa",fuchsia:"rosa",yellow:"amarillo"}
  const theme = Object.hasOwn(palette,desired) ? desired : Object.hasOwn(legacy,desired) ? legacy[desired] : "naranja-brasa"
  const root = document.documentElement
  root.lang = language
  root.dataset.displayMode = display
  root.dataset.theme = theme
  root.classList.toggle("dark",dark)
  const colors = dark && theme === "carbon" ? ["40 14% 90%","24 16% 8%"] : dark && theme === "naranja-brasa" ? ["14 90% 58%", "20 40% 12%"] : palette[theme]
  root.style.setProperty("--accent",colors[0]); root.style.setProperty("--accent-fg",colors[1])
  const route=location.pathname.split("/")[1]
  for(const key of ["status","kicker","message","retry"]) document.getElementById(key).textContent=labels[key][i]
  document.getElementById("module").textContent=routes[route]?.[i]??"GastroMetrics"
  document.getElementById("retry").addEventListener("click",()=>location.reload())
  // Some browser engines dispatch "online" while replacing an offline document,
  // even though the next document still cannot reach the server. An immediate
  // reload races the intended module navigation and restores the previous URL.
  // Verify a fresh network-only public request, and never reload a departing page.
  let leaving=false,checking=false
  const reconnect=async()=>{
    if(leaving||checking||navigator.onLine===false)return
    checking=true
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),3000)
    try{
      const response=await fetch("/manifest.webmanifest",{method:"HEAD",cache:"no-store",credentials:"omit",signal:controller.signal})
      if(response.ok&&!leaving&&navigator.onLine!==false)location.reload()
    }catch{}finally{clearTimeout(timeout);checking=false}
  }
  addEventListener("online",()=>void reconnect())
  const reconnectTimer=setInterval(()=>void reconnect(),5000)
  addEventListener("pagehide",()=>{leaving=true;clearInterval(reconnectTimer)},{once:true})
  const nav=document.getElementById("modules")
  nav.setAttribute("aria-label",labels.modules[i])
  nav.addEventListener("click",event=>{
    if(event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.target.closest("a[href]"))leaving=true
  })
  for(const [key,names] of Object.entries(routes)){
    if(key==="business"||key==="bienvenida"||key==="completar-perfil")continue
    const a=document.createElement("a");
    const scoped = !["dashboard","negocios","equipo","mi-plan","invita","herramientas"].includes(key)
    a.href="/"+key+(scoped&&business&&business!=="main" ? `?business=${encodeURIComponent(business)}` : "");a.textContent=names[i]
    if(key===route)a.setAttribute("aria-current","page")
    nav.append(a)
  }
})()
