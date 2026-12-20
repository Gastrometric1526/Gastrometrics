import { describe, expect, it } from "vitest"
import { authProviders, needsProfileCompletion, safeNextPath, shortSignupPending } from "./google-signin"

describe("entrar con Google", () => {
  const google = { app_metadata: { provider: "google", providers: ["google"] } }
  const email = { app_metadata: { provider: "email", providers: ["email"] } }

  it("lee los proveedores de la cuenta", () => {
    expect(authProviders(google)).toEqual(["google"])
    expect(authProviders({ app_metadata: { provider: "email", providers: ["email", "google"] } })).toEqual(["email", "google"])
    expect(authProviders(null)).toEqual([])
  })

  it("pide completar el perfil solo a quien entró con Google sin aceptar los Términos", () => {
    expect(needsProfileCompletion(google, { termsVersion: null }, "/dashboard")).toBe(true)
    expect(needsProfileCompletion(google, { termsVersion: "1.7" }, "/dashboard")).toBe(false)
    // Cuentas viejas de correo sin versión: siguen con el aviso de documentos, no se bloquean.
    expect(needsProfileCompletion(email, { termsVersion: null }, "/dashboard")).toBe(false)
    expect(needsProfileCompletion(google, null, "/dashboard")).toBe(false)
  })

  it("deja ver el formulario y los documentos legales", () => {
    expect(needsProfileCompletion(google, { termsVersion: null }, "/completar-perfil")).toBe(false)
    expect(needsProfileCompletion(google, { termsVersion: null }, "/terminos-de-uso")).toBe(false)
    expect(needsProfileCompletion(google, { termsVersion: null }, "/politica-privacidad")).toBe(false)
    expect(needsProfileCompletion(google, { termsVersion: null }, "/auth/callback")).toBe(false)
    expect(needsProfileCompletion(google, { termsVersion: null }, "/completar-perfilx")).toBe(true)
  })

  it("solo vuelve a rutas internas", () => {
    expect(safeNextPath("/mi-plan")).toBe("/mi-plan")
    expect(safeNextPath("//evil.com")).toBe("/dashboard")
    expect(safeNextPath("https://evil.com")).toBe("/dashboard")
    expect(safeNextPath("/\\evil.com")).toBe("/dashboard")
    expect(safeNextPath(null)).toBe("/dashboard")
    // docs/312: el navegador quita tabuladores y saltos de línea («/\t/evil.com» → «//evil.com»).
    expect(safeNextPath("/\t/evil.com")).toBe("/dashboard")
    expect(safeNextPath("/\n/evil.com")).toBe("/dashboard")
    expect(safeNextPath("/ /evil.com")).toBe("/dashboard")
    expect(safeNextPath("/support?chat=1")).toBe("/support?chat=1")
  })
})

describe("registro corto (docs/452)", () => {
  const short = { app_metadata: { provider: "email" }, user_metadata: { profile_pending: true } }
  it("pide el perfil hasta que haya país", () => {
    expect(needsProfileCompletion(short, { termsVersion: "1.8", nationality: "" }, "/dashboard")).toBe(true)
    expect(needsProfileCompletion(short, { termsVersion: "1.8", nationality: "HN" }, "/dashboard")).toBe(false)
    expect(needsProfileCompletion(short, { termsVersion: "1.8", nationality: "" }, "/completar-perfil")).toBe(false)
  })
  it("una cuenta de antes o un invitado sin país no pasa por ahí", () => {
    const old = { app_metadata: { provider: "email" }, user_metadata: {} }
    expect(shortSignupPending(old, { nationality: "" })).toBe(false)
    expect(needsProfileCompletion(old, { termsVersion: "1.2", nationality: "" }, "/dashboard")).toBe(false)
  })
})
