/**
 * Capturas reales de la app para la landing (docs/193): «así se ve por dentro», en los 6 idiomas,
 * en computadora (1440×900) y en celular (390 de ancho, captura alta para que el teléfono de la
 * landing la recorra sola).
 *
 * Uso EXCLUSIVO con la app y el servidor de ejemplo locales (docs/372):
 *   LANDING_CAPTURE_SYNTHETIC=true LANDING_LOGIN_URL=http://localhost:54321/entrar \
 *     node scripts/landing-media.mjs http://localhost:3300 es,en,da,fr,pt,zh
 * No iniciar sesión en producción ni usar una cuenta de cliente. Las capturas de
 * flujos verificados se toman preferentemente en el CI con Supabase desechable.
 *
 * Nunca sale un tutorial, una pista ni el recorrido guiado en las capturas (pedido del dueño,
 * docs/372): toda bandera de tutorial se lee como «visto» y, por si acaso, se ocultan; si aun así
 * aparece uno, el script lo avisa. El color es siempre el base, Naranja Brasa.
 *
 * Red de seguridad: ambas entradas requieren loopback HTTP y consentimiento
 * explícito de entorno sintético. Se bloquea toda solicitud de red externa de
 * la página de la app; las mutaciones de API/REST/Storage se interceptan.
 *
 * Salida: public/landing/{idioma}/desk-<id>.webp, phone-<id>.webp y phone-nav-<id>.webp.
 */
