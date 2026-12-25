import { GuidedJourney } from "@/components/journey/guided-journey"
import type React from "react"
import type { Metadata, Viewport } from "next"
import { Suspense } from "react"
import localFont from "next/font/local"
import "./globals.css" // Ensure this path is correct, usually it's `app/globals.css` or `./globals.css`
import "./theme-palettes.css" // paleta completa de cada tema (docs/389), generada por lib/theme-palette.ts
import { Analytics } from "@vercel/analytics/next"
import { ThemeProvider } from "@/components/theme-provider"
import { AuthProvider } from "@/contexts/auth-context"
import { LanguageProvider } from "@/contexts/language-context"
import { NotificationProvider } from "@/contexts/notification-context"
import { Toaster } from "@/components/ui/toaster"
import { SaveFailureNotice } from "@/components/save-failure-notice"
import { OfflineSnapshotScopeGuard } from "@/components/offline-snapshot"
import { ServiceWorkerRegistration } from "@/components/service-worker-registration"
import { TeamPreviewBanner } from "@/components/team-preview-banner"
import { LegalUpdateBanner } from "@/components/legal-update-banner"
import { CompleteProfileGate } from "@/components/complete-profile-gate"
import { OnboardingBar } from "@/components/onboarding-bar"
import { BusinessLockOverlay } from "@/components/business-lock-overlay"
import { ThemeInitializer } from "@/components/theme-initializer"
import { themeBootScript } from "@/lib/theme-boot"
import { recoveryBootScript } from "@/lib/new-version"
import { AnalyticsTracker } from "@/components/analytics-tracker"
import { AdsConsent } from "@/components/ads-consent"
import { GlobalFileDrop } from "@/components/global-file-drop"
import { PresenceTracker } from "@/components/presence-tracker"
import { FounderGrantTrigger } from "@/components/founder-grant-trigger"
import { SubrecipeAnnouncement } from "@/components/subrecipe-announcement"
import { MigrationPriceDialog } from "@/components/migration-price-dialog"
import { ReferralTrigger } from "@/components/referral-trigger"
import { PlanExpiryDialog } from "@/components/plan-expiry-dialog"
import { PaymentNoticeDialog } from "@/components/payment-notice-dialog"
import { FeedbackOrchestrator } from "@/components/feedback/feedback-orchestrator"
import { SupportChat } from "@/components/support-chat"
import { ModuleActivityTracker } from "@/components/module-activity-tracker"
import { InviteCoordinator } from "@/components/invite-coordinator"
import { SubrecipeIntro } from "@/components/subrecipe-intro"
import { PwaBackGuard } from "@/components/pwa-back-guard"
import { EmailClickTracker } from "@/components/email-click-tracker"
import { SubRecipePricePrompt } from "@/components/subrecipe-price-prompt"
import { canonicalSiteUrl } from "@/lib/site-url"

// Identidad «Oficio de cocina» (docs/371, pedido del dueño: «no me gusta que sea una letra
// estilizada»): Inter, hecha para pantallas, con cifras tabulares para precios y tablas.
// Antes (docs/79) DM Sans, geométrica, parte del aspecto genérico. Desde el paquete
// @fontsource-variable/inter, no desde Google (docs/362: la descarga fallaba en GitHub).
// Latín (es/en/da/fr/pt); zh sigue con el respaldo del sistema de tailwind.config.js.
const appSans = localFont({
  src: "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-sans",
})

