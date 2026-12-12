import { describe, expect, it } from "vitest"
import { URL_IMPORT_MONTHLY_LIMIT, quotaMonth, urlImportLimitFor, nextMonthStart } from "./url-import-quota"

describe("cuota mensual de importar por enlace (docs/398)", () => {
  it("topes aprobados por el dueño: 3 / 5 / 10 / sin límite / sin límite", () => {
    expect(URL_IMPORT_MONTHLY_LIMIT).toEqual({ foodie: 3, "home-cook": 5, "chef-de-partie": 10, "sous-chef": null, "chef-ejecutivo": null })
    expect(urlImportLimitFor("foodie")).toBe(3)
    expect(urlImportLimitFor("chef-ejecutivo")).toBeNull()
  })

  it("un plan desconocido cuenta como Foodie", () => {
    expect(urlImportLimitFor("plan-raro")).toBe(3)
    expect(urlImportLimitFor(null)).toBe(3)
  })

  it("mes calendario en UTC", () => {
    expect(quotaMonth(new Date("2026-12-31T23:59:59.000Z"))).toBe("2026-12")
    expect(quotaMonth(new Date("2027-01-01T00:00:00.000Z"))).toBe("2027-01")
    expect(nextMonthStart(new Date("2026-12-15T10:00:00.000Z"))).toBe("2027-01-01T00:00:00.000Z")
  })
})
