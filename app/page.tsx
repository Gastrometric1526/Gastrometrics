import type { Metadata } from "next"
import { HomeContent } from "@/components/home-content"
import { plans } from "@/lib/plans"
import { CONTACT_EMAIL, SOCIAL_LINKS, TRUSTPILOT_URL } from "@/lib/site-links"
import { canonicalSiteUrl } from "@/lib/site-url"

// El contenido traducible vive en components/home-content.tsx (Client Component, usa
// useLanguage) porque `export const metadata` de abajo solo es válido en un Server
// Component — este archivo se queda como cascarón de servidor para el <title>/
// <meta description>, y delega todo el JSX real al componente cliente (mismo patrón
// que components/terminos-de-uso-content.tsx, ver docs/72). El idioma real se resuelve
// del lado del cliente (no hay señal de idioma en el servidor), así que estos
// metadatos solo pueden estar en español — es lo mismo que ve cualquier buscador.
export const metadata: Metadata = {
  title: "GastroMetrics — Costeo de recetas y gestión de cocinas",
  description:
    "Calculá costos por porción y precios sugeridos. Conectá ingredientes, menús, compras, inventario, ventas y reportes PDF según tu plan. Empezá gratis, sin tarjeta.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "GastroMetrics — Costeo de recetas y gestión de cocinas",
    description:
      "Calculá costos por porción y precios sugeridos. Conectá ingredientes, menús, compras, inventario, ventas y reportes PDF según tu plan. Empezá gratis, sin tarjeta.",
  },
}

// Datos estructurados (schema.org, docs/135): le dicen a Google qué es Gastrometrics —
// empresa, aplicación web, precios reales de lib/plans.ts, idiomas, redes sociales y
// perfil de Trustpilot — para resultados enriquecidos y el panel de marca.
function structuredData() {
  const siteUrl = canonicalSiteUrl()
  const sameAs = [TRUSTPILOT_URL, ...SOCIAL_LINKS.map((link) => link.url)]
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Gastrometrics",
      url: siteUrl,
      logo: `${siteUrl}/icon-512x512.png`,
      email: CONTACT_EMAIL,
      sameAs,
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Gastrometrics",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: siteUrl,
      inLanguage: ["es", "en", "da", "fr", "pt", "zh"],
      description:
        "Costeo de recetas y fichas técnicas, sugerencias de precio, menús y mise en place, inventario, compras, ventas y reportes PDF según plan.",
      offers: plans
        .filter((plan) => !plan.comingSoon)
        .map((plan) => ({
          "@type": "Offer",
          name: plan.name,
          price: (plan.priceUsdCents / 100).toFixed(2),
          priceCurrency: "USD",
        })),
    },
  ]
}

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData()) }} />
      <HomeContent />
    </>
  )
}
