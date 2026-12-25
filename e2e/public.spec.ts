/**
 * Sitio público en un navegador real (docs/355): cada página abre sin errores y nada se
 * sale del ancho en computadora ni en un celular de 360 px. No necesita sesión ni llaves.
 */

import { test, expect, type Page } from "@playwright/test"
import { collectPageErrors, expectNoHorizontalOverflow, hasBackend } from "./helpers"

const PUBLIC_PAGES = [
  "/",
  "/planes",
  "/calculadora-food-cost",
  "/about",
  "/contacto",
  "/login",
  "/signup",
  "/terminos-de-uso",
  "/politica-privacidad",
  "/aviso-de-responsabilidad",
  // Páginas por tipo de negocio (docs/403).
  "/para/reposteria",
  "/para/restaurantes",
  "/para/catering",
  "/para/cafeterias-y-bares",
  "/para/food-trucks",
  "/para/cocina-desde-casa",
  "/para/chefs-privados",
  "/para/estudiantes-de-cocina",
  "/software/excel-para-costear-recetas",
  "/software/excel-peifang-chengben",
  // Herramientas gratis (docs/452).
  "/herramientas",
  // La comparativa, fuera de la portada (docs/457).
  "/comparativa",
  "/herramientas/precio-de-venta",
  "/herramientas/escalar-receta",
  "/herramientas/convertidor-de-unidades",
  "/herramientas/merma",
  "/herramientas/catering",
  // Artículos de rentabilidad de /recursos (docs/419).
  "/recursos/como-hacer-rentable-un-restaurante",
  "/recursos/como-saber-que-platos-dejan-mas-ganancia",
  "/recursos/como-calcular-punto-de-equilibrio-restaurante",
  "/recursos/como-administrar-un-negocio-de-comida-desde-casa",
  "/recursos/como-controlar-los-gastos-de-un-restaurante",
  "/recursos/como-calcular-el-costo-de-un-pastel",
]

for (const path of PUBLIC_PAGES) {
  test(`${path} abre sin errores y nada se sale del ancho`, async ({ page }) => {
    const errors = collectPageErrors(page)
    const response = await page.goto(path, { waitUntil: "networkidle" })
    expect(response?.status(), `respuesta de ${path}`).toBeLessThan(400)
    await expect(page.locator("body")).not.toBeEmpty()
    await expectNoHorizontalOverflow(page)
    expect(errors, `errores en ${path}`).toEqual([])
  })
}

test("la imagen social pública se sirve como PNG válido y conserva su tamaño y metadatos", async ({ page, request }) => {
  await page.goto("/")
  const image = page.locator('meta[property="og:image"]')
  await expect(image).toHaveCount(1)
  const url = new URL((await image.getAttribute("content"))!)
  expect(url.pathname).toBe("/opengraph-image")
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200")
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute("content", "630")
  await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", "Gastrometrics — Costeo, fichas técnicas e inventario para restaurantes")
  // Pide el recurso al entorno bajo prueba, no al dominio canónico de producción.
  const path = url.pathname + url.search
  const first = await request.get(path)
  const second = await request.get(path)
  for (const response of [first, second]) {
    expect(response.ok()).toBe(true)
    expect(response.headers()["content-type"]).toMatch(/^image\/png\b/)
    const png = await response.body()
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
    expect(png.readUInt32BE(16)).toBe(1200)
    expect(png.readUInt32BE(20)).toBe(630)
  }
  expect(await second.body()).toEqual(await first.body())
})

