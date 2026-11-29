/**
 * Manifest de la app de admin (pedido del dueño, docs/365). /admin se instala como su propia app:
 * otro `id`, otro ícono (tenedor naranja sobre negro con «ADMIN») y `scope` /admin, para que el
 * acceso directo abra el panel y no la app de cocina (lib/pwa/kitchen-manifest.ts, que empieza en /dashboard).
 * Lo enlaza app/admin/layout.tsx. Es público a propósito: no dice nada del panel.
 */

export const dynamic = "force-static"

export function GET() {
  const manifest = {
    id: "/admin",
    name: "GastroMetrics Admin",
    short_name: "GM Admin",
    description: "Panel de administración de GastroMetrics.",
    start_url: "/admin",
    scope: "/admin",
    display: "standalone",
    background_color: "#17191c",
    theme_color: "#17191c",
    icons: [
      { src: "/admin-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/admin-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/admin-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" },
  })
}