export const metadata: Metadata = {
  // metadataBase: sin esto, las URLs relativas de Open Graph (la imagen de vista previa
  // de app/opengraph-image.tsx) no se resuelven a absolutas y WhatsApp/Facebook no las
  // muestran (docs/135).
  metadataBase: new URL(canonicalSiteUrl()),
  title: "GastroMetrics",
  description: "Sistema de gestión gastronómica",
  // Google Search Console, verificación por etiqueta HTML (docs/135): pegar el código
  // que da Search Console en NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION en Vercel y redesplegar.
  // Sin la variable no se imprime nada.
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "GastroMetrics",
  },
  icons: {
    // favicon-64 y las variantes claro/oscuro son nuevas (ver docs/36) — antes la
    // pestaña del navegador reutilizaba el ícono de 192px sin variante para modo oscuro.
    icon: [
      { url: "/favicon-64.png", sizes: "64x64", type: "image/png" },
      { url: "/icon-light-32x32.png", sizes: "32x32", type: "image/png", media: "(prefers-color-scheme: light)" },
      { url: "/icon-dark-32x32.png", sizes: "32x32", type: "image/png", media: "(prefers-color-scheme: dark)" },
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  // Verificación de dominio para Trustpilot Business (una sola vez, ver docs/93) —
  // confirma que gastrometrics.org es dueño real del sitio antes de dejar publicar el
  // perfil de reseñas. Seguro dejarlo permanente en el HTML, no es sensible.
  other: {
    "trustpilot-one-time-domain-verification-id": "e72037ef-e0df-4ca6-93b6-29882c1fb3e9",
  },
}

// viewport-fit=cover + los paddings de env(safe-area-inset-*) en globals.css son lo que
// hace que la app respete los márgenes reales de cada dispositivo (notch, isla dinámica,
// barra de gestos) en vez de que el contenido quede debajo de esas zonas. Ver
// 09-sesion-continuidad.md.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  // BUG CORREGIDO: era "#0a0a0a" (casi negro) — al abrir la PWA instalada, tanto la
  // pantalla de carga (Android, ver background_color en lib/pwa/kitchen-manifest.ts) como la
  // barra de estado (iOS/Android) se veían negras detrás del logo, en vez de blancas
  // como el resto de la marca. Reportado en vivo por el dueño del proyecto.
  themeColor: "#ffffff",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {/* Primero de todo: si un archivo de la app no carga, recupera la página (docs/444). */}
        <script dangerouslySetInnerHTML={{ __html: recoveryBootScript() }} />
      </head>
      <body className={`${appSans.variable} ${appSans.className}`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {/* Corre justo después del script de next-themes (que ya dejó <html> en modo
              oscuro/claro según la preferencia guardada) y antes de que pinte cualquier
              contenido — evita el parpadeo de "/" y el resto del sitio de marketing
              abriendo un instante en el tema de la cuenta logueada en este navegador
              antes de que ThemeInitializer (client, corre después de hidratar) lo
              corrija. Debe repetir la misma lista de rutas que
              components/theme-initializer.tsx — mantener ambas en sync. */}
          <script
            dangerouslySetInnerHTML={{
              __html: themeBootScript(),
            }}
          />
          <AuthProvider>
            <LanguageProvider>
              
                <NotificationProvider>
                  <Suspense fallback={null}>
                    <ThemeInitializer />
                  </Suspense>
                  <ServiceWorkerRegistration />
                  <Suspense fallback={null}><OfflineSnapshotScopeGuard /></Suspense>
                  <TeamPreviewBanner />
                  <LegalUpdateBanner />
                  {/* Entrar con Google: completar el perfil antes de usar la app (docs/254) */}
                  <CompleteProfileGate />
                  {/* Bienvenida paso a paso: barra de avance en las pantallas que abre (docs/404) */}
                  <OnboardingBar />
                  <AnalyticsTracker />
                  <EmailClickTracker />
                  <PresenceTracker />
                  {/* 100 cocinas fundadoras automático (docs/158) */}
                  <FounderGrantTrigger />
                  <ReferralTrigger />
                  {/* Vencimiento del plan y pago programado (docs/165) */}
                  <PlanExpiryDialog />
                  <PaymentNoticeDialog />
                  {/* Calificación y preguntas cortas en momentos de valor (docs/173) */}
                  <FeedbackOrchestrator />
                  {/* Chat de soporte (docs/204) */}
                  <SupportChat />
                  {/* Tutorial guiado progresivo (docs/221) */}
                  <Suspense fallback={null}>
                    <GuidedJourney />
                  </Suspense>
                  <SubRecipePricePrompt />
                  {/* Aviso único de subrecetas para cuentas existentes (docs/339) */}
                  <SubrecipeAnnouncement />
                  {/* Precio de las recetas que llegan a un negocio (docs/341) */}
                  <MigrationPriceDialog />
                  <Suspense fallback={null}>
                    <ModuleActivityTracker />
                  </Suspense>
                  {/* Invitaciones: módulos y funciones sin usar, Equipo y Referidos (docs/367) */}
                  <Suspense fallback={null}>
                    <InviteCoordinator />
                  </Suspense>
                  {/* Recordatorio de subrecetas para quien ya tiene recetas (docs/300) */}
                  <Suspense fallback={null}>
                    <SubrecipeIntro />
                  </Suspense>
                  <PwaBackGuard />
                  <main className="flex min-h-screen flex-col">
                    {" "}
                    {/* Ensure main takes full height and allows scrolling */}
                    <div
                      data-app-content
                      // Padding inferior en dos capas, a propósito: el inline style cubre el
                      // área segura del dispositivo (igual en todas las pantallas), y la clase
                      // pb-[...] de abajo reserva ADEMÁS la altura real de MobileBottomNav
                      // (56px, ver components/mobile-bottom-nav.tsx) — sin esto, el final de
                      // cualquier pantalla que haga scroll queda tapado detrás de esa barra fija
                      // en móvil. En md: hacia arriba MobileBottomNav no existe (md:hidden), así
                      // que vuelve a ser solo el área segura.
                      // "!pb-[...]" (con important) es a propósito: "p-2 sm:p-4 md:p-6 lg:p-8"
                      // también define padding-bottom, y Tailwind ordena las reglas por
                      // breakpoint, no por el orden en que aparecen en className — sin el
                      // important, "sm:p-4" gana en el rango 640-767px (donde MobileBottomNav
                      // sigue visible, md:hidden recién oculta desde 768px) y el contenido
                      // vuelve a quedar tapado. Confirmado con getComputedStyle antes de este
                      // fix: paddingBottom daba 16px (de sm:p-4) en vez de 56px en ese rango.
                      // Desde docs/371 reserva también el botón de ayuda flotante (48 px, a 68 px del borde en
                      // móvil y a 20 px desde md): al final de cada pantalla nada queda debajo de él.
                      className="flex-1 p-2 sm:p-4 md:p-6 lg:p-8 overflow-y-auto !pb-[calc(env(safe-area-inset-bottom)+7.75rem)] md:!pb-[calc(env(safe-area-inset-bottom)+4.75rem)]"
                      style={{
                        paddingLeft: "max(env(safe-area-inset-left), 0.5rem)",
                        paddingRight: "max(env(safe-area-inset-right), 0.5rem)",
                        paddingTop: "max(env(safe-area-inset-top), 0.5rem)",
                      }}
                    >
                      {children}
                    </div>
                  </main>
                  <Suspense fallback={null}>
                    <BusinessLockOverlay />
                  </Suspense>
                  <Toaster />
                  <SaveFailureNotice />
                  {/* Development analytics requests a remote debug script blocked by our CSP;
                      only the deployed build needs the same-origin analytics integration. */}
                  {process.env.NODE_ENV === "production" && <Analytics />}
                  {/* Cookies de Google Ads solo con permiso, sitio público y registro (docs/420) */}
                  <AdsConsent />
                  {/* Arrastrar y soltar en cualquier importación; destraba la página (docs/421) */}
                  <GlobalFileDrop />
                </NotificationProvider>
              
            </LanguageProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
