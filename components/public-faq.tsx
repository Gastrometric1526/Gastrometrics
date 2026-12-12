"use client"

import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { PUBLIC_H2 } from "@/components/marketing-ui"
import { getLocalizedPlans } from "@/lib/plans"
import { useLanguage } from "@/contexts/language-context"

export type FaqGroup = "general" | "functions" | "plans" | "usability"

/**
 * Preguntas frecuentes del sitio (antes en la portada; docs/402 las movió): las de planes y
 * cobros van en /planes y las generales, de funciones y de uso en /contacto. Mismos textos.
 */
export function PublicFaq({ groups }: { groups: FaqGroup[] }) {
  const { t, language } = useLanguage()
  const plans = getLocalizedPlans(language)
  const show = (g: FaqGroup) => groups.includes(g)
  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-24 space-y-10">
      <h2 className={`${PUBLIC_H2} text-foreground text-center`}>{t("landing_faq_title")}</h2>

      <div className={"grid gap-8 max-w-6xl mx-auto " + (groups.length > 1 ? "md:grid-cols-2" : "max-w-3xl")}>
            {show("general") && (
              <Card className="border-hairline bg-card">
                <CardHeader>
                  <CardTitle className="text-xl text-foreground">{t("landing_faq_general_title")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <Accordion type="single" collapsible className="w-full">
                    <AccordionItem value="item-1" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q1")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a1")}</AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-2" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q2")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a2")}</AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-start" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q11")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a11")}</AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-req" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q3")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a3")}</AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </CardContent>
              </Card>
            )}

            {show("functions") && (
              <Card className="border-hairline bg-card">
                <CardHeader>
                  <CardTitle className="text-xl text-foreground">{t("landing_faq_functions_title")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <Accordion type="single" collapsible className="w-full">
                    <AccordionItem value="item-import" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q12")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a12")}</AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-3" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q4")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a4")}</AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-4" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q5")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a5")}</AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-pos" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q6")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a6")}</AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </CardContent>
              </Card>
            )}

            {show("plans") && (
              <Card className="border-hairline bg-card">
                <CardHeader>
                  <CardTitle className="text-xl text-foreground">{t("landing_faq_plans_title")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <Accordion type="single" collapsible className="w-full">
                    <AccordionItem value="item-5" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q7")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">
                        {t("landing_faq_a7_prefix").replace("{name}", plans[0].name).replace("{desc}", plans[0].description.toLowerCase())}
                      </AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-6" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q8")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">
                        <ul className="list-disc pl-4 space-y-1">
                          {plans.slice(1).map((plan) => (
                            <li key={plan.slug}>
                              {plan.name} ({plan.price}): {plan.description}
                            </li>
                          ))}
                        </ul>
                        <Link href="/planes" className="text-primary hover:underline text-sm mt-2 inline-block">
                          {t("landing_faq_a8_see_full")}
                        </Link>
                      </AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-referral" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q13")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a13")}</AccordionContent>
                    </AccordionItem>
                    {/* docs/224: qué pasa al terminar un período gratis (fundadoras, referidos). */}
                    <AccordionItem value="item-trial-end" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q14")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a14")}</AccordionContent>
                    </AccordionItem>
                    {/* docs/236–237: cambiar de plan y cancelar, con lo que se cobra y sin perder datos. */}
                    <AccordionItem value="item-change-cancel" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q15")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a15")}</AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </CardContent>
              </Card>
            )}

            {show("usability") && (
              <Card className="border-hairline bg-card">
                <CardHeader>
                  <CardTitle className="text-xl text-foreground">{t("landing_faq_usability_title")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <Accordion type="single" collapsible className="w-full">
                    <AccordionItem value="item-7" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q9")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">
                        {t("landing_faq_a9_before")}{" "}
                        <Link href="/politica-privacidad" className="text-primary hover:underline">
                          {t("privacidad_page_title")}
                        </Link>
                        .
                      </AccordionContent>
                    </AccordionItem>
                    <AccordionItem value="item-8" className="border-border">
                      <AccordionTrigger className="text-foreground hover:text-primary">{t("landing_faq_q10")}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{t("landing_faq_a10")}</AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </CardContent>
              </Card>
            )}
      </div>
    </section>
  )
}
