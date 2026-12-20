import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Check } from "lucide-react"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { allSeoLandings, getSeoLanding, sameTopic } from "@/lib/seo-landings"
import { canonicalSiteUrl } from "@/lib/site-url"
import { LaptopFrame } from "@/components/landing-showcase"

// Capturas reales de la app en el idioma de la página (docs/196); español si no hay.
const MEDIA_LANGS = ["es", "en", "da", "fr", "pt", "zh"]

// Páginas de búsqueda por idioma (docs/173): llegan del servidor ya en su idioma, con
// hreflang entre ellas y datos estructurados (SoftwareApplication + FAQPage).

const SITE = canonicalSiteUrl()

export function generateStaticParams() {
  return allSeoLandings.map((l) => ({ slug: l.slug }))
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params
  const page = getSeoLanding(params.slug)
  if (!page) return {}
  const languages = Object.fromEntries(sameTopic(page).map((l) => [l.htmlLang, `${SITE}/software/${l.slug}`]))
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: `${SITE}/software/${page.slug}`, languages: { ...languages, "x-default": `${SITE}/software/${sameTopic(page)[0].slug}` } },
    openGraph: { title: page.title, description: page.description, locale: page.htmlLang.replace("-", "_"), type: "website" },
  }
}

export default async function SoftwareLandingPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const page = getSeoLanding(params.slug)
  if (!page) notFound()

  const lang2 = page.htmlLang.slice(0, 2)
  const mediaLang = MEDIA_LANGS.includes(lang2) ? lang2 : "es"

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Gastrometrics",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Android, iOS",
      description: page.description,
      inLanguage: page.htmlLang,
      url: `${SITE}/software/${page.slug}`,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: "Foodie" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      inLanguage: page.htmlLang,
      mainEntity: page.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ]

  return (
    <div lang={page.htmlLang} className="min-h-screen bg-background text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="border-b border-hairline">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" aria-label="Gastrometrics" className="flex items-center gap-2">
            <GastrometricsLogo className="h-8 w-8" />
            <span className="font-semibold">Gastrometrics</span>
          </Link>
          <Link href="/signup" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            {page.ctaButton}
          </Link>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[460px] bg-[radial-gradient(60%_60%_at_80%_0%,hsl(var(--primary)/0.10),transparent_70%)]" />
        <div className="relative mx-auto max-w-5xl px-6 pt-14 md:pt-20 pb-12 space-y-10">
          <div className="space-y-5 text-center max-w-3xl mx-auto">
            <h1 className="text-[34px] md:text-5xl font-semibold tracking-[-0.042em] leading-[1.06] text-balance">{page.h1}</h1>
            <p className="text-lg text-text-3 text-pretty">{page.lead}</p>
            <Link href="/signup" className="inline-flex rounded-md bg-primary px-6 py-3 font-medium text-primary-foreground hover:bg-primary/90 shadow-[0_10px_30px_-10px_hsl(var(--primary)/0.7)]">
              {page.ctaButton}
            </Link>
          </div>
          <LaptopFrame url="gastrometrics.org/ficha-tecnica">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/landing/${mediaLang}/desk-ficha.webp`} alt={page.h1} className="absolute inset-0 h-full w-full object-cover object-top" decoding="async" />
          </LaptopFrame>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-12 grid gap-8 md:grid-cols-3">
        {page.sections.map((s) => (
          <article key={s.h2} className="space-y-2 rounded-2xl border border-hairline bg-card p-6">
            <h2 className="text-xl font-semibold">{s.h2}</h2>
            <p className="text-muted-foreground leading-relaxed">{s.body}</p>
          </article>
        ))}
      </section>

      {page.compare && page.compareHead && (
        <section className="mx-auto max-w-5xl px-6 pb-12">
          {/* En el celular cada tarea es un bloque; desde md, una tabla. */}
          <table className="block w-full text-left text-sm md:table">
            <thead className="hidden md:table-header-group">
              <tr className="border-b-2 border-foreground">
                {page.compareHead.map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {page.compare.map(([task, sheet, gm]) => (
                <tr key={task} className="block border-b border-hairline py-4 md:table-row md:py-0">
                  <th scope="row" className="block pb-2 font-semibold md:table-cell md:w-1/4 md:px-4 md:py-4 md:align-top">
                    {task}
                  </th>
                  {[sheet, gm].map((text, i) => (
                    <td key={i} className={"block pb-2 md:table-cell md:px-4 md:py-4 md:align-top " + (i === 0 ? "text-muted-foreground" : "text-foreground")}>
                      <span className="block text-xs font-medium text-muted-foreground md:hidden">{page.compareHead?.[i + 1]}</span>
                      {text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="bg-canvas-alt border-y border-hairline">
        <div className="mx-auto max-w-5xl px-6 py-12 space-y-5">
          <h2 className="text-2xl font-semibold">{page.featuresTitle}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {page.features.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <Check className="mt-1 h-4 w-4 shrink-0 text-primary" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-12 space-y-5">
        <h2 className="text-2xl font-semibold">{page.faqTitle}</h2>
        <div className="space-y-4">
          {page.faq.map((f) => (
            <details key={f.q} className="rounded-2xl border border-hairline bg-card p-5">
              <summary className="cursor-pointer font-medium">{f.q}</summary>
              <p className="mt-2 text-muted-foreground leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-16">
        <div className="relative overflow-hidden rounded-3xl bg-foreground px-6 py-14 md:px-12 space-y-5 text-center">
          <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(50%_80%_at_50%_0%,hsl(var(--primary)/0.35),transparent_70%)]" />
          <h2 className="relative text-2xl md:text-4xl font-semibold tracking-[-0.03em] text-background text-balance">{page.closingTitle}</h2>
          <p className="relative text-background/70 max-w-xl mx-auto">{page.closingBody}</p>
          <Link href="/signup" className="relative inline-flex rounded-md bg-primary px-6 py-3 font-medium text-primary-foreground hover:bg-primary/90">
            {page.ctaButton}
          </Link>
        </div>
      </section>

      <footer className="border-t border-hairline">
        <div className="mx-auto max-w-5xl px-6 py-6 text-sm text-muted-foreground">
          <span className="mr-2">{page.otherLanguages}:</span>
          {sameTopic(page)
            .filter((l) => l.slug !== page.slug)
            .map((l, i) => (
              <span key={l.slug}>
                {i > 0 && " · "}
                <Link href={`/software/${l.slug}`} hrefLang={l.htmlLang} className="hover:text-primary">
                  {l.languageName}
                </Link>
              </span>
            ))}
        </div>
      </footer>
    </div>
  )
}
