import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { IndustryContent } from "@/components/industry-content"
import { getIndustryPage, industryPages } from "@/lib/industry-pages"

// Páginas por tipo de negocio (docs/403). Metadatos en español, igual que /caracteristicas.
export function generateStaticParams() {
  return industryPages.map((p) => ({ slug: p.slug }))
}

export const dynamicParams = false

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params
  const page = getIndustryPage(params.slug)
  if (!page) return {}
  return {
    title: page.metaTitle,
    description: page.metaDescription,
    openGraph: { title: page.metaTitle, description: page.metaDescription },
    alternates: { canonical: `/para/${page.slug}` },
  }
}

export default async function IndustryPageRoute(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const page = getIndustryPage(params.slug)
  if (!page) notFound()
  return <IndustryContent page={page} />
}