test("camera permission is consistent across SPA entry documents without requesting it", async ({ page, request }) => {
  // Paths reachable from the shared document/root layout must have the same camera
  // policy; a later RSC response cannot relax the original document's policy.
  const allowed = "camera=(self), microphone=(), geolocation=()"
  for (const route of ["/", "/login", "/signup", "/dashboard", "/business/qa-policy-only", "/mis-recetas", "/ingredientes", "/inventario", "/menu-y-compras", "/ordenes-compra", "/ventas", "/salon"]) {
    const response = await request.get(route)
    expect(response.status(),route).toBeLessThan(400)
    expect(response.headers()["permissions-policy"],route).toBe(allowed)
  }
  const api = await request.get("/api/barcode/catalog")
  expect(api.headers()["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()")
  await page.addInitScript(() => {
    const media = navigator.mediaDevices
    if (!media) return
    const original = media.getUserMedia.bind(media)
    const calls: MediaStreamConstraints[] = []
    Object.defineProperty(window,"__qaPublicMediaCalls",{value:calls})
    media.getUserMedia = constraints => { calls.push(constraints??{}); return original(constraints) }
  })
  await page.goto("/", { waitUntil: "networkidle" })
  expect(await page.evaluate(() => (window as unknown as {__qaPublicMediaCalls:MediaStreamConstraints[]}).__qaPublicMediaCalls)).toEqual([])
  // Browser's permission state is not changed by the HTTP header.
  expect(await page.evaluate(async () => (await navigator.permissions.query({name:"camera" as PermissionName})).state)).not.toBe("granted")
})

/** Pantallas de la app: sin sesión, todas mandan a entrar (docs/440). */
const APP_ROUTES = ["/dashboard", "/ingredientes", "/mis-recetas", "/ficha-tecnica", "/inventario", "/menus", "/mep", "/ordenes-compra", "/procesar-ordenes", "/ventas", "/salon", "/estadisticas", "/equipo", "/negocios", "/mi-plan"]

for (const path of APP_ROUTES) {
  test(`${path} sin sesión manda a iniciar sesión`, async ({ page }) => {
    await page.goto(path)
    await page.waitForURL(/\/login/, { timeout: 20_000 })
  })
}

test("la portada dice desde el inicio que se importa lo que ya se tiene (docs/256)", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("link", { name: /Trae tus recetas e ingredientes desde Excel/ })).toBeVisible()
})

test("Planes muestra los 5 planes", async ({ page }) => {
  await page.goto("/planes")
  for (const plan of ["Foodie", "Home Cook", "Chef de Partie", "Sous Chef", "Chef Ejecutivo"]) {
    await expect(page.getByText(plan, { exact: false }).first(), plan).toBeVisible()
  }
})

test("Iniciar sesión tiene correo, contraseña y botón", async ({ page }) => {
  await page.goto("/login")
  await expect(page.locator("#email")).toBeVisible()
  await expect(page.locator("#password")).toBeVisible()
  await expect(page.locator('button[type="submit"]')).toBeVisible()
})

test.describe("un archivo de la app no carga (docs/444)", () => {
  /** Hace fallar el archivo propio de la página: `times` veces, o siempre. */
  async function breakPageFile(page: Page, times = Infinity) {
    let left = times
    await page.route(/\/_next\/static\/chunks\/app\/login\/page-/, (route) => (left-- > 0 ? route.fulfill({ status: 404, body: "" }) : route.continue()))
  }
  test("si falla una vez, la página se recupera sola", async ({ page }) => {
    await breakPageFile(page, 1)
    await page.goto("/login")
    await expect(page.locator("#email")).toBeVisible()
    await expect(page.locator("[data-gm-recovery]")).toHaveCount(0)
  })
  test("si falla siempre, deja de recargar y lo dice", async ({ page }) => {
    let loads = 0
    // Cuenta páginas pedidas, no cambios internos de la dirección.
    page.on("request", (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads++ })
    await breakPageFile(page)
    await page.goto("/login")
    // El aviso o la pantalla de error, según cuánto alcanzó a cargar; nunca los dos.
    const message = page.locator("[data-gm-recovery], [data-gm-error-screen]")
    await expect(message.getByRole("button", { name: "Recargar" })).toBeVisible({ timeout: 20_000 })
    await page.waitForTimeout(2000)
    await expect(message).toHaveCount(1)
    expect(loads).toBe(3)
  })
  test("si la persona ya escribió, no recarga y conserva lo escrito", async ({ page }) => {
    await page.goto("/login", { waitUntil: "networkidle" })
    await page.locator("#email").fill("chef@gastrometrics.test")
    await page.evaluate(() => {
      const s = document.createElement("script")
      s.src = "/_next/static/chunks/no-existe.js"
      document.head.appendChild(s)
    })
    await expect(page.locator("[data-gm-recovery]")).toBeVisible()
    await page.waitForTimeout(1000)
    await expect(page.locator("#email")).toHaveValue("chef@gastrometrics.test")
  })
})

test.describe("con backend", () => {
  test.skip(!hasBackend, "Necesita las llaves de Supabase")

  test("el manual en PDF no se entrega sin sesión", async ({ request }) => {
    const response = await request.get("/api/manual")
    expect(response.status()).toBe(401)
  })
})

// Dos apps instalables (pedido del dueño, docs/365): /admin enlaza su propio manifest, que abre
// el panel; el resto del sitio, el de la app de cocina. Si vuelve app/manifest.ts, esto falla.
test("/admin se instala como su propia app y el resto como la app de cocina", async ({ page, request }) => {
  const admin = await (await request.get("/admin.webmanifest")).json()
  expect(admin).toMatchObject({ id: "/admin", start_url: "/admin", scope: "/admin" })
  const kitchen = await (await request.get("/manifest.webmanifest")).json()
  expect(kitchen.start_url).toBe("/dashboard")

  await page.goto("/admin")
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/admin.webmanifest")
  await page.goto("/login")
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest")
})

