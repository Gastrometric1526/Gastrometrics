/** Optional actual baseline capture project. Never enters the regular public
 * test:e2e projects or contacts a production API. Start the disposable
 * local backend first with e2e/local/setup-local.mjs --reset. */
import path from "node:path"
import { defineConfig, devices } from "@playwright/test"

// manual/package.json is ESM; .cts keeps this suite compatible with the
// existing CommonJS Playwright fixtures and their app aliases on Node 22.
const ROOT = path.resolve(__dirname, "..")
export default defineConfig({
  tsconfig: path.join(ROOT, "tsconfig.json"),
  testDir: "./e2e",
  testMatch: "public-landing-baseline.spec.cts",
  outputDir: path.join(ROOT, "test-results", "landing-baseline-diagnostics"),
  timeout: 420_000,
  expect: { timeout: 20_000 },
  retries: 0,
  workers: 2,
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3100",
    locale: "es-HN",
    timezoneId: "America/Tegucigalpa",
    reducedMotion: "reduce",
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node e2e/local/with-env.mjs npx next start -p 3100",
    cwd: ROOT,
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
