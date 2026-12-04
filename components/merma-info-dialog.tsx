"use client"

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { AlertTriangle, Info, Percent, Scale } from "lucide-react"
import { MermaDot } from "@/components/merma-level"
import { MERMA_CATEGORIES, getMermaLevel } from "@/lib/merma-categories"
import { getCategoryLabel, getMermaLevelLabel } from "@/lib/ingredient-labels"
import { useLanguage } from "@/contexts/language-context"

interface MermaInfoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function MermaInfoDialog({ open, onOpenChange }: MermaInfoDialogProps) {
  const { t, language } = useLanguage()

  const getTopMermaCategories = () => {
    return Object.entries(MERMA_CATEGORIES)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([category, percentage]) => ({ category, percentage }))
  }

  const getAllCategories = () => {
    return Object.entries(MERMA_CATEGORIES)
      .sort(([, a], [, b]) => b - a)
      .map(([category, percentage]) => ({ category, percentage }))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Info className="h-5 w-5 text-primary" />
            {t("merma_info_title")}
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="flex-1">
          {/* Identidad «Oficio de cocina» (docs/371): secciones con título y filete, sin cajas de color;
              el color de estado queda solo en el punto de cada nivel (components/merma-level.tsx). */}
          <div className="space-y-8 p-1 text-sm">
            <section className="space-y-2">
              <h3 className="text-base font-bold text-foreground">{t("merma_info_what_is_title")}</h3>
              <p className="text-muted-foreground">{t("merma_info_what_is_body")}</p>
              <ul className="ml-5 list-disc space-y-1 text-muted-foreground">
                <li>{t("merma_info_what_is_item1")}</li>
                <li>{t("merma_info_what_is_item2")}</li>
                <li>{t("merma_info_what_is_item3")}</li>
                <li>{t("merma_info_what_is_item4")}</li>
              </ul>
            </section>

            <section className="grid grid-cols-1 border-t-2 border-foreground md:grid-cols-2">
              <div className="space-y-2 border-b border-border py-4 md:border-b-0 md:border-r md:pr-6">
                <h4 className="flex items-center gap-2 font-bold text-foreground">
                  <Percent className="h-4 w-4 text-primary" />
                  {t("merma_info_global_title")}
                </h4>
                <p className="text-muted-foreground">{t("merma_info_global_body")}</p>
                <p className="font-semibold text-foreground">{t("merma_info_advantages_label")}</p>
                <ul className="ml-5 list-disc space-y-1 text-muted-foreground">
                  <li>{t("merma_info_global_advantage1")}</li>
                  <li>{t("merma_info_global_advantage2")}</li>
                  <li>{t("merma_info_global_advantage3")}</li>
                </ul>
              </div>
              <div className="space-y-2 py-4 md:pl-6">
                <h4 className="flex items-center gap-2 font-bold text-foreground">
                  <Scale className="h-4 w-4 text-primary" />
                  {t("merma_info_custom_title")}
                </h4>
                <p className="text-muted-foreground">{t("merma_info_custom_body")}</p>
                <p className="font-semibold text-foreground">{t("merma_info_options_label")}</p>
                <ul className="ml-5 list-disc space-y-1 text-muted-foreground">
                  <li>
                    <strong className="text-foreground">{t("merma_info_custom_percentage_label")}</strong> {t("merma_info_custom_percentage_desc")}
                  </li>
                  <li>
                    <strong className="text-foreground">{t("merma_info_custom_quantity_label")}</strong> {t("merma_info_custom_quantity_desc")}
                  </li>
                </ul>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-base font-bold text-foreground">{t("merma_info_levels_title")}</h3>
              <div className="grid grid-cols-2 border-t-2 border-foreground md:grid-cols-4">
                {([
                  ["Baja", 5, "0% - 10%"],
                  ["Media", 20, "11% - 25%"],
                  ["Alta", 30, "26% - 40%"],
                  ["Muy Alta", 50, "41%+"],
                ] as const).map(([level, sample, range]) => (
                  <div key={level} className="border-b border-border px-3 py-3 odd:border-r md:border-b-0 md:border-r md:first:pl-0 md:last:border-r-0">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <MermaDot percentage={sample} />
                      {getMermaLevelLabel(level, language)}
                    </div>
                    <div className="text-xs tabular-nums text-muted-foreground">{range}</div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
                <AlertTriangle className="h-4 w-4 text-warning" />
                {t("merma_info_top10_title")}
              </h3>
              <ol className="grid grid-cols-1 gap-x-6 border-t border-border md:grid-cols-2">
                {getTopMermaCategories().map(({ category, percentage }, index) => (
                  <li key={category} className="flex items-center justify-between gap-3 border-b border-border py-2">
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="w-5 shrink-0 text-right text-xs font-semibold tabular-nums text-muted-foreground">{index + 1}</span>
                      <span className="min-w-0 font-medium text-foreground">{getCategoryLabel(category, language)}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                        <MermaDot percentage={percentage} />
                        {percentage}%
                      </span>
                      <span className="w-16 text-xs text-muted-foreground">{getMermaLevelLabel(getMermaLevel(percentage), language)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="space-y-3">
              <h3 className="text-base font-bold text-foreground">{t("merma_info_all_categories_title")}</h3>
              <div className="overflow-x-auto">
                <table className="w-full border-t-2 border-foreground">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="py-2 pr-4 text-left text-xs font-medium text-muted-foreground">{t("merma_info_table_category")}</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">{t("merma_info_table_percentage")}</th>
                      <th className="py-2 pl-4 text-left text-xs font-medium text-muted-foreground">{t("merma_info_table_level")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {getAllCategories().map(({ category, percentage }) => (
                      <tr key={category} className="border-b border-border">
                        <td className="py-2 pr-4 text-foreground">{getCategoryLabel(category, language)}</td>
                        <td className="px-4 py-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                            <MermaDot percentage={percentage} />
                            {percentage}%
                          </span>
                        </td>
                        <td className="py-2 pl-4 text-xs text-muted-foreground">{getMermaLevelLabel(getMermaLevel(percentage), language)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-2 border-l-[3px] border-warning pl-4">
              <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
                <AlertTriangle className="h-4 w-4 text-warning" />
                {t("merma_info_sources_title")}
              </h3>
              <p className="text-muted-foreground">
                <strong className="text-foreground">{t("merma_info_sources_label")}</strong> {t("merma_info_sources_intro")}
              </p>
              <ul className="ml-5 list-disc space-y-1 text-muted-foreground">
                <li>
                  <strong className="text-foreground">{t("merma_info_source1_name")}</strong> - {t("merma_info_source1_desc")}
                </li>
                <li>{t("merma_info_source2")}</li>
                <li>{t("merma_info_source3")}</li>
                <li>{t("merma_info_source4")}</li>
              </ul>
              <p className="pt-2 font-semibold text-foreground">{t("merma_info_considerations_title")}</p>
              <ul className="ml-5 list-disc space-y-1 text-muted-foreground">
                <li>{t("merma_info_consideration1")}</li>
                <li>{t("merma_info_consideration2")}</li>
                <li>{t("merma_info_consideration3")}</li>
                <li>{t("merma_info_consideration4")}</li>
                <li>{t("merma_info_consideration5")}</li>
              </ul>
            </section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