test("una dirección que no existe muestra la página 404 propia, con salida al inicio (docs/400)", async ({ page }) => {
  const errors = collectPageErrors(page)
  const response = await page.goto("/esta-pagina-no-existe", { waitUntil: "networkidle" })
  expect(response?.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Ir a la página de inicio" })).toHaveAttribute("href", "/")
  await expectNoHorizontalOverflow(page)
  expect(errors).toEqual([])
})

test("portada: mover el precio de la mantequilla actualiza el costo de las recetas (docs/402)", async ({ page }) => {
  await page.goto("/")
  const demo = page.locator("#demo")
  await expect(demo.getByText("$0.55").first()).toBeVisible()
  await demo.locator("input[type=range]").fill("16")
  await expect(demo.getByText("$0.75").first()).toBeVisible()
  // Precio actual y sugerido, cada uno con su nombre (docs/162, docs/452).
  await expect(demo.getByText("Tu precio actual quedó corto: con $1.50").first()).toBeVisible()
  // Lo que se pierde sin cambiar el precio, por semana y por mes (docs/418): $84 y $364 a $16 por kg.
  await expect(demo.getByText("−$84.00")).toBeVisible()
  await expect(demo.getByText("−$364.00")).toBeVisible()
})

test("portada: dice qué hace, deja probar sin cuenta y muestra la Ficha sin difuminar (docs/452, textos de docs/457)", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Tu cocina, tus costos, tu rentabilidad. Todo conectado.")
  await expect(page.getByText("Gratis para siempre. Sin tarjeta de crédito.").first()).toBeVisible()
  await expect(page.getByRole("link", { name: "Explorar demostración" })).toHaveAttribute("href", "#demo")
  await expect(page.getByRole("link", { name: /Trae tus recetas e ingredientes desde Excel, PDF, texto o fotos legibles/ })).toBeVisible()
  await expect(page.locator("#ficha")).toBeVisible()
})

for (const lang of ["es", "en", "fr", "pt"]) {
  test(`en ${lang}, el texto de los botones de cada plan cabe dentro del botón (docs/410)`, async ({ page, context }) => {
    await context.addInitScript((l) => localStorage.setItem("app_language", l), lang)
    await page.goto("/planes")
    const cards = page.locator("[data-plans-grid]")
    await expect(cards.locator("a, button").first()).toBeVisible()
    const cut = await cards.evaluate((grid) =>
      [...grid.querySelectorAll<HTMLElement>("a, button")]
        .filter((b) => b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1)
        .map((b) => `${(b.textContent || "").trim()} ${b.scrollWidth}/${b.clientWidth}`),
    )
    expect(cut, "texto que se sale del botón").toEqual([])
  })
}

test("el menú del sitio lleva a Precios, también en el celular (docs/402)", async ({ page, isMobile }) => {
  await page.goto("/")
  if (isMobile) await page.getByRole("button", { name: "Abrir el menú" }).click()
  await page.getByRole("link", { name: "Precios", exact: true }).first().click()
  await expect(page).toHaveURL(/\/planes$/)
})

test("Planes compara los planes función por función: POS Express desde Chef de Partie, profesional desde Sous Chef (docs/403, docs/457)", async ({ page }) => {
  await page.goto("/planes")
  const table = page.locator("#comparar table")
  await expect(table).toBeVisible()
  const row = (name: string) => table.locator("tr", { has: page.getByRole("rowheader", { name }) }).locator("td")
  const express = row("POS Express: venta directa")
  await expect(express).toHaveCount(5)
  await expect(express.nth(1)).toHaveText("No incluido")
  await expect(express.nth(2)).toHaveText("Incluido")
  const pro = row("POS profesional: mesas, cocina y cuentas divididas")
  await expect(pro).toHaveCount(5)
  await expect(pro.nth(2)).toHaveText("No incluido")
  await expect(pro.nth(3)).toHaveText("Incluido")
})

test("la portada lleva a la página de cada tipo de negocio (docs/403)", async ({ page }) => {
  await page.goto("/")
  await page.locator("a[href=\"/para/reposteria\"]").first().click()
  await expect(page).toHaveURL(/\/para\/reposteria$/)
  await expect(page.getByRole("heading", { level: 1 })).toContainText("repostería")
})

