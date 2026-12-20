import { describe, expect, it } from "vitest"
import { dueCrm, parseCrmInput, type CrmEntry } from "./crm"

const ID = "11111111-2222-4333-8444-555555555555"

describe("seguimiento de cuentas", () => {
  it("acepta lo correcto y limpia la nota", () => {
    expect(parseCrmInput({ accountId: ID, stage: "contacted", notes: "  Le escribí  ", nextAt: "2026-12-22" })).toEqual({ accountId: ID, stage: "contacted", notes: "Le escribí", nextAt: "2026-12-22" })
    expect(parseCrmInput({ accountId: ID, stage: "new", nextAt: "" })?.nextAt).toBeNull()
  })
  it("rechaza id, etapa, fecha o nota inválidos", () => {
    expect(parseCrmInput(null)).toBeNull()
    expect(parseCrmInput({ accountId: "x", stage: "new" })).toBeNull()
    expect(parseCrmInput({ accountId: ID, stage: "otra" })).toBeNull()
    expect(parseCrmInput({ accountId: ID, stage: "new", nextAt: "22/12/2026" })).toBeNull()
    expect(parseCrmInput({ accountId: ID, stage: "new", notes: "a".repeat(4001) })).toBeNull()
  })
  it("pendientes: hoy o atrasados, sin los cerrados", () => {
    const e = (accountId: string, nextAt: string | null, stage: CrmEntry["stage"] = "contacted"): CrmEntry => ({ accountId, nextAt, stage, notes: "", updatedBy: null, updatedAt: "" })
    expect(dueCrm([e("hoy", "2026-12-20"), e("ayer", "2026-12-19"), e("luego", "2026-12-21"), e("sin", null), e("pago", "2026-12-01", "paid")], "2026-12-20").map((x) => x.accountId)).toEqual(["ayer", "hoy"])
  })
})
