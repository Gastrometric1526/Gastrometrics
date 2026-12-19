import { expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"
import { buildImportLines, emptyTicket, ticketsToSave } from "@/lib/manual-sales"
import type { SalesImport } from "@/types/sales-import"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ language: "es", t: (key: string) => (translations.es as Record<string, string>)[key] ?? key }),
}))
// Con un hook de verdad dentro, como el original: sin él, la prueba no ve el fallo.
vi.mock("@/components/cost-gate", async () => {
  const { useState } = await import("react")
  return { useCanSeeCosts: () => useState(true)[0] }
})

import { TableSalesInsights } from "./table-sales-insights"

// docs/442: las ventas llegan después de pintar la pantalla (vacía primero). Reportes se caía
// al pasar de «sin cuentas» a «con cuentas» (un hook después del return).
it("muestra el canal propio con su comisión cuando llegan las ventas", () => {
  const ticket = {
    ...emptyTicket("a", { channel: "own_app", channelName: "App de pedidos", commissionPercent: 30 }),
    items: [{ id: "1", sourceType: "recipe" as const, refId: "pollo", name: "Pollo", quantity: 1, unitPrice: 410, unitCost: 33 }],
  }
  const sale = { id: "d", source: "manual", fileName: "", importedAt: "2026-12-20T18:00:00.000Z", lines: buildImportLines([ticket], "2026-12-20"), tickets: ticketsToSave([ticket]) } as unknown as SalesImport
  const el = document.body.appendChild(document.createElement("div"))
  const root = createRoot(el)
  act(() => root.render(<TableSalesInsights imports={[]} />))
  expect(el.textContent).toBe("")
  act(() => root.render(<TableSalesInsights imports={[sale]} />))
  expect(el.textContent).toContain("App de pedidos")
  // 410 × 30 % = 123; quedan 287.
  expect(el.textContent).toContain("123.00")
  expect(el.textContent).toContain("287.00")
  act(() => root.unmount())
})
