import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/admin-auth", () => ({
  hasAdminSession: async () => false,
  safeEqual: (a: string, b: string) => a === b,
}))

import { isAuthorizedCronRequest } from "./cron-auth"

const req = (headers: Record<string, string>) => new Request("https://x/api/cron/keep-alive", { headers })

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("acceso a las tareas programadas (docs/387)", () => {
  it("en producción sin CRON_SECRET no pasa nadie: el user-agent «vercel-cron» se puede imitar", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("CRON_SECRET", "")
    expect(await isAuthorizedCronRequest(req({ "user-agent": "vercel-cron/1.0" }))).toBe(false)
  })
  it("con CRON_SECRET pasa solo quien manda el secreto", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("CRON_SECRET", "s3")
    expect(await isAuthorizedCronRequest(req({ authorization: "Bearer s3" }))).toBe(true)
    expect(await isAuthorizedCronRequest(req({ authorization: "Bearer no", "user-agent": "vercel-cron/1.0" }))).toBe(false)
  })
})
