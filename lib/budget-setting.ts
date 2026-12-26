"use client"

/**
 * Dónde se guarda el presupuesto del mes (docs/322), con el mismo criterio que la valoración
 * del inventario (lib/inventory-valuation-setting.ts):
 * - un negocio: en el negocio (`Business.budget`);
 * - el espacio principal: en los metadatos de la cuenta (`budget_main`).
 */

import { useCallback, useEffect, useState } from "react"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { getBusinessById, updateBusiness, useAllBusinesses } from "@/lib/storage/businesses"
import { isMonthlyBudget, type MonthlyBudget } from "@/lib/forecast"

const MAIN_KEY = "budget_main"
const EVENT = "gm:budget-changed"

export function budgetFor(businessId: string | null | undefined, userMetadata?: Record<string, unknown>): MonthlyBudget | null {
  const v = !businessId || businessId === "main" ? userMetadata?.[MAIN_KEY] : getBusinessById(businessId)?.budget
  return isMonthlyBudget(v) ? v : null
}

export async function saveBudget(businessId: string | null | undefined, budget: MonthlyBudget): Promise<boolean> {
  const ok =
    !businessId || businessId === "main"
      ? !(await getSupabaseBrowserClient().auth.updateUser({ data: { [MAIN_KEY]: budget } })).error
      : await updateBusiness(businessId, { budget })
  if (ok && typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: { businessId: businessId || "main", budget } }))
  return ok
}

export function useBudget(businessId: string | null | undefined, userMetadata?: Record<string, unknown>): [MonthlyBudget | null, (b: MonthlyBudget) => Promise<boolean>] {
  const isMain = !businessId || businessId === "main"
  // Named businesses arrive asynchronously. Subscribe to the accepted cache rather
  // than freezing its initial empty snapshot when the user enters Planning.
  const businesses = useAllBusinesses(!isMain)
  const named = businesses.find(b => b.id === businessId)?.budget
  const [mainBudget, setMainBudget] = useState<MonthlyBudget | null>(() => budgetFor("main", userMetadata))
  useEffect(() => {
    setMainBudget(budgetFor("main", userMetadata))
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ businessId: string; budget: MonthlyBudget }>).detail
      if (d.businessId === "main") setMainBudget(d.budget)
    }
    window.addEventListener(EVENT, onChange)
    return () => window.removeEventListener(EVENT, onChange)
  }, [userMetadata])
  const save = useCallback(
    // The accepted update reaches the business cache / main event only after the
    // server confirms. Do not present rejected edits as the current budget.
    (b: MonthlyBudget) => saveBudget(businessId, b),
    [businessId],
  )
  return [isMain ? mainBudget : isMonthlyBudget(named) ? named : null, save]
}
