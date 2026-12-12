/**
 * Bajar una página web que pidió una persona sin abrir la puerta a la red interna (SSRF,
 * docs/393; reglas de seguridad de docs/312). Solo del servidor.
 *
 * - Solo https al puerto 443 (desde docs/398; antes también http/80), sin usuario ni contraseña en el enlace.
 * - El nombre se resuelve con DNS y se rechaza si CUALQUIER dirección es privada, de
 *   loopback, link-local, de metadatos (169.254.169.254, fd00:ec2::254) o reservada. La
 *   comprobación va dentro de la misma conexión (`lookup` de http/https), así que la IP que
 *   se revisa es la que se usa (no hay segunda consulta DNS que cambie la respuesta).
 * - Las redirecciones se siguen a mano, como mucho 3, y cada destino pasa las mismas reglas.
 * - 10 s en total, 2 MB como mucho y solo HTML.
 */

import { lookup as dnsLookup, type LookupAddress } from "node:dns"
import http from "node:http"
import https from "node:https"
import net from "node:net"

export type SafeFetchErrorCode =
  | "invalid_url"
  | "blocked"
  | "timeout"
  | "too_large"
  | "not_html"
  | "http_error"
  | "too_many_redirects"
  | "insecure"
  | "network"

export class SafeFetchError extends Error {
  constructor(public code: SafeFetchErrorCode) {
    super(code)
  }
}

// ─── Direcciones prohibidas ───

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, part) => acc * 256 + Number(part), 0)
}

const V4_BLOCKED: Array<[string, number]> = [
  ["0.0.0.0", 8], // «esta red»
  ["10.0.0.0", 8], // privada
  ["100.64.0.0", 10], // NAT de operador
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local y metadatos de la nube
  ["172.16.0.0", 12], // privada
  ["192.0.0.0", 24], // IETF
  ["192.0.2.0", 24], // documentación
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // privada
  ["198.18.0.0", 15], // pruebas
  ["198.51.100.0", 24], // documentación
  ["203.0.113.0", 24], // documentación
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reservada y broadcast
]

function blockedV4(ip: string): boolean {
  const value = ipv4ToInt(ip)
  return V4_BLOCKED.some(([base, bits]) => {
    const size = 2 ** (32 - bits)
    const start = ipv4ToInt(base)
    return value >= start && value < start + size
  })
}

/** IPv6 → 8 grupos de 16 bits (acepta «::» y la cola en IPv4). */
function ipv6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().split("%")[0]
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (v4) {
    const n = ipv4ToInt(v4[1])
    s = s.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`
  }
  const [head, tail] = s.split("::")
  const parse = (part: string | undefined) => (part ? part.split(":").map((g) => parseInt(g, 16)) : [])
  const a = parse(head)
  const b = s.includes("::") ? parse(tail) : []
  const groups = s.includes("::") ? [...a, ...Array(8 - a.length - b.length).fill(0), ...b] : a
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null
}

/** ¿Es una dirección a la que nunca se debe conectar? (también si no se entiende) */
export function isBlockedAddress(ip: string): boolean {
  const version = net.isIP(ip)
  if (version === 4) return blockedV4(ip)
  if (version !== 6) return true
  const g = ipv6Groups(ip)
  if (!g) return true
  const v4From = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`
  if (g.slice(0, 7).every((x) => x === 0)) return true // :: y ::1
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return blockedV4(v4From(g[6], g[7])) // ::ffff:a.b.c.d
  if (g.slice(0, 6).every((x) => x === 0)) return blockedV4(v4From(g[6], g[7])) // ::a.b.c.d (antigua)
  if (g[0] === 0x64 && g[1] === 0xff9b) return blockedV4(v4From(g[6], g[7])) // NAT64
  if (g[0] === 0x2002) return blockedV4(v4From(g[1], g[2])) // 6to4
  if ((g[0] & 0xfe00) === 0xfc00) return true // únicas locales (fc00::/7, incl. fd00:ec2::254)
  if ((g[0] & 0xffc0) === 0xfe80) return true // link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true // site-local antigua
  if ((g[0] & 0xff00) === 0xff00) return true // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true // documentación
  if (g[0] === 0x2001 && g[1] < 0x0200) return true // Teredo y otros especiales IETF
  return false
}

/** Revisa el enlace antes de conectarse. Devuelve la URL lista o lanza `SafeFetchError`. */
export function checkUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new SafeFetchError("invalid_url")
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new SafeFetchError("invalid_url")
  if (url.username || url.password) throw new SafeFetchError("invalid_url")
  // Solo https al puerto 443 (docs/398): sin http, ni de entrada ni en una redirección
  if (url.protocol === "http:") throw new SafeFetchError("insecure")
  if (url.port && url.port !== "443") throw new SafeFetchError("blocked")
  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (!host) throw new SafeFetchError("invalid_url")
  if (net.isIP(host)) {
    if (isBlockedAddress(host)) throw new SafeFetchError("blocked")
  } else if (/^(localhost|.*\.localhost|.*\.local|.*\.internal|metadata(\..*)?)$/i.test(host.replace(/\.$/, ""))) {
    throw new SafeFetchError("blocked")
  }
  return url
}