import puppeteer from "puppeteer-core"
import path from "path"
import { mkdirSync, statSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs"
import os from "os"
import { fileURLToPath } from "url"
import { buildDemo } from "./landing-demo-data.mjs"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CHROME = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
const BASE = process.argv[2] || "http://localhost:3000"
const LANGS = (process.argv[3] || "es,en,da,fr,pt,zh").split(",")
const LOGIN = process.env.LANDING_LOGIN_URL
function isLocalHttp(raw) {
  try {
    const url = new URL(raw)
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      !url.username && !url.password && !url.hash && !url.search
  } catch { return false }
}
if (process.env.LANDING_CAPTURE_SYNTHETIC !== "true" || !isLocalHttp(BASE) || !isLocalHttp(LOGIN) || new URL(BASE).pathname !== "/") {
  throw new Error("Landing captures require LANDING_CAPTURE_SYNTHETIC=true and local HTTP app/login fixture URLs; production login is forbidden")
}
if (!LANGS.length || LANGS.some(lang => !["es", "en", "da", "fr", "pt", "zh"].includes(lang))) throw new Error("Unsupported landing capture locale")
const allowedOrigins = new Set([new URL(BASE).origin, new URL(LOGIN).origin])
const RECIPE = process.env.LANDING_RECIPE_PATH || "/ficha-tecnica/demo-recipe-burger?business=main&mode=view"
const OUT = path.join(__dirname, "..", "..", "public", "landing")
const ONLY = process.env.LANDING_ONLY ? process.env.LANDING_ONLY.split(",") : null
// Documentos legales ya aceptados: sin la franja «Actualizamos nuestros documentos legales».
const LEGAL_VERSION = (readFileSync(path.join(__dirname, "..", "..", "lib", "legal.ts"), "utf8").match(/CURRENT_LEGAL_VERSION = "([^"]+)"/) || [])[1]
const PHONE_MAX_H = 1700 // alto máximo (px CSS) de cada captura de celular

// Los mismos pasos que cuenta la landing (components/landing-showcase.tsx).
const SCREENS = [
  { id: "dashboard", route: "/dashboard" },
  { id: "ingredientes", route: "/ingredientes" },
  { id: "mis-recetas", route: "/mis-recetas" }, // tarjetas con foto del plato (docs/372)
  { id: "ficha", route: RECIPE },
  { id: "precio", route: RECIPE, anchor: '[data-tour="ficha-pricing"]' },
  { id: "inventario", route: "/inventario" },
  { id: "reportes", route: "/estadisticas" },
  { id: "menus", route: "/menus" },
  { id: "ordenes", route: "/ordenes-compra" },
  { id: "mep", route: "/mep?menu=demo-menu-lunch" },
  // Páginas de características de docs/330 (docs/331).
  { id: "pos", route: "/salon?business=main" },
  { id: "horario", route: "/salon?business=main", tab: "#salon-tab-horario" },
  { id: "finanzas", route: "/estadisticas", tab: "#stats-tab-finanzas", anchor: '[data-tour="finanzas-key-cards"]' },
  { id: "importar", route: "/ingredientes?import=1", keepDialog: true },
]

const TOURS = ["onboarding_completed", ...["ficha-tecnica", "ingredientes", "inventario", "mis-recetas", "menus", "estadisticas", "ordenes-compra", "settings-dialog", "equipo", "mi-plan", "procesar-ordenes", "business-detail", "negocios", "dashboard"].map((k) => `tour_completed_${k}`)]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--window-size=1440,900"] })
const page = await browser.newPage()
page.setDefaultNavigationTimeout(180000) // next dev compila cada ruta la primera vez

// Restaurante de demostración (scripts/landing-demo-data.mjs): estas lecturas
// se responden con el fixture; el resto va exclusivamente al backend local de
// demostración. Estas imágenes no prueban una persistencia de datos real.
let demo = buildDemo(LANGS[0], "demo-owner")
const DEMO_TABLES = new Set([...Object.keys(demo.tables), "inventory_snapshots", "purchase_orders", "recipes_trash", "recipe_drafts", "businesses", "invoices"])

const tableOf = (url) => (url.match(/\/rest\/v1\/([a-z_]+)/) || [])[1]
function demoRows(table, url) {
  let rows = demo.tables[table] || []
  const q = new URL(url).searchParams
  const bid = q.get("business_id")
  if (bid && bid !== "is.null") rows = []
  // Filtros simples por columna (p. ej. invited_user_id=eq.<yo> al buscar las membresías propias:
  // la cuenta de ejemplo nunca es invitada de su propio equipo).
  if (table === "team_members") for (const [col, val] of q.entries()) {
    if (["select", "order", "limit", "offset", "id", "business_id"].includes(col) || !val.startsWith("eq.")) continue
    rows = rows.filter((r) => String(r[col]) === decodeURIComponent(val.slice(3)))
  }
  const id = q.get("id")
  if (id && id.startsWith("eq.")) rows = rows.filter((r) => r.id === decodeURIComponent(id.slice(3)))
  if (id && id.startsWith("in.(")) {
    const ids = id.slice(4, -1).split(",").map((s) => decodeURIComponent(s.replace(/"/g, "")))
    rows = rows.filter((r) => ids.includes(r.id))
  }
  return rows
}

await page.setRequestInterception(true)
page.on("request", async (req) => {
  const url = req.url()
  const method = req.method()
  // Only loopback requests may reach the fixture. The app can read local data,
  // but must never authenticate against or mutate a remote service.
  let address
  try { address = new URL(url) } catch { return req.abort() }
  if (["data:", "blob:", "about:"].includes(address.protocol)) return req.continue()
  if (address.protocol !== "http:" || !allowedOrigins.has(address.origin)) return req.abort()
  const isWrite = !["GET", "HEAD", "OPTIONS"].includes(method)
  // Local fixture RPCs may include mutations; no other origin reaches this branch.
  if (isWrite && url.includes("/rest/v1/rpc/")) return req.continue()
  if (isWrite && (url.includes("/rest/v1/") || url.includes("/storage/v1/") || url.includes("/api/")))
    return req.respond({ status: 200, contentType: "application/json", body: url.includes("/rest/") ? "[]" : "{}" })
  const table = url.includes("/rest/v1/") ? tableOf(url) : null
  if (table && DEMO_TABLES.has(table) && (method === "GET" || method === "HEAD")) {
    const rows = demoRows(table, url)
    const single = (req.headers()["accept"] || "").includes("vnd.pgrst.object")
    const headers = { "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}`, "access-control-allow-origin": "*", "access-control-expose-headers": "content-range" }
    if (single) {
      if (!rows.length) return req.respond({ status: 406, contentType: "application/json", headers, body: JSON.stringify({ code: "PGRST116", message: "no rows" }) })
      return req.respond({ status: 200, contentType: "application/json", headers, body: method === "HEAD" ? "" : JSON.stringify(rows[0]) })
    }
    return req.respond({ status: 200, contentType: "application/json", headers, body: method === "HEAD" ? "" : JSON.stringify(rows) })
  }
  // Perfil: fila del fixture local, con moneda del idioma y nombre genérico.
  if (table === "profiles" && method === "GET") {
    try {
      const res = await fetch(url, { headers: req.headers(), redirect: "error" })
      const text = await res.text()
      let body = text
      try {
        const patch = (p) => (p && typeof p === "object" ? { ...p, currency: demo.currency, full_name: "Chef", name: "Chef", terms_version: LEGAL_VERSION } : p)
        const json = JSON.parse(text)
        body = JSON.stringify(Array.isArray(json) ? json.map(patch) : patch(json))
      } catch {}
      return req.respond({ status: res.status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body })
    } catch {
      return req.continue()
    }
  }
  req.continue()
})

let currentLang = LANGS[0]
await page.evaluateOnNewDocument((tours) => {
  try {
    const lang = sessionStorage.getItem("__landing_lang")
    if (lang) localStorage.setItem("app_language", lang)
    // La moneda de la pantalla vive en localStorage (lib/currency.ts), no solo en el perfil.
    const cur = sessionStorage.getItem("__landing_cur")
    if (cur) localStorage.setItem("currency_code", cur)
    for (const k of tours) localStorage.setItem(k, "true")
    // Cualquier tutorial de página (también los que se agreguen después) se lee como visto.
    const getItem = Storage.prototype.getItem
    Storage.prototype.getItem = function (k) {
      if (typeof k === "string" && (k.startsWith("tour_completed_") || k.startsWith("gm_plan_tour_done") || k === "onboarding_completed")) return "true"
      return getItem.call(this, k)
    }
    // Color de la marca en todas las capturas (docs/331): la cuenta de prueba puede tener otro
    // color guardado. Y sin el tutorial guiado encima.
    localStorage.setItem("main_color_theme", "naranja-brasa")
    localStorage.setItem("gm_journey_paused", "1")
    localStorage.setItem("gm_hints_off", "1") // sin pistas por acción encima (docs/219)
    localStorage.setItem("gm_journey_v1", JSON.stringify({ started: true, existing: true, skipped: true, done: [], replay: [] }))
    for (const k of Object.keys(localStorage)) if (k.startsWith("changelog_seen_")) localStorage.setItem(k, "9999-12-31")
  } catch {}
  // Este script corre antes de que exista <html>: se vigila el documento entero.
  const pin = () => {
    const html = document.documentElement
    if (html && html.getAttribute("data-theme") !== "naranja-brasa") html.setAttribute("data-theme", "naranja-brasa")
  }
  pin()
  new MutationObserver(pin).observe(document, { attributes: true, attributeFilter: ["data-theme"], subtree: true, childList: true })
  document.addEventListener("DOMContentLoaded", () => {
    const st = document.createElement("style")
    // Botón flotante de feedback / instalar, botón de ayuda (docs/204) y avisos que tapan la pantalla.
    st.textContent = 'div.fixed[class*="bottom-4"][class*="right-4"]{display:none!important}[data-sonner-toaster],[role=status],ol[class*="z-[100]"][class*="flex-col-reverse"],[data-feedback-card],[data-tour=support-chat],[data-journey-card],[data-guided-journey],[data-gm-page-tour],[data-tour-overlay]{display:none!important}'
    // Respaldo: las variables del naranja de la marca, por si algún contenedor pone otro color.
    st.textContent += 'html,html *{--primary:14 87% 54%!important;--primary-foreground:60 9.1% 97.8%!important}'
    document.head.appendChild(st)
  })
}, TOURS)

await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
await page.goto(LOGIN, { waitUntil: "load", timeout: 180000 })


const scrub = () =>
  page.evaluate(() => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let n
    while ((n = w.nextNode()))
      if (/Daniel|Romero|josedaniel/i.test(n.nodeValue))
        n.nodeValue = n.nodeValue.replace(/Jos[eé] Daniel Romero|Daniel Romero|Daniel|Romero/g, "Chef").replace(/\S*josedaniel\S*/gi, "chef@turestaurante.com")
    for (const i of document.querySelectorAll("input")) if (/josedaniel/i.test(i.value)) i.value = "chef@turestaurante.com"
  })

const closeDialogs = async () => {
  for (let i = 0; i < 3; i++) {
    const open = await page.evaluate(() => !!document.querySelector('[role=dialog],[role=alertdialog]'))
    if (!open) break
    await page.keyboard.press("Escape").catch(() => {})
    await sleep(400)
  }
}

const load = async (route, opts = {}) => {
  await page.goto(`${BASE}${route}`, { waitUntil: "load", timeout: 180000 }) // no «networkidle»: alguna ruta de /api tarda contra el servidor de ejemplo
  await page.waitForFunction(() => (document.querySelector("main")?.innerText || document.body.innerText).trim().length > 300, { timeout: 45000 }).catch(() => {})
  // Una pantalla puede cambiar su dirección al abrir (p. ej. ?import=1): se espera y se sigue (docs/331).
  await page
    .evaluate(() => {
      for (const k of Object.keys(localStorage)) if (k.startsWith("changelog_seen_")) localStorage.setItem(k, "9999-12-31")
    })
    .catch(() => {})
  await sleep(1800)
  if (!opts.keepDialog) await closeDialogs()
  // Pestaña de la pantalla (Radix abre con pointerdown, no con click).
  if (opts.tab) {
    await page.evaluate((sel) => {
      const el = document.querySelector(sel)
      if (!el) return
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }))
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
      el.click()
    }, opts.tab)
    await sleep(1500)
  }
  await scrub().catch(() => {})
  // Fotos de los platos (docs/372): las imágenes diferidas se cargan antes de la captura.
  await page
    .evaluate(async () => {
      for (const img of document.querySelectorAll("img[loading=lazy]")) img.loading = "eager"
      await Promise.all(
        [...document.images].map((img) => (img.complete && img.naturalWidth > 0 ? null : new Promise((r) => { img.addEventListener("load", r, { once: true }); img.addEventListener("error", r, { once: true }); setTimeout(r, 8000) }))),
      )
    })
    .catch(() => {})
  await sleep(300)
  const tour = await page.evaluate(() => [...document.querySelectorAll("[data-gm-page-tour],[data-tour-overlay],[data-journey-card]")].some((e) => e.getClientRects().length > 0)).catch(() => false)
  if (tour) console.log("  ! hay un tutorial visible en", route)
}

const checkSize = (file) => {
  const kb = statSync(file).size / 1024
  if (kb < 15) console.log(`  ! ${path.basename(file)} pesa ${kb.toFixed(0)} KB — ¿salió en blanco?`)
  return kb >= 15
}
// Una captura en blanco (la ruta todavía compilando en next dev) se repite hasta 4 veces.
const withRetry = async (file, take) => {
  for (let attempt = 1; attempt <= 4; attempt++) {
    await take()
    if (checkSize(file)) return
    await sleep(2500)
  }
}


// ── PDF real de la Ficha Técnica (docs/196) ──
// Exporta el PDF administrativo de la hamburguesa como lo haría una persona (botón «Exportar
// PDF» → «Administrativo» → exportar) y convierte su primera página en imagen con pdf.js.
const PDF_TMP = path.join(os.tmpdir(), "gm-landing-pdf")
async function capturePdf(dir) {
  rmSync(PDF_TMP, { recursive: true, force: true })
  mkdirSync(PDF_TMP, { recursive: true })
  const cdp = await page.createCDPSession()
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: PDF_TMP })
  await load(RECIPE)
  const exportLabel = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((b) => b.querySelector("svg.lucide-file-down, svg.lucide-download, svg.lucide-file-text") && b.closest("main"))
    return btn ? btn.textContent.trim() : null
  })
  // El botón de la cabecera de «Ver receta» lleva el texto ficha_tecnica_export_pdf.
  const clicked = await page.evaluate((label) => {
    const btns = [...document.querySelectorAll("main button")]
    const btn = btns.find((b) => b.textContent.trim() === label) || btns.find((b) => /PDF/i.test(b.textContent))
    if (btn) btn.click()
    return !!btn
  }, exportLabel)
  if (!clicked) return console.log("  ! no se encontró «Exportar PDF»")
  await page.waitForSelector('[role="dialog"]', { timeout: 10000 }).catch(() => {})
  await sleep(600)
  // Primera opción = Administrativo; luego el botón principal del diálogo.
  await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const options = dialog ? [...dialog.querySelectorAll("[class*='cursor-pointer'], [role='radio']")] : []
    if (options[0]) options[0].click()
  })
  await sleep(400)
  await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const buttons = dialog ? [...dialog.querySelectorAll("button")] : []
    const last = buttons.filter((b) => !b.disabled && /PDF/i.test(b.textContent)).pop() || buttons.pop()
    if (last) last.click()
  })
  let file = null
  for (let i = 0; i < 30 && !file; i++) {
    await sleep(500)
    file = readdirSync(PDF_TMP).find((f) => f.endsWith(".pdf"))
  }
  if (!file) return console.log("  ! no se descargó el PDF")
  const b64 = readFileSync(path.join(PDF_TMP, file)).toString("base64")
  const viewer = await browser.newPage()
  await viewer.setViewport({ width: 1000, height: 1400 })
  await viewer.setContent('<html><body style="margin:0;background:#fff"><canvas id="c"></canvas></body></html>')
  // Both library and worker are the installed version, embedded locally for
  // a self-contained offline renderer; no CDN or remote request.
  const pdfAssets = path.join(__dirname, "..", "node_modules", "pdfjs-dist", "build")
  await viewer.addScriptTag({ path: path.join(pdfAssets, "pdf.min.js") })
  const workerSource = readFileSync(path.join(pdfAssets, "pdf.worker.min.js"), "utf8")
  await viewer.evaluate((source) => {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([source], { type: "application/javascript" }))
  }, workerSource)
  await viewer.waitForFunction(() => window.pdfjsLib, { timeout: 30000 })
  const size = await viewer.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const doc = await pdfjsLib.getDocument({ data: bytes }).promise
    const pg = await doc.getPage(1)
    const vp = pg.getViewport({ scale: 1.6 })
    const c = document.getElementById("c")
    c.width = vp.width
    c.height = vp.height
    await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise
    return [vp.width, vp.height]
  }, b64)
  await viewer.setViewport({ width: Math.ceil(size[0]), height: Math.ceil(size[1]) })
  const canvas = await viewer.$("#c")
  await canvas.screenshot({ path: path.join(dir, "pdf-ficha.webp"), type: "webp", quality: 82 })
  await viewer.close()
  console.log("  ✓ pdf-ficha.webp")
}

