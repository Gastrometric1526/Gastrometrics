/**
 * Recuperación cuando un archivo de la app no carga (docs/444).
 *
 * Si alguien abre una página justo mientras se publica una versión, el navegador puede pedir un
 * archivo de la versión anterior que ya no existe. Antes la pantalla quedaba en blanco, o a la
 * vista pero con los botones muertos, hasta que la persona recargaba.
 *
 * El script va en línea en app/layout.tsx porque tiene que funcionar aunque nada más cargue:
 * - Si la persona no ha escrito nada, recarga sola (dos veces como mucho en 2 minutos).
 * - Si ya escribió, no hay conexión o recargar no bastó, nunca recarga: muestra un aviso. React
 *   puede quitarlo al terminar de armar la página, por eso se vuelve a poner; si ya está la pantalla
 *   de error (components/error-screen.tsx), se queda solo esa.
 */

import { RECOVERY_TEXTS } from "@/lib/new-version-texts"

export const RELOAD_KEY = "gm_version_reload"
export const MAX_RELOADS = 2
export const RELOAD_WINDOW_MS = 120_000

/** El error de un archivo de la app que no cargó (no un error de programación). */
export function isChunkError(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null
  return !!e && (e.name === "ChunkLoadError" || /Loading (CSS )?chunk [^ ]+ failed|Failed to fetch dynamically imported module/i.test(e.message ?? ""))
}

declare global {
  interface Window {
    /** Devuelve "reload" si va a recargar sola y "notice" si mostró el aviso. */
    __gmRecover?: () => "reload" | "notice"
  }
}

export function recoveryBootScript(): string {
  const texts = Object.fromEntries(Object.entries(RECOVERY_TEXTS).map(([lang, t]) => [lang, [t.title, t.body, t.reload]]))
  return `(function(){
var T=${JSON.stringify(texts)},typed=false,done=null;
["input","drop"].forEach(function(n){addEventListener(n,function(){typed=true},true)});
function notice(){
var l="es";try{l=localStorage.getItem("app_language")||(navigator.language||"es").slice(0,2)}catch(e){}
var t=T[l]||T.es,d=document,b=d.createElement("div");
b.setAttribute("role","alert");b.setAttribute("data-gm-recovery","");
b.style.cssText="position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483000;box-sizing:border-box;width:calc(100% - 32px);max-width:420px;padding:16px;border-radius:8px;border:1px solid hsl(var(--border,34 30% 84%));background:hsl(var(--card,40 100% 99%));color:hsl(var(--foreground,21 20% 14%));box-shadow:0 8px 30px rgba(0,0,0,.18);font-family:system-ui,sans-serif;font-size:14px;line-height:1.45";
var h=d.createElement("p");h.textContent=t[0];h.style.cssText="margin:0 0 4px;font-weight:600;font-size:16px";
var p=d.createElement("p");p.textContent=t[1];p.style.cssText="margin:0 0 12px";
var a=d.createElement("button");a.type="button";a.textContent=t[2];a.style.cssText="min-height:44px;padding:0 20px;border:0;border-radius:6px;background:hsl(var(--primary,14 87% 54%));color:hsl(var(--primary-foreground,60 9.1% 97.8%));font:600 15px system-ui,sans-serif;cursor:pointer";
a.onclick=function(){location.reload()};
b.appendChild(h);b.appendChild(p);b.appendChild(a);
function put(){if(d.querySelector("[data-gm-error-screen]"))b.remove();else if(!b.isConnected)d.documentElement.appendChild(b)}
put();[500,1500,4000].forEach(function(ms){setTimeout(put,ms)})
}
window.__gmRecover=function(){
if(done)return done;
var go=false,n=0;
if(!typed&&navigator.onLine!==false){try{
var s=JSON.parse(sessionStorage.getItem("${RELOAD_KEY}")||"null"),now=Date.now();
n=s&&now-s.t<${RELOAD_WINDOW_MS}?s.n:0;
if(n<${MAX_RELOADS}){sessionStorage.setItem("${RELOAD_KEY}",JSON.stringify({n:n+1,t:now}));go=true}
}catch(e){go=false}}
done=go?"reload":"notice";
if(go)setTimeout(function(){if(typed){done="notice";notice()}else location.reload()},n?3000:300);else notice();
return done};
addEventListener("error",function(e){var x=e.target,u=x&&(x.tagName==="SCRIPT"?x.src:x.tagName==="LINK"&&x.rel==="stylesheet"?x.href:"");
if(u&&u.indexOf(location.origin+"/_next/static/")===0)window.__gmRecover()},true);
addEventListener("unhandledrejection",function(e){var r=e.reason;if(r&&r.name==="ChunkLoadError")window.__gmRecover()})
})();`
}