// ─── Resolución DNS vigilada ───

type Resolver = (hostname: string, cb: (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void) => void

const systemResolver: Resolver = (hostname, cb) => dnsLookup(hostname, { all: true, verbatim: true }, cb)

/**
 * `lookup` para http/https: resuelve y rechaza el nombre si alguna dirección está
 * prohibida. Responde en la forma que pida Node (una dirección o todas).
 */
export function guardedLookup(resolve: Resolver = systemResolver) {
  return (hostname: string, options: { all?: boolean } | number | undefined, callback: (...args: any[]) => void) => {
    const all = typeof options === "object" && options !== null && options.all === true
    resolve(hostname, (err, addresses) => {
      if (err) return callback(err, all ? [] : "", 4)
      if (!addresses.length || addresses.some((a) => isBlockedAddress(a.address))) {
        return callback(new SafeFetchError("blocked"), all ? [] : "", 4)
      }
      if (all) return callback(null, addresses)
      callback(null, addresses[0].address, addresses[0].family)
    })
  }
}

// ─── Bajar la página ───

export interface HopResponse {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: AsyncIterable<Uint8Array>
  destroy: () => void
}

/** Un pedido GET sin seguir redirecciones. Se cambia en las pruebas. */
export type Transport = (url: URL, signal: AbortSignal) => Promise<HopResponse>

const nodeTransport: Transport = (url, signal) =>
  new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http
    const req = mod.get(
      url,
      {
        lookup: guardedLookup() as unknown as net.LookupFunction,
        signal,
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; GastroMetricsRecipeImport/1.0)",
          accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          "accept-encoding": "identity",
        },
      },
      (res) => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: res, destroy: () => res.destroy() }),
    )
    req.on("error", reject)
  })

export interface SafeFetchOptions {
  timeoutMs?: number
  maxBytes?: number
  maxRedirects?: number
  transport?: Transport
}

export interface FetchedPage {
  url: string
  html: string
}

function header(headers: HopResponse["headers"], name: string): string {
  const value = headers[name]
  return (Array.isArray(value) ? value[0] : value) ?? ""
}

function decodeBody(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048))
  const charset =
    contentType.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? "utf-8"
  try {
    return new TextDecoder(charset.toLowerCase()).decode(bytes)
  } catch {
    return new TextDecoder("utf-8").decode(bytes)
  }
}

/** Baja una página HTML con todas las reglas de arriba. Lanza `SafeFetchError`. */
export async function safeFetchHtml(raw: string, options: SafeFetchOptions = {}): Promise<FetchedPage> {
  const { timeoutMs = 10_000, maxBytes = 2 * 1024 * 1024, maxRedirects = 3, transport = nodeTransport } = options
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let url = checkUrl(raw)
    for (let hop = 0; ; hop++) {
      let res: HopResponse
      try {
        res = await transport(url, controller.signal)
      } catch (error) {
        if (error instanceof SafeFetchError) throw error
        if ((error as { cause?: unknown })?.cause instanceof SafeFetchError) throw (error as { cause: SafeFetchError }).cause
        if (controller.signal.aborted) throw new SafeFetchError("timeout")
        throw new SafeFetchError("network")
      }
      if (res.status >= 300 && res.status < 400 && res.status !== 304) {
        res.destroy()
        const location = header(res.headers, "location")
        if (!location) throw new SafeFetchError("http_error")
        if (hop >= maxRedirects) throw new SafeFetchError("too_many_redirects")
        // Cada destino vuelve a pasar todas las reglas (y su DNS, al conectarse)
        url = checkUrl(new URL(location, url).toString())
        continue
      }
      if (res.status < 200 || res.status >= 300) {
        res.destroy()
        throw new SafeFetchError("http_error")
      }
      const contentType = header(res.headers, "content-type").toLowerCase()
      if (!/text\/html|application\/xhtml\+xml/.test(contentType)) {
        res.destroy()
        throw new SafeFetchError("not_html")
      }
      const declared = Number(header(res.headers, "content-length"))
      if (declared > maxBytes) {
        res.destroy()
        throw new SafeFetchError("too_large")
      }
      const chunks: Uint8Array[] = []
      let size = 0
      try {
        for await (const chunk of res.body) {
          size += chunk.byteLength
          if (size > maxBytes) {
            res.destroy()
            throw new SafeFetchError("too_large")
          }
          chunks.push(chunk)
        }
      } catch (error) {
        if (error instanceof SafeFetchError) throw error
        throw new SafeFetchError(controller.signal.aborted ? "timeout" : "network")
      }
      const bytes = new Uint8Array(size)
      let offset = 0
      for (const c of chunks) {
        bytes.set(c, offset)
        offset += c.byteLength
      }
      return { url: url.toString(), html: decodeBody(bytes, contentType) }
    }
  } finally {
    clearTimeout(timer)
  }
}
