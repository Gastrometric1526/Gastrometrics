"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { MarketingPage, PAGE_WIDTH } from "@/components/marketing-ui"
import { useLanguage } from "@/contexts/language-context"

/** Página 404 propia y traducida (docs/400); antes Next mostraba su aviso en inglés y sin marca. */
export function NotFoundContent() {
  const { t } = useLanguage()
  return (
    <MarketingPage>
      <section className={`${PAGE_WIDTH} py-20 md:py-28`}>
        <div className="max-w-2xl mx-auto text-center space-y-5">
          <p className="text-sm font-semibold text-text-3">404</p>
          <h1 className="text-[30px] leading-[1.1] md:text-5xl font-semibold tracking-[-0.04em] text-foreground text-balance">
            {t("notfound_title")}
          </h1>
          <p className="text-lg text-text-3 text-pretty">{t("notfound_desc")}</p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Button asChild size="lg">
              <Link href="/">{t("notfound_home")}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/contacto">{t("notfound_help")}</Link>
            </Button>
          </div>
        </div>
      </section>
    </MarketingPage>
  )
}
