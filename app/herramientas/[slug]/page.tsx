import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ToolPage } from "@/components/tools/tool-page"
import { FREE_TOOLS, toolBySlug } from "@/lib/free-tools"
import { canonicalSiteUrl } from "@/lib/site-url"

type Props = { params: Promise<{ slug: string }> }

// Herramientas gratis (docs/452). Metadatos en español, igual que /para y /caracteristicas.
export const dynamicParams = false
export function generateStaticParams() {
  return FREE_TOOLS.flatMap((tool) => (tool.slug ? [{ slug: tool.slug }] : []))
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const tool = toolBySlug((await props.params).slug)
  if (!tool) return {}
  return {
    title: tool.metaTitle,
    description: tool.metaDescription,
    alternates: { canonical: tool.href },
    openGraph: { title: tool.metaTitle, description: tool.metaDescription, type: "website" },
  }
}

export default async function FreeToolPage(props: Props) {
  const tool = toolBySlug((await props.params).slug)
  if (!tool || tool.key === "foodcost") notFound()
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: tool.metaTitle,
    url: `${canonicalSiteUrl()}${tool.href}`,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: "es",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  }
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ToolPage tool={tool.key} />
    </>
  )
}
