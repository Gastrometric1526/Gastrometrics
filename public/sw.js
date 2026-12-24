// Only public, immutable shell assets are cached. Never cache authenticated HTML,
// RSC payloads, API responses, billing, or any business records.
const CACHE_NAME = "gastrometrics-offline-v2"
const STATIC_ASSETS = ["/icon-192x192.png", "/icon-512x512.png", "/apple-icon.png", "/offline-shell.html", "/offline-shell.css", "/offline-shell.js", "/offline-snapshot-store.mjs", "/offline-snapshot-view.mjs"]
const APP_ROUTES = new Set(["dashboard","business","negocios","ingredientes","ficha-tecnica","mis-recetas","menus","inventario","mep","estadisticas","ventas","salon","facturas","equipo","ordenes-compra","menu-y-compras","procesar-ordenes","mi-plan","invita","herramientas","bienvenida","completar-perfil"])
self.addEventListener("install", event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(STATIC_ASSETS.map(path=>new Request(path,{credentials:"omit"})))).then(()=>self.skipWaiting()))
})
self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("gastrometrics-")&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))
})
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url)
  if(event.request.method!=="GET"||url.origin!==self.location.origin)return
  if(STATIC_ASSETS.includes(url.pathname)&&event.request.mode!=="navigate"){
    event.respondWith(caches.open(CACHE_NAME).then(cache=>cache.match(url.pathname)).then(cached=>cached||fetch(event.request)))
    return
  }
  if(event.request.mode==="navigate" && APP_ROUTES.has(url.pathname.split("/")[1])){
    // Network-first: the server always revalidates authentication and tenant access.
    // The fallback contains no user data, and preserves the actual deep-link URL.
    event.respondWith(fetch(event.request).catch(async()=>{
      const cached=await caches.open(CACHE_NAME).then(cache=>cache.match("/offline-shell.html"))
      // Return a new document response so a cached Response.url cannot carry the shell URL or previous navigation into this route.
      return cached ? new Response(await cached.text(), {status:200,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}}) : new Response("GastroMetrics · Offline", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}})
    }))
  }
})

// Notificaciones de /admin y de la cuenta (docs/240, docs/241): { title, body, url }.
self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : "" }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "GastroMetrics", {
      body: data.body || "",
      icon: "/icon-192x192.png",
      badge: "/icon-192x192.png",
      data: { url: data.url || "/dashboard" },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || "/dashboard"
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((client) => new URL(client.url).origin === self.location.origin)
      if (open && "navigate" in open) return open.navigate(url).then((client) => (client || open).focus())
      return self.clients.openWindow(url)
    }),
  )
})
