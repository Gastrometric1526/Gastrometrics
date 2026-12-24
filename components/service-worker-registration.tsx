"use client"

import { useEffect } from "react"

// Ver 09-sesion-continuidad.md — registro del service worker para instalabilidad PWA.
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Silencioso: si falla el registro (ej. entorno de desarrollo sin HTTPS),
        // la app sigue funcionando normal como sitio web, solo sin instalabilidad.
      })
    }
    // Next's client router can attempt an RSC fetch instead of a document
    // navigation. Offline, use normal links so the service worker can return
    // the private-data-free document for the requested module.
    const navigateOffline=(event:MouseEvent)=>{
      if(navigator.onLine!==false||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return
      const anchor=(event.target instanceof Element?event.target.closest("a[href]"):null) as HTMLAnchorElement|null
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download"))return
      const url=new URL(anchor.href,window.location.href)
      if(url.origin!==location.origin||url.pathname===location.pathname&&url.search===location.search)return
      const module=/^\/(dashboard|business|negocios|ingredientes|ficha-tecnica|mis-recetas|menus|inventario|mep|estadisticas|ventas|salon|facturas|equipo|ordenes-compra|menu-y-compras|procesar-ordenes|mi-plan|invita|herramientas|bienvenida|completar-perfil)(\/|$)/
      if(!module.test(url.pathname)||!navigator.serviceWorker?.controller)return
      event.preventDefault()
      event.stopPropagation()
      window.location.assign(url.href)
    }
    document.addEventListener("click",navigateOffline,true)
    return()=>document.removeEventListener("click",navigateOffline,true)
  }, [])

  return null
}
