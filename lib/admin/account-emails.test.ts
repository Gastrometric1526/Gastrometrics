import { describe, expect, it } from "vitest"
import { mergeAccountEmails } from "./account-emails"

describe("mergeAccountEmails (Radiografía, docs/396)", () => {
  const app = [
    { kind: "activation", type: "first_recipe_reminder", at: "2026-12-05T15:00:00.000Z" },
    { kind: "reengagement", type: "we_miss_you", at: "2026-12-09T15:00:30.000Z" },
  ]
  const provider = [
    { subject: "Tu primera receta te espera", at: "2026-12-05T15:00:04.000Z", status: "opened" },
    { subject: "Te extrañamos", at: "2026-12-09T15:01:00.000Z", status: "bounced" },
    { subject: "Confirma tu correo", at: "2026-12-01T10:00:00.000Z", status: "delivered" },
  ]

  it("une cada correo de la app con su envío del proveedor (asunto y estado) y suma los avisos de cuenta", () => {
    const rows = mergeAccountEmails(app, provider, [])
    expect(rows.map((r) => [r.kind, r.type, r.subject, r.status])).toEqual([
      ["reengagement", "we_miss_you", "Te extrañamos", "bounced"],
      ["activation", "first_recipe_reminder", "Tu primera receta te espera", "opened"],
      ["account", null, "Confirma tu correo", "delivered"],
    ])
  })

  it("marca «tocó» con un clic de la misma campaña después del envío, no antes", () => {
    const rows = mergeAccountEmails(app, [], [
      { campaign: "first_recipe_reminder", at: "2026-12-06T09:00:00.000Z" },
      { campaign: "we_miss_you", at: "2026-12-08T09:00:00.000Z" },
    ])
    expect(rows.find((r) => r.type === "first_recipe_reminder")?.clicked).toBe(true)
    expect(rows.find((r) => r.type === "we_miss_you")?.clicked).toBe(false)
  })

  it("un envío del proveedor lejos en el tiempo no se une: queda como aviso de cuenta", () => {
    const rows = mergeAccountEmails([app[0]], [{ subject: "Otro", at: "2026-12-05T16:00:00.000Z", status: "delivered" }], [])
    expect(rows.find((r) => r.type === "first_recipe_reminder")?.subject).toBeNull()
    expect(rows.some((r) => r.kind === "account" && r.subject === "Otro")).toBe(true)
  })

  it("el estado «clicked» del proveedor también cuenta como tocó", () => {
    const rows = mergeAccountEmails([], [{ subject: "Pago confirmado", at: "2026-12-05T16:00:00.000Z", status: "clicked" }], [])
    expect(rows[0].clicked).toBe(true)
  })
})
