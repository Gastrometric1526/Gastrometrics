// Supabase local de las pruebas (docs/357): si la URL es de esta computadora, la CSP
// también la deja conectar. En producción (https://*.supabase.co) no agrega nada.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ""
const localSupabase = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(supabaseUrl)
  ? ` ${supabaseUrl} ${supabaseUrl.replace(/^http/, "ws")}`
  : ""

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  // ExcelJS usa unzipper para archivos ZIP locales. unzipper incluye un método
  // opcional para AWS S3 que importa un SDK no instalado; GastroMetrics no usa
  // ese método. Excluimos únicamente esa importación desde ese módulo, sin
  // desactivar otras resoluciones ni agregar un SDK de red al cliente.
  webpack(config, { webpack }) {
    config.plugins.push(new webpack.IgnorePlugin({
      resourceRegExp: /^@aws-sdk\/client-s3$/,
      contextRegExp: /[\\/]unzipper[\\/]lib[\\/]Open$/,
    }))
    return config
  },
  images: {
    unoptimized: true,
  },
  // Garantiza que el PDF del manual (lib/assets/, fuera de public/ a propósito para que
  // solo se sirva vía la ruta autenticada app/api/manual/route.ts) viaje dentro del
  // bundle de la función serverless en Vercel — el output file tracing normalmente lo
  // detectaría solo con la ruta estática que usa esa ruta, pero se declara explícito
  // acá para no depender de que el análisis estático lo infiera correctamente. Desde
  // Next 15 (docs/385) la clave va en la raíz; bajo `experimental` (como en 14.2.x) Next
  // 15 avisa y la ignora.
  outputFileTracingIncludes: {
    "/api/manual": [
      "./lib/assets/manual-es.pdf",
      "./lib/assets/manual-en.pdf",
      "./lib/assets/manual-da.pdf",
      "./lib/assets/manual-fr.pdf",
      "./lib/assets/manual-pt.pdf",
      "./lib/assets/manual-zh.pdf",
    ],
  },
  // Cabeceras de seguridad (ver docs/61 para las 5 originales; docs/68 para la CSP,
  // agregada después de auditar qué recursos externos usa de verdad la app: Supabase
  // (fetch directo del navegador a *.supabase.co), y nada más — el checkout de Stripe
  // es 100% redirect de página completa (window.location.href), nunca un iframe ni
  // Stripe.js del lado del cliente (confirmado en docs/61), así que no hace falta
  // ninguna excepción para Stripe acá. Vercel Analytics/Speed Insights se sirven bajo
  // el mismo origen (Vercel los reescribe a una ruta propia, ver docs/66/67 — nunca
  // piden un host externo). next/font (Inter) se auto-hospeda en el build, tampoco pide
  // fonts.googleapis.com en tiempo real.
  //
  // 'unsafe-inline' en script-src/style-src es una decisión deliberada, no un olvido:
  // el propio Next.js (App Router, sin configurar nonces) inyecta scripts inline para
  // la hidratación/streaming de cada página, y este layout tiene un <script
  // dangerouslySetInnerHTML> propio (ver app/layout.tsx, contenido estático sin datos
  // interpolados, ya auditado en docs/61) — bloquearlos con un CSP estricto de nonces
  // es una reescritura de arquitectura aparte (habría que generar el nonce en
  // middleware.ts y propagarlo a cada script), con riesgo real de romper el
  // renderizado en producción sin poder probarlo exhaustivamente. El resto de la
  // política sí es estricta: nada de por defecto, nada de terceros salvo Supabase.
  //
  // 'unsafe-eval' SOLO en desarrollo (docs/82): el bundler de `next dev` (Fast
  // Refresh) envuelve los módulos en eval() para los source maps — sin esto, cualquier
  // chunk que dependa de ese envoltorio falla en silencio (el error real, "Evaluating
  // a string as JavaScript violates... script-src", quedaba invisible como ruido de
  // consola) y páginas con bundles más pesados (ej. /dashboard) rendían un <main>
  // completamente vacío, sin ningún error visible en pantalla. El build de producción
  // de Next NO usa eval() para los módulos — `next build` siempre corre con
  // NODE_ENV=production sin importar esta rama, así que la política de producción
  // queda exactamente igual de estricta que antes.
  // docs/420: Google Ads (Google Tag Manager). Solo se carga si la persona acepta el aviso de
  // cookies, en el sitio público y el registro (lib/ads-consent.ts); sin permiso no se pide nada.
  async headers() {
    const GOOGLE_ADS_HOSTS = "https://www.googletagmanager.com https://*.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://*.doubleclick.net https://www.google.com https://*.google-analytics.com https://*.analytics.google.com"
    const isDev = process.env.NODE_ENV === "development"
    return [
      {
        source: "/:path*",
        headers: [
          // Evita que el sitio se cargue dentro de un <iframe> ajeno (clickjacking).
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // El navegador no debe "adivinar" el tipo de un archivo distinto al que
          // declaró el servidor — cierra una clase de ataque de MIME-sniffing.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Manda el origen completo solo a este mismo sitio; a otros, solo el
          // dominio — evita filtrar rutas internas (ids de negocio, tokens en la URL)
          // en el header Referer de un link saliente.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Deny camera/microphone/location by default; only the private contextual
          // scanner document routes below can request their own camera.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Fuerza HTTPS en cada visita futura una vez que el navegador vio esta
          // cabecera una vez — preload requiere estar en la lista de Chrome, no se
          // pide automáticamente por incluir el header.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // docs/154: una ventana abierta desde otro sitio no puede manipular esta (window.opener).
          // "same-origin-allow-popups" deja funcionar la ventana del Portal de Stripe.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // 'wasm-unsafe-eval' (docs/146): solo permite compilar WebAssembly — lo
              // necesita el OCR del importador de recetas (tesseract.js, servido desde
              // /ocr). No habilita eval() de JavaScript.
              `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""} ${GOOGLE_ADS_HOSTS}`,
              "style-src 'self' 'unsafe-inline'",
              `img-src 'self' data: blob: ${GOOGLE_ADS_HOSTS}`,
              "font-src 'self' data:",
              "media-src 'self' blob:",
              `connect-src 'self' https://*.supabase.co${localSupabase} ${GOOGLE_ADS_HOSTS}`,
              "frame-src https://td.doubleclick.net https://www.googletagmanager.com",
              "frame-ancestors 'self'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
              "worker-src 'self'",
            ].join("; "),
          },
        ],
      },
      // A document served by a public route remains camera-denied. If Next's client-side
      // route transition inherits that policy, the scanner offers photo/manual or an
      // explicit reload after saving the draft. No permission request on module mount.
      ...["/ingredientes/:path*","/inventario/:path*","/ordenes-compra/:path*","/business/:id/ordenes-compra/:path*","/menu-y-compras/:path*","/ventas/:path*","/salon/:path*"].map(source=>({source,headers:[{key:"Permissions-Policy",value:"camera=(self), microphone=(), geolocation=()"}]})),
    ]
  },
}

export default nextConfig
