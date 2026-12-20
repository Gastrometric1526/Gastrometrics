"use client"

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { FREE_TOOLS, type ToolKey } from "@/lib/free-tools"

/** Tarjetas de las herramientas gratis (portada, /herramientas y al pie de cada una). */
export function ToolList({ except }: { except?: ToolKey }) {
  const { t } = useLanguage()
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {FREE_TOOLS.filter((tool) => tool.key !== except).map((tool) => (
        <li key={tool.key}>
          <Link href={tool.href} className="group flex h-full flex-col gap-2 rounded-xl border border-hairline bg-card p-5 hover:border-primary/40 transition-colors">
            <span className="font-semibold text-foreground group-hover:text-primary">{t(`tool_${tool.key}_title`)}</span>
            <span className="flex-1 text-sm text-text-3">{t(`tool_${tool.key}_desc`)}</span>
            <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
              {t("tools_open")} <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
