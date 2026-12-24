import { describe, expect, it } from "vitest"
import { refundSummary } from "./refunds"

// docs/457: el impacto de las devoluciones sobre los ingresos reales.
describe("resumen de devoluciones", () => {
  it("suma lo devuelto y lo acreditado, y cuenta las pendientes", () => {
    const s = refundSummary([
      { status: "pending", amount_cents: 3500, refunded_cents: 0, credit_cents: 0 },
      { status: "refunded_full", amount_cents: 35000, refunded_cents: 35000, credit_cents: 0 },
      { status: "refunded_partial", amount_cents: 7000, refunded_cents: 2000, credit_cents: 0 },
      { status: "credited", amount_cents: 1500, refunded_cents: 0, credit_cents: 1500 },
      { status: "rejected", amount_cents: 1500, refunded_cents: 0, credit_cents: 0 },
    ])
    expect(s).toEqual({ pending: 1, pendingCents: 3500, refundedCents: 37000, creditedCents: 1500, resolved: 4 })
  })
  it("sin solicitudes, todo en cero", () => {
    expect(refundSummary([])).toEqual({ pending: 0, pendingCents: 0, refundedCents: 0, creditedCents: 0, resolved: 0 })
  })
  it("unknown legacy status is not reported as resolved or money moved", () => {
    expect(refundSummary([{ status: "legacy-approved", amount_cents: 500, refunded_cents: 500, credit_cents: 100 }])).toEqual({ pending: 0, pendingCents: 0, refundedCents: 0, creditedCents: 0, resolved: 0 })
  })

})
