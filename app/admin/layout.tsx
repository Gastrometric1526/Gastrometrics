import type { Metadata, Viewport } from "next"
import { AdminInstallCapture } from "@/components/admin/install-app"

/**
 * /admin como app propia (pedido del dueño, docs/365): en esta ruta el navegador ve el manifest
 * de admin (app/admin.webmanifest) en vez del de la app de cocina, así «Instalar» o «Agregar a
 * la pantalla de inicio» crea el acceso directo del panel. En iPhone, el título y el ícono salen
 * de appleWebApp/icons.apple.
 */
export const metadata: Metadata = {
  title: "GastroMetrics Admin",
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black", title: "GM Admin" },
  icons: {
    icon: [
      { url: "/admin-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/admin-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/admin-apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
}

export const viewport: Viewport = { themeColor: "#17191c" }

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AdminInstallCapture />
      {children}
    </>
  )
}