test("calculadora: el campo del costo se ve sin bajar y, en computadora, también el precio sugerido (docs/405)", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1366, height: 680 })
  await page.goto("/calculadora-food-cost")
  const cost = page.locator("#calc-cost")
  await expect(cost).toBeInViewport({ ratio: 1 })
  await cost.fill("100")
  if (!isMobile) await expect(page.getByText("Precio sugerido", { exact: true })).toBeInViewport()
})

test("los artículos no llevan la captura de la app en medio del texto (docs/405)", async ({ page }) => {
  await page.goto("/recursos/como-calcular-food-cost-restaurante")
  const lastSection = page.locator("article section[id^='s']").last()
  const figure = page.locator("article figure")
  await expect(figure).toHaveCount(1)
  const [sectionBox, figureBox] = [await lastSection.boundingBox(), await figure.boundingBox()]
  expect(figureBox!.y).toBeGreaterThan(sectionBox!.y)
})

for (const lang of ["en", "da", "fr", "pt", "zh"]) {
  test(`en ${lang} nada se sale del ancho en la portada, planes y una página por negocio (docs/409)`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("app_language", l), lang)
    for (const path of ["/", "/planes", "/para/restaurantes", "/herramientas/catering", "/signup"]) {
      await page.goto(path, { waitUntil: "networkidle" })
      await expectNoHorizontalOverflow(page)
    }
  })
}

test("la primera vista de la visita se anota con el idioma del navegador, no con el «es» provisional (docs/409)", async ({ browser }) => {
  const context = await browser.newContext({ locale: "en-US" })
  const page = await context.newPage()
  const views: string[] = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/track") && r.method() === "POST") views.push(JSON.parse(r.postData() || "{}").language)
  })
  await page.goto("/planes", { waitUntil: "networkidle" })
  // La vista sale cuando ya bajaron los textos del idioma: puede llegar después de «networkidle».
  await expect.poll(() => views).toEqual(["en"])
  await page.waitForTimeout(1000)
  expect(views).toEqual(["en"])
  await context.close()
})

// docs/411: en el registro, la lista de país (hoy en /completar-perfil, docs/452; se prueba con
// la de moneda de la calculadora, que es la misma pieza) tapaba la primera o la última opción en el celular:
// llegaba hasta el borde de la pantalla (debajo de la barra del navegador) y las flechas de
// desplazamiento ocupaban el lugar de una opción y movían la lista al pasar el dedo.
for (const [width, height] of [[390, 844], [390, 560], [1280, 800]] as const) {
  test(`lista ${width}×${height}: deja ver enteras la primera y la última opción (docs/411)`, async ({ page, isMobile }) => {
    await page.setViewportSize({ width, height })
    await page.goto("/calculadora-food-cost")
    await page.locator('button[role="combobox"]').first().click()
    const list = page.getByRole("listbox")
    await expect(list).toBeVisible()
    await page.waitForTimeout(400)
    const check = (edge: "first" | "last") =>
      page.evaluate((edge) => {
        const viewport = document.querySelector("[data-radix-select-viewport]") as HTMLElement
        viewport.scrollTop = edge === "first" ? 0 : viewport.scrollHeight
        const options = viewport.querySelectorAll("[role=option]")
        const option = options[edge === "first" ? 0 : options.length - 1]
        const r = option.getBoundingClientRect()
        const box = viewport.parentElement!.getBoundingClientRect()
        const gap = 8
        if (box.top < gap || box.bottom > innerHeight - gap) return `la lista se sale de la pantalla: ${box.top | 0}-${box.bottom | 0} de ${innerHeight}`
        for (const y of [r.top + 2, r.top + r.height / 2, r.bottom - 2]) {
          const el = document.elementFromPoint(r.left + r.width / 2, y)
          if (!el || !option.contains(el)) return `tapada por ${el?.outerHTML.slice(0, 80)}`
        }
        return null
      }, edge)
    expect(await check("first"), "primera opción").toBeNull()
    expect(await check("last"), "última opción").toBeNull()
    // En pantallas táctiles la lista se desliza con el dedo: sin franjas de flecha que tapen una
    // opción o muevan la lista al tocar cerca de ellas.
    if (isMobile) {
      for (const edge of ["first", "last"] as const) {
        await check(edge)
        const arrows = await page.evaluate(() =>
          [...document.querySelectorAll("[data-radix-select-viewport] ~ *, * ~ [data-radix-select-viewport]")]
            .map((el) => (el === document.querySelector("[data-radix-select-viewport]") ? null : el))
            .filter((el): el is Element => !!el && el.tagName !== "STYLE" && el.getBoundingClientRect().height > 0).length,
        )
        expect(arrows, `flechas de desplazamiento visibles (${edge})`).toBe(0)
      }
    }
  })
}

