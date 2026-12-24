"use client"

import Link from "next/link"
import { Lock } from "lucide-react"
import { GmSales, GmReports } from "@/components/icons/gm-icons"
import { useLanguage } from "@/contexts/language-context"
import { useActiveMembership } from "@/lib/plan-access"
import { salesReportsHref, useSalesReportsAccess, type SalesReportsPath } from "@/lib/sales-reports-navigation"
import { cn } from "@/lib/utils"

/** One workspace, two existing routes: operations and analysis. Keep deep links
 * and independent grants (including the report PDF's own export permission). */
export function SalesReportsNav({ active, businessId }: { active: SalesReportsPath; businessId: string }) {
  const { t } = useLanguage()
  const { sales, reports } = useSalesReportsAccess()
  const { active: restricted, member } = useActiveMembership()
  const options = [
    { href: "/ventas" as const, label: t("nav_ventas"), icon: GmSales, access: sales },
    { href: "/estadisticas" as const, label: t("nav_estadisticas"), icon: GmReports, access: reports },
  ].filter(item => !(restricted && member && item.access === false))
  return (
    <nav aria-label={t("nav_sales_reports")} data-testid="sales-reports-nav"
      className={cn("grid gap-1 rounded-xl border border-border bg-muted/40 p-1 sm:w-fit sm:min-w-[280px]", options.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
      {options.map(({ href, label, icon: Icon, access }) => (
        <Link key={href} href={salesReportsHref(href, businessId)} aria-current={active === href ? "page" : undefined}
          className={cn("flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium break-words transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
            active === href ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:bg-card hover:text-foreground")}>
          <Icon className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{label}</span>
          {access === false && <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />}
        </Link>
      ))}
    </nav>
  )
}
