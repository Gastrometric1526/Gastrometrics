/**
 * Pruebas de punta a punta en un navegador real.
 *
 * Sitio público y pantallas con sesión de solo lectura (docs/355):
 *   npm run test:e2e
 *   - e2e/public.spec.ts: sitio público, sin sesión ni llaves (también en GitHub).
 *   - e2e/app.spec.ts: pantallas con sesión, solo con E2E_EMAIL/E2E_PASSWORD; solo lee.
 *
 * Toda la app en localhost, contra un Supabase local de Docker (docs/357):
 *   npm run test:local
 *   - e2e/local/*.spec.ts: crean, cambian y borran datos de verdad, en orden, con la cuenta
 *     de prueba local. Nunca contra producción: solo corren si .env.e2e.local apunta a
 *     127.0.0.1 (lo crea e2e/local/setup-local.mjs).
 *
 * Los archivos se llaman *.spec.ts para que Vitest (que toma *.test.ts) no los corra.
 */

import fs from "node:fs"
import path from "node:path"
import { defineConfig, devices } from "@playwright/test"

const PORT = 3100
const baseURL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`
const localEnvFile = path.join(__dirname, ".env.e2e.local")
const hasLocal = fs.existsSync(localEnvFile) && /E2E_LOCAL=1/.test(fs.readFileSync(localEnvFile, "utf8"))
const captureScannerManuals = process.env.GM_CAPTURE_SCANNER_MANUALS === "1"
const interactionAudit = process.env.GM_INTERACTION_AUDIT === "1"
const hydrationDev = process.env.GM_HYDRATION_DEV === "1"
if(captureScannerManuals){
  const raw=fs.existsSync(localEnvFile)?fs.readFileSync(localEnvFile,"utf8"):""
  const local=(url:string|undefined)=>{try{const u=new URL(url||"");return u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==="/"}catch{return false}}
  const localBackend=raw.match(/^NEXT_PUBLIC_SUPABASE_URL=(.+)$/m)?.[1]?.trim()
  if(!hasLocal||!local(localBackend)||!local(baseURL)||process.env.E2E_BASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL!==localBackend||!/^E2E_EMAIL=e2e@gastrometrics\.test$/m.test(raw))throw Error("Scanner manual capture requires a disposable local Supabase and app")
}

const AUTH_FILE = path.join(__dirname, "e2e", ".auth", "local-owner.json")
// Un binario Chromium local autorizado permite reproducir las pruebas sin descargar otro. CI conserva el suyo.
const localChromium = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
const chromiumLaunch = localChromium ? { launchOptions: { executablePath: localChromium, args: ["--no-sandbox", "--disable-dev-shm-usage"] } } : {}

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // «github» deja cada prueba fallida como anotación de la corrida (se lee sin abrir el registro).
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "es-HN",
    timezoneId: "America/Tegucigalpa",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...((captureScannerManuals||interactionAudit||hydrationDev)?{serviceWorkers:"block" as const}:{}),
  },
  projects: [
    { name: "computadora", testIgnore: /local\//, use: { ...devices["Desktop Chrome"], ...chromiumLaunch, viewport: { width: 1280, height: 800 } } },
    { name: "celular", testIgnore: /local\//, use: { ...devices["Pixel 7"], ...chromiumLaunch, viewport: { width: 360, height: 780 } } },
    { name:"offline-webkit",testMatch:/offline\.spec\.ts$/,use:{...devices["iPhone 13"],locale:"es-HN"} },
    ...(hasLocal
      ? [
          { name: "local-sesion", testMatch: /local\/auth\.setup\.ts/, use: { ...devices["Desktop Chrome"], ...chromiumLaunch } },
          {
            name: "local",
            testMatch: /local\/.*\.spec\.ts/,
            testIgnore: [/23-scanner-manual-captures\.spec\.ts/, /35-settings-support-recovery\.spec\.ts/, ...(interactionAudit ? [] : [/24-interaction-audit\.spec\.ts/]), ...(hydrationDev ? [] : [/29-hydration-navigations\.spec\.ts/])],
            dependencies: ["local-sesion"],
            fullyParallel: false,
            timeout: 90_000,
            use: { ...devices["Desktop Chrome"], ...chromiumLaunch, viewport: { width: 1280, height: 900 }, storageState: AUTH_FILE, contextOptions: { reducedMotion: "reduce" as const } },
          },
          ...(captureScannerManuals ? [{
            name: "local-manual-captures",
            testMatch: /local\/23-scanner-manual-captures\.spec\.ts/,
            dependencies: ["local-sesion"],
            fullyParallel: false,
            timeout: 180_000,
            use: { ...devices["Desktop Chrome"], ...chromiumLaunch, viewport: { width:1280,height:900 }, storageState: AUTH_FILE, contextOptions: { reducedMotion:"reduce" as const } },
          }] : []),
        ]
      : []),
  ],
  // Solo un proyecto local a la vez (comparten la misma base).
  workers: process.env.E2E_LOCAL ? 1 : undefined,
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: process.env.E2E_LOCAL ? `node e2e/local/with-env.mjs npx next ${hydrationDev ? "dev --webpack" : "start"} -p ${PORT}` : `npm run start -- -p ${PORT}`,
        url: baseURL,
        reuseExistingServer: !captureScannerManuals && !interactionAudit && !hydrationDev && !process.env.CI,
        timeout: 120_000,
        ...(hydrationDev ? { stdout: "pipe" as const, stderr: "pipe" as const } : {}),
      },
})