for (const lang of LANGS) {
  currentLang = lang
  demo = buildDemo(lang, "demo-owner")
  console.log(`[${lang}]`)
  const dir = path.join(OUT, lang)
  mkdirSync(dir, { recursive: true })
  await page.evaluate(
    (l, c) => {
      sessionStorage.setItem("__landing_lang", l)
      sessionStorage.setItem("__landing_cur", c)
    },
    lang,
    demo.currency,
  )

  // ── Computadora ──
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1.25 })
  for (const s of SCREENS) {
    const file = `desk-${s.id}.webp`
    if (ONLY && !ONLY.includes(file)) continue
    const out = path.join(dir, file)
    await withRetry(out, async () => {
      await load(s.route, s)
      if (s.anchor) {
        await page.evaluate((sel) => {
          const el = document.querySelector(sel)
          if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 28)
        }, s.anchor)
        await sleep(700)
      }
      await page.screenshot({ path: out, type: "webp", quality: 78 })
    })
    console.log("  ✓", file)
  }

  if (!ONLY || ONLY.includes("pdf-ficha.webp")) await capturePdf(dir).catch((e) => console.log("  ! PDF:", e.message))

  // ── Panel de ayuda y manual (docs/368, docs/372) ── las mismas 14 pantallas que antes tomaba
  // take-screenshots.mjs con la cuenta real, ahora con el restaurante de ejemplo, el color base
  // y sin tutoriales. Van a manual/shots/<idioma>/; `node scripts/build-help-shots.mjs` (en la
  // raíz) las reduce a public/help/shots/.
  const helpDir = path.join(__dirname, "..", "shots", lang)
  mkdirSync(helpDir, { recursive: true })
  await page.setViewport({ width: 1400, height: 860, deviceScaleFactor: 1.5 })
  const DRAFT_NAME = { es: "Salsa de tomate de la casa", en: "House tomato sauce", da: "Husets tomatsauce", fr: "Sauce tomate maison", pt: "Molho de tomate da casa", zh: "招牌番茄酱" }
  const help = async (route, file, prep) => {
    if (ONLY && !ONLY.includes(file)) return
    const out = path.join(helpDir, file)
    for (let attempt = 1; attempt <= 4; attempt++) {
      await load(route)
      if (prep) await prep()
      await page.screenshot({ path: out, type: "jpeg", quality: 84 })
      if (statSync(out).size >= 40000) break // una página en blanco pesa ~17 KB
      await sleep(2500)
    }
    console.log("  ✓", file)
  }
  await help("/dashboard", "01-dashboard.jpg")
  await help("/ingredientes", "02-ingredientes.jpg")
  await help(RECIPE, "03-ficha-tecnica.jpg")
  await help(RECIPE, "04-ficha-tecnica-precio.jpg", async () => {
    await page.evaluate(() => {
      const el = document.querySelector('[data-tour="ficha-pricing"]')
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 28)
    })
    await sleep(700)
  })
  if (!ONLY || ONLY.includes("05-borrador.jpg")) {
    // Borrador restaurado: uno de ejemplo con la clave real de la sesión (docs/131).
    await load("/dashboard")
    const uid = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("changelog_seen_"))
      return key ? key.slice("changelog_seen_".length) : null
    })
    if (uid) {
      await page.evaluate(
        (uid, name) => {
          const now = new Date(Date.now() - 25 * 60 * 1000).toISOString()
          const recipe = { id: `recipe-${Date.now()}`, name, classification: "", plate: "", servings: 1, yieldAmount: 0, yieldUnit: "g", ingredients: [{ id: "ing-1", ingredientId: null, name: "", category: "", quantity: 0, unit: "", measure: "", cost: 0, unitCost: 0, costPerMeasure: 0, extension: 0 }], procedure: [""], totalCost: 0, costPerServing: 0, businessId: "main", metadata: { createdAt: now, updatedAt: now, version: 1 } }
          const pricing = { contributionMargin: 30, publicServices: 10, marketing: 10, operationalCosts: 30, laborCosts: 25, isv: 0, customUnitProfitInput: "", customPriceInput: "", paxModifier: 0, pricingMethod: "food_cost", targetFoodCostPercent: 30 }
          localStorage.setItem(`gm_recipe_draft:${uid}:main`, JSON.stringify({ recipe, pricing, savedAt: now }))
        },
        uid,
        DRAFT_NAME[lang] || DRAFT_NAME.en,
      )
      await help("/ficha-tecnica", "05-borrador.jpg")
      await page.evaluate((uid) => localStorage.removeItem(`gm_recipe_draft:${uid}:main`), uid)
    } else console.log("  ! sin id de usuario, se omite 05-borrador")
  }
  await help("/mis-recetas", "06-mis-recetas.jpg")
  await help("/inventario", "07-inventario.jpg")
  await help("/menus", "08-menus.jpg")
  await help("/mep?menu=demo-menu-lunch", "08b-mep.jpg")
  await help("/menu-y-compras", "09-ordenes-compra.jpg")
  await help("/ventas", "10-ventas.jpg")
  await help("/estadisticas", "11-reportes.jpg")
  await help("/mi-plan", "12-mi-plan.jpg")
  await help("/dashboard", "13-configuracion.jpg", async () => {
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.querySelector("svg.lucide-settings"))?.click())
    await sleep(900)
    // Pestaña Notificaciones (Radix abre con pointerdown); no muestra el correo de la cuenta.
    await page.click("#settings-tab-notifications").catch(() => {})
    await sleep(800)
  })
  await page.keyboard.press("Escape").catch(() => {})

  // ── Capturas de docs/388: una por cada parte de la app y lo que ve cada invitado ──
  const tabShot = (route, tab, file, anchor) =>
    help(route, file, async () => {
      await page.evaluate((sel) => {
        const el = document.querySelector(sel)
        if (!el) return
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }))
        el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
        el.click()
      }, tab)
      await sleep(1800)
      if (anchor)
        await page.evaluate((sel) => {
          const el = document.querySelector(sel)
          if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 28)
        }, anchor)
      await sleep(500)
    })
  await help("/salon?business=main", "14-pos.jpg")
  // La pantalla de venta (docs/443): la primera mesa con cuenta abierta.
  await help("/salon?business=main", "14b-pos-pedido.jpg", async () => {
    // El plano usa el puntero: hace falta un clic de verdad.
    const at = await page.evaluate(() => {
      const tables = [...document.querySelectorAll('[data-tour="salon-map"] [aria-label]')]
      const open = tables.filter((e) => /\d\.\d\d/.test(e.textContent || ""))[1] || tables[0]
      const r = open.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    })
    await page.mouse.click(at.x, at.y)
    await page.mouse.move(5, 5)
    await sleep(1500)
  })
  await tabShot("/salon?business=main", "#salon-tab-cocina", "15-pos-cocina.jpg")
  await tabShot("/salon?business=main", "#salon-tab-horario", "16-horario.jpg")
  await tabShot("/estadisticas", "#stats-tab-finanzas", "17-finanzas.jpg", "[data-tour=finanzas-key-cards]")
  await tabShot("/estadisticas", "#stats-tab-planear", "18-planear.jpg")
  await tabShot("/estadisticas", "#stats-tab-personal", "19-personal.jpg")
  await tabShot("/estadisticas", "#stats-tab-merma", "20-merma.jpg")
  await help("/ingredientes?import=1", "21-importar.jpg")
  await help("/mi-plan#invita", "22-invita.jpg", async () => {
    await page.evaluate(() => document.getElementById("invita")?.scrollIntoView())
    await sleep(600)
  })
  await help("/equipo", "23-equipo.jpg")
  if (!ONLY || ONLY.includes("24-equipo-invitar.jpg")) {
    // Con 3 personas queda un lugar libre y se puede abrir «Invitar» con la plantilla Encargado.
    const full = demo.tables.team_members
    demo.tables.team_members = full.filter((m) => m.id !== "demo-team-manager")
    await help("/equipo", "24-equipo-invitar.jpg", async () => {
      await page.click("[data-tour=equipo-invite]").catch(() => {})
      await sleep(1200)
      await page.evaluate(() => {
        const box = document.querySelector("[data-tour=equipo-presets]")
        const btn = box && [...box.querySelectorAll("button")].at(-1)
        btn?.click()
        document.querySelector("[role=dialog]")?.scrollTo?.(0, 0)
        document.querySelector("[role=dialog] [class*=overflow-y]")?.scrollTo?.(0, 0)
      })
      await sleep(900)
    })
    demo.tables.team_members = full
    await page.keyboard.press("Escape").catch(() => {})
  }
  // Lo que ve cada persona invitada: la vista previa del dueño (lib/storage/team-preview.ts) aplica
  // los mismos permisos que la cuenta de esa persona; la mesera, solo con POS, entra directo al salón.
  for (const [role, route] of [["waiter", "/salon?business=main"], ["kitchen", "/dashboard"], ["cashier", "/dashboard"], ["manager", "/dashboard"]]) {
    const file = `25-invitado-${role}.jpg`
    if (ONLY && !ONLY.includes(file)) continue
    await load("/equipo")
    await page.evaluate((id) => localStorage.setItem("team_preview_member_id", id), `demo-team-${role}`)
    await help(route, file)
    await page.evaluate(() => localStorage.removeItem("team_preview_member_id"))
  }
  if (!ONLY || ONLY.includes("26-invitado-sin-costos.jpg")) {
    await load("/equipo")
    await page.evaluate(() => localStorage.setItem("team_preview_member_id", "demo-team-kitchen"))
    await help(RECIPE, "26-invitado-sin-costos.jpg")
    await page.evaluate(() => localStorage.removeItem("team_preview_member_id"))
  }

  // ── Celular ── (se salta si LANDING_ONLY no pide capturas de celular)
  if (ONLY && !ONLY.some((f) => f.startsWith("phone-"))) continue
  await page.emulate({
    viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  })
  for (const s of SCREENS) {
    const file = `phone-${s.id}.webp`
    if (ONLY && !ONLY.includes(file)) continue
    const out = path.join(dir, file)
    let h = 0
    await withRetry(out, async () => {
      await load(s.route)
      // Barra inferior de la app de esta pantalla (con su sección marcada): la landing la pone
      // fija abajo del teléfono mientras la captura alta se recorre.
      const nav = await page.$("nav.fixed, div.fixed.bottom-0, nav[class*='bottom-0']")
      if (nav) await nav.screenshot({ path: path.join(dir, `phone-nav-${s.id}.webp`), type: "webp", quality: 80 })
      else console.log("  ! no se encontró la barra inferior")
      // La captura alta no lleva elementos fijos (barra inferior, cabecera pegada).
      const startY = await page.evaluate((sel) => {
        const css = document.createElement("style")
        css.id = "__landing_hide_fixed"
        css.textContent = "nav.fixed,div.fixed.bottom-0,nav[class*='bottom-0'],header.sticky,[class*='sticky'][class*='top-0']{visibility:hidden!important}"
        document.head.appendChild(css)
        if (!sel) return 0
        const el = document.querySelector(sel)
        return el ? Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - 24)) : 0
      }, s.anchor || null)
      const docH = await page.evaluate(() => document.documentElement.scrollHeight)
      h = Math.max(844, Math.min(PHONE_MAX_H, docH - startY))
      await page.screenshot({ path: out, type: "webp", quality: 76, clip: { x: 0, y: startY, width: 390, height: h }, captureBeyondViewport: true })
      await page.evaluate(() => document.getElementById("__landing_hide_fixed")?.remove())
    })
    console.log("  ✓", file, `(${h}px)`)
  }
}

await browser.close()
console.log("listo")