test("registro corto: solo correo, contraseña y términos antes de entrar (docs/452)", async ({ page }) => {
  await page.goto("/signup")
  await expect(page.locator("#email")).toBeVisible()
  await expect(page.locator("input[type=password]")).toHaveCount(1)
  await expect(page.getByRole("combobox")).toHaveCount(1) // solo el idioma
  await expect(page.getByLabel(/nombre completo/i)).toHaveCount(0)
})

test("el idioma elegido en la portada sigue en una herramienta y en el registro (docs/452)", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("combobox", { name: "Idioma" }).selectOption("en")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("All connected")
  await page.goto("/herramientas/merma")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Waste calculator")
  await page.goto("/signup")
  await expect(page.getByRole("combobox", { name: "Language" })).toHaveValue("en")
})

test("herramienta de catering: 50 personas × 100 + 2000 + 1000 con 20 % de ganancia = 200 por persona (docs/452)", async ({ page }) => {
  await page.goto("/herramientas/catering")
  for (const [id, value] of [["people", "50"], ["food", "100"], ["staff", "2000"], ["other", "1000"], ["margin", "20"]]) await page.locator(`#catering-${id}`).fill(value)
  await expect(page.getByTestId("tool-result")).toContainText("200.00")
  await expect(page.getByTestId("tool-result")).toContainText("10,000.00")
})

test("cookies de Google Ads: sin permiso no se carga nada; Aceptar la carga y «Cookies» vuelve a preguntar (docs/420)", async ({ page }) => {
  const google: string[] = []
  await page.route(/googletagmanager\.com/, (route) => {
    google.push(route.request().url())
    return route.fulfill({ status: 200, contentType: "text/javascript", body: "" })
  })
  await page.goto("/")
  const banner = page.getByTestId("ads-consent")
  await expect(banner).toBeVisible()
  await page.waitForTimeout(500)
  expect(google).toHaveLength(0)

  await page.getByTestId("ads-consent-reject").click()
  await expect(banner).toBeHidden()
  await page.reload()
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(banner).toBeHidden()
  expect(google).toHaveLength(0)

  await page.getByTestId("footer-cookies").click()
  await expect(banner).toBeVisible()
  await page.getByTestId("ads-consent-accept").click()
  await expect(banner).toBeHidden()
  await expect.poll(() => google.length).toBeGreaterThan(0)
  expect(google[0]).toContain("GTM-")
})

test("portada: flujo conectado después de la demo, cinco pasos y planes claros", async ({ page }) => {
  await page.goto("/")
  const workflow = page.getByTestId("landing-workflow")
  await expect(workflow.getByRole("listitem")).toHaveCount(5)
  const expected = [
    ["Costeá", "/caracteristicas/fichas-tecnicas", "Gratis"],
    ["Planificá", "/caracteristicas/menus", "Chef de Partie"],
    ["Prepará", "/caracteristicas/mep", "Home Cook"],
    ["Vendé", "/caracteristicas/ventas-pos", "Sous Chef"],
    ["Entendé tu rentabilidad", "/caracteristicas/estadisticas", "Sous Chef"],
  ]
  for (const [title, href, plan] of expected) {
    // A description can repeat another step's verb (e.g. "prepará").
    // Identify its unique destination, then verify the actual heading and plan.
    const link = workflow.locator(`a[href="${href}"]`)
    await expect(link).toHaveCount(1)
    await expect(link.getByText(title, { exact: true })).toBeVisible()
    await expect(link).toContainText(plan)
  }
  expect(await page.locator("#demo").evaluate((demo) => demo.compareDocumentPosition(document.querySelector("#ecosistema")!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy()
  const bounds = await workflow.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  const tools = page.getByTestId("landing-release-tools")
  await expect(tools.getByRole("link")).toHaveCount(4)
  await expect(tools).toContainText("Reportes PDF a tu medida")
  await expectNoHorizontalOverflow(page)
  // Mobile: reading order follows the visual order, not a horizontal scroller.
  const cards = workflow.getByRole("listitem")
  if (page.viewportSize()!.width < 1024) {
    expect((await cards.nth(1).boundingBox())!.y).toBeGreaterThan((await cards.first().boundingBox())!.y)
  } else {
    expect((await cards.nth(1).boundingBox())!.y).toBeCloseTo((await cards.first().boundingBox())!.y, 0)
  }
})
