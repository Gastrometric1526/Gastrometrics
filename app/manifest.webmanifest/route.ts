/**
 * Manifest de la app de cocina en /manifest.webmanifest (lo enlaza app/layout.tsx). Contenido en
 * lib/pwa/kitchen-manifest.ts. /admin enlaza el suyo (app/admin.webmanifest, docs/365).
 */

import { kitchenManifest } from "@/lib/pwa/kitchen-manifest"

export const dynamic = "force-static"

export function GET() {
  return new Response(JSON.stringify(kitchenManifest()), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" },
  })
}
