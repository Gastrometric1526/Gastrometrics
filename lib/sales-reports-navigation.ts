import { useFeatureAccess } from "@/lib/plan-access"

type Access = boolean | null
export type SalesReportsPath = "/ventas" | "/estadisticas"

/** Unknown access is not permission. Wait for all grants before showing a lock. */
export function combineAccess(...features: Access[]): Access {
  return features.includes(true) ? true : features.includes(null) ? null : false
}

export function salesReportsEntry(sales: Access, reports: Access): SalesReportsPath {
  return reports === true && sales !== true ? "/estadisticas" : "/ventas"
}

export function salesReportsHref(path: SalesReportsPath, businessId?: string | null) {
  return !businessId || businessId === "main" ? path : `${path}?business=${encodeURIComponent(businessId)}`
}

export function isSalesReportsPath(path: string | null | undefined): path is SalesReportsPath {
  return path === "/ventas" || path === "/estadisticas"
}

export function useSalesReportsAccess() {
  const manual = useFeatureAccess("manual_sales")
  const finance = useFeatureAccess("stats_finance")
  const invoices = useFeatureAccess("invoices")
  const history = useFeatureAccess("sales_history")
  const reports = useFeatureAccess("stats_panorama")
  const sales = combineAccess(manual, finance, invoices, history)
  return { sales, reports, entry: salesReportsEntry(sales, reports), locked: sales === false && reports === false }
}
