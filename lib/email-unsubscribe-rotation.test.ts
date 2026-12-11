import { afterEach, describe, expect, it, vi } from "vitest"
import { buildUnsubscribeUrl, verifyUnsubscribeSignature } from "./email-unsubscribe"

// docs/390: al agregar UNSUBSCRIBE_SECRET en Vercel, los enlaces de baja ya enviados (firmados
// con CRON_SECRET) deben seguir funcionando.
const sigOf = (url: string) => new URL(url).searchParams.get("s")!

describe("enlace de baja al agregar UNSUBSCRIBE_SECRET", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("un enlace firmado antes con CRON_SECRET sigue valiendo", () => {
    vi.stubEnv("UNSUBSCRIBE_SECRET", "")
    vi.stubEnv("CRON_SECRET", "cron-viejo")
    const old = sigOf(buildUnsubscribeUrl("cuenta-1"))
    vi.stubEnv("UNSUBSCRIBE_SECRET", "nuevo")
    expect(verifyUnsubscribeSignature("cuenta-1", old)).toBe(true)
  })

  it("los enlaces nuevos salen con UNSUBSCRIBE_SECRET y una firma ajena no vale", () => {
    vi.stubEnv("CRON_SECRET", "cron-viejo")
    vi.stubEnv("UNSUBSCRIBE_SECRET", "nuevo")
    const fresh = sigOf(buildUnsubscribeUrl("cuenta-1"))
    vi.stubEnv("CRON_SECRET", "")
    expect(verifyUnsubscribeSignature("cuenta-1", fresh)).toBe(true)
    expect(verifyUnsubscribeSignature("cuenta-2", fresh)).toBe(false)
    expect(verifyUnsubscribeSignature("cuenta-1", "inventada")).toBe(false)
  })
})
