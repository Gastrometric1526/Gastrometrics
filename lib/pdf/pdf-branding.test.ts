import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  plan: "foodie",
  business: { id: "b1", ownerId: "owner", pdfBranding: { name: "Restaurant", footer: "Custom footer", fiscal: { taxId: "123" } } },
  preview: null as null | { ownerId: string; scope: string },
  memberships: [] as Array<{ ownerId: string; scope: string; ownerTeamActive: boolean; ownerPlanSlug: string; ownerSeatLost?: boolean }>,
  updateBusiness: vi.fn(async (_id: string, _value: unknown) => true),
  updateUser: vi.fn(async (_value: unknown) => ({ error: null })),
}))
vi.mock("@/lib/storage/businesses", () => ({
  getBusinessById: (id: string) => id === mocks.business.id ? mocks.business : null,
  updateBusiness: mocks.updateBusiness,
}))
vi.mock("@/lib/plan-access", () => ({
  getCurrentPlanSlug: () => mocks.plan,
  hasActiveMembership: () => Boolean(mocks.preview || mocks.memberships.length),
}))
vi.mock("@/lib/storage/team-preview", () => ({ getActivePreviewMember: () => mocks.preview }))
vi.mock("@/lib/storage/team", () => ({ getMyMemberships: () => mocks.memberships }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: () => ({ auth: { updateUser: mocks.updateUser } }) }))

import { canEditPdfBranding, isWhiteLabelPdf, pdfClientFooter, pdfFooterPrefix, pdfHeaderName, savePdfBranding, setMainPdfBranding, setPdfBrandingPlanReady } from "./pdf-branding"

function login(id: string) {
  setMainPdfBranding({ name: id + " main", footer: id + " footer" }, id)
  setPdfBrandingPlanReady(id)
}

beforeEach(() => {
  mocks.plan = "foodie"
  mocks.preview = null
  mocks.memberships = []
  vi.clearAllMocks()
  login("owner")
})

describe("marca de PDF por plan y propietario", () => {
  it.each(["foodie", "home-cook", "chef-de-partie"])("%s conserva GastroMetrics aun con marca antes guardada", (plan) => {
    mocks.plan = plan
    expect(isWhiteLabelPdf("b1")).toBe(false)
    expect(pdfFooterPrefix("b1")).toBe("GastroMetrics | ")
    expect(pdfClientFooter("b1", "Business")).toContain("GastroMetrics")
    expect(pdfHeaderName("b1", "Business")).toBe("Business")
    expect(canEditPdfBranding()).toBe(false)
    expect(canEditPdfBranding("b1")).toBe(false)
  })
  it.each(["sous-chef", "chef-ejecutivo"])("%s usa marca de negocio, con o sin datos personalizados", (plan) => {
    mocks.plan = plan
    expect(canEditPdfBranding("b1")).toBe(true)
    expect(pdfHeaderName("b1", "Display name")).toBe("Restaurant")
    expect(pdfFooterPrefix("b1")).toBe("Custom footer | ")
    expect(isWhiteLabelPdf()).toBe(true)
    expect(pdfHeaderName()).toBe("owner main")
    expect(isWhiteLabelPdf("unknown")).toBe(false)
  })
  it("un cambio de cuenta no hereda plan ni marca", () => {
    mocks.plan = "chef-ejecutivo"
    setMainPdfBranding({ name: "other main" }, "other")
    expect(isWhiteLabelPdf()).toBe(false)
    expect(isWhiteLabelPdf("b1")).toBe(false)
    login("other")
    mocks.plan = "foodie"
    expect(isWhiteLabelPdf()).toBe(false)
    expect(pdfFooterPrefix()).toBe("GastroMetrics | ")
  })
  it("miembro usa el plan real del dueño para ese negocio, no su propio plan ni un nombre guardado", async () => {
    login("staff")
    mocks.memberships = [{ ownerId: "owner", scope: "b1", ownerTeamActive: true, ownerPlanSlug: "sous-chef" }]
    expect(isWhiteLabelPdf("b1")).toBe(true)
    expect(canEditPdfBranding("b1")).toBe(false)
    expect(await savePdfBranding("b1", { name: "change" })).toBe(false)
    expect(mocks.updateBusiness).not.toHaveBeenCalled()
    mocks.memberships[0].ownerPlanSlug = "chef-de-partie"
    mocks.plan = "chef-ejecutivo"
    expect(isWhiteLabelPdf("b1")).toBe(false)
    mocks.memberships[0].ownerPlanSlug = "chef-ejecutivo"
    mocks.memberships[0].scope = "b2"
    expect(isWhiteLabelPdf("b1")).toBe(false)
    mocks.memberships[0].scope = "b1"
    mocks.memberships[0].ownerSeatLost = true
    expect(isWhiteLabelPdf("b1")).toBe(false)
  })
  it("vista previa hereda plan del dueño sin poder editar", () => {
    mocks.plan = "sous-chef"
    mocks.preview = { ownerId: "owner", scope: "b1" }
    expect(isWhiteLabelPdf("b1")).toBe(true)
    expect(canEditPdfBranding("b1")).toBe(false)
    expect(isWhiteLabelPdf()).toBe(false)
  })
  it("plan inferior puede guardar datos fiscales, preserva marca previa sin permitir editarla", async () => {
    expect(await savePdfBranding("b1", { name: "unauthorized", fiscal: { taxId: "456" } })).toBe(true)
    expect(mocks.updateBusiness).toHaveBeenCalledWith("b1", { pdfBranding: { name: "Restaurant", footer: "Custom footer", fiscal: { taxId: "456" } } })
    expect(await savePdfBranding("main", { name: "stale" }, "other")).toBe(false)
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })
})
