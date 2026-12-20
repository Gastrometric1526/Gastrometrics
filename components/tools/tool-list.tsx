"use client"

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { FREE_TOOLS, type ToolKey } from "@/lib/free-tools"

/** Tarjetas de las herramientas gratis (portada, /herramientas y al pie de cada una). */
export function ToolList({ except, compact = false }: { except?: ToolKey; /** En el celular, dos columnas y solo el nombre. */ compact?: boolean }) {
  const { t } = useLanguage()
  return (
    <ul className={"grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 " + (compact ? "grid-cols-2 gap-3" : "gap-4")}>
      {FREE_TOOLS.filter((tool) => tool.key !== except).map((tool) => (
        <li key={tool.key}>
          <Link href={tool.href} className="group flex h-full flex-col gap-2 rounded-xl border border-hairline bg-card p-4 sm:p-5 hover:border-primary/40 transition-colors">
            <span className="font-semibold text-foreground group-hover:text-primary">{t(`tool_${tool.key}_title`)}</span>
            <span className={"flex-1 text-sm text-text-3 " + (compact ? "hidden sm:block" : "")}>{t(`tool_${tool.key}_desc`)}</span>
            <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-primary">
              {t("tools_open")} <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
