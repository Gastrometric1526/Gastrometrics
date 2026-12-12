import { describe, expect, it } from "vitest"
import { checkUrl, guardedLookup, isBlockedAddress, safeFetchHtml, type HopResponse, type Transport } from "./safe-fetch"

/** Bajar páginas sin llegar a la red interna (docs/393). Sin red: todo simulado. */

describe("direcciones prohibidas", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254", // metadatos de la nube
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "fd00:ec2::254", // metadatos de AWS por IPv6
    "fc00::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::a9fe:a9fe", // NAT64 de 169.254.169.254
    "2002:7f00:1::", // 6to4 de 127.0.0.1
    "no-es-ip",
  ])("%s está prohibida", (ip) => expect(isBlockedAddress(ip)).toBe(true))

  it.each(["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("%s es pública", (ip) =>
    expect(isBlockedAddress(ip)).toBe(false),
  )
})

describe("revisar el enlace", () => {
  it.each(["ftp://site.example/x", "file:///etc/passwd", "javascript:alert(1)", "no es un enlace", "http://user:pw@site.example/"])(
    "rechaza %s",
    (url) => expect(() => checkUrl(url)).toThrow("invalid_url"),
  )
  it.each(["https://127.0.0.1/", "https://[::1]/", "https://169.254.169.254/latest/meta-data", "https://localhost/", "https://site.example:8080/", "https://site.example:80/", "https://2130706433/", "https://0x7f.1/"])(
    "bloquea %s",
    (url) => expect(() => checkUrl(url)).toThrow("blocked"),
  )
  it("acepta una página pública", () => expect(checkUrl("https://recetas.example/arroz").hostname).toBe("recetas.example"))
  it("solo https (docs/398): http y el puerto 80 no se leen", () => {
    expect(() => checkUrl("http://recetas.example/arroz")).toThrow("insecure")
    expect(checkUrl("https://recetas.example:443/arroz").hostname).toBe("recetas.example")
  })
})

describe("DNS vigilado", () => {
  const resolveTo = (...ips: string[]) => (_: string, cb: any) => cb(null, ips.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })))
  const run = (lookup: ReturnType<typeof guardedLookup>, all: boolean) =>
    new Promise<{ err: any; address: any }>((resolve) => lookup("site.example", { all }, (err: any, address: any) => resolve({ err, address })))

  it("rechaza un nombre que apunta a una IP privada", async () => {
    expect((await run(guardedLookup(resolveTo("10.0.0.5")), false)).err?.code).toBe("blocked")
  })
  it("rechaza si UNA de las direcciones es privada", async () => {
    expect((await run(guardedLookup(resolveTo("93.184.216.34", "127.0.0.1")), true)).err?.code).toBe("blocked")
  })
  it("deja pasar una pública, en las dos formas que pide Node", async () => {
    expect((await run(guardedLookup(resolveTo("93.184.216.34")), false)).address).toBe("93.184.216.34")
    expect((await run(guardedLookup(resolveTo("93.184.216.34")), true)).address).toEqual([{ address: "93.184.216.34", family: 4 }])
  })
})

/** Respuesta simulada. */
function reply(status: number, headers: Record<string, string>, body = ""): HopResponse {
  const bytes = new TextEncoder().encode(body)
  return {
    status,
    headers,
    body: (async function* () {
      yield bytes
    })(),
    destroy: () => {},
  }
}

function scripted(...steps: Array<HopResponse | ((url: URL) => HopResponse)>): Transport & { urls: string[] } {
  const urls: string[] = []
  const transport = (async (url: URL) => {
    urls.push(url.toString())
    const step = steps[Math.min(urls.length - 1, steps.length - 1)]
    return typeof step === "function" ? step(url) : step
  }) as unknown as Transport & { urls: string[] }
  transport.urls = urls
  return transport
}

const HTML = { "content-type": "text/html; charset=utf-8" }

describe("bajar la página", () => {
  it("devuelve el HTML", async () => {
    const page = await safeFetchHtml("https://site.example/r", { transport: scripted(reply(200, HTML, "<h1>Hola</h1>")) })
    expect(page.html).toBe("<h1>Hola</h1>")
  })

  it("sigue una redirección pública", async () => {
    const t = scripted(reply(301, { location: "/nueva" }), reply(200, HTML, "ok"))
    const page = await safeFetchHtml("https://site.example/vieja", { transport: t })
    expect(page.url).toBe("https://site.example/nueva")
    expect(t.urls).toEqual(["https://site.example/vieja", "https://site.example/nueva"])
  })

  it("una redirección a una IP privada o a metadatos se bloquea sin conectarse", async () => {
    for (const location of ["http://127.0.0.1/admin", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "file:///etc/passwd"]) {
      const t = scripted(reply(302, { location }), reply(200, HTML, "secreto"))
      await expect(safeFetchHtml("https://site.example/r", { transport: t })).rejects.toMatchObject({ code: expect.stringMatching(/blocked|invalid_url|insecure/) })
      expect(t.urls).toHaveLength(1)
    }
  })

  it("una redirección a http se corta sin conectarse (docs/398)", async () => {
    const t = scripted(reply(301, { location: "http://site.example/r" }), reply(200, HTML, "ok"))
    await expect(safeFetchHtml("https://site.example/r", { transport: t })).rejects.toMatchObject({ code: "insecure" })
    expect(t.urls).toHaveLength(1)
  })

  it("más de 3 redirecciones se cortan", async () => {
    const t = scripted((url) => reply(302, { location: `${url.pathname}x` }))
    await expect(safeFetchHtml("https://site.example/a", { transport: t })).rejects.toMatchObject({ code: "too_many_redirects" })
    expect(t.urls).toHaveLength(4)
  })

  it("solo HTML", async () => {
    const t = scripted(reply(200, { "content-type": "application/pdf" }, "%PDF"))
    await expect(safeFetchHtml("https://site.example/r.pdf", { transport: t })).rejects.toMatchObject({ code: "not_html" })
  })

  it("más de 2 MB se corta (declarado o leído)", async () => {
    const declared = scripted(reply(200, { ...HTML, "content-length": String(3 * 1024 * 1024) }))
    await expect(safeFetchHtml("https://site.example/r", { transport: declared })).rejects.toMatchObject({ code: "too_large" })
    const big = scripted(reply(200, HTML, "x".repeat(2048)))
    await expect(safeFetchHtml("https://site.example/r", { transport: big, maxBytes: 1024 })).rejects.toMatchObject({ code: "too_large" })
  })

  it("se rinde al pasar el tiempo", async () => {
    const slow: Transport = (_url, signal) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))))
    await expect(safeFetchHtml("https://site.example/r", { transport: slow, timeoutMs: 20 })).rejects.toMatchObject({ code: "timeout" })
  })

  it("una página que responde con error", async () => {
    await expect(safeFetchHtml("https://site.example/r", { transport: scripted(reply(404, HTML)) })).rejects.toMatchObject({ code: "http_error" })
  })

  it("respeta el juego de caracteres de la página", async () => {
    const latin = { "content-type": "text/html; charset=iso-8859-1" }
    const t: Transport = async () => ({
      status: 200,
      headers: latin,
      body: (async function* () {
        yield new Uint8Array([0x6c, 0x69, 0x6d, 0xf3, 0x6e]) // «limón» en latin1
      })(),
      destroy: () => {},
    })
    expect((await safeFetchHtml("https://site.example/r", { transport: t })).html).toBe("limón")
  })
})
