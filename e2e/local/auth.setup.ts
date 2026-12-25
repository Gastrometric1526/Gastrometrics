/** Entra una vez con la cuenta de prueba local y guarda la sesión para las demás pruebas (docs/357). */

import fs from "node:fs"
import path from "node:path"
import { test as setup, expect } from "@playwright/test"
import { AUTH_FILE, localEnv, quietOverlays, signIn, restrictCaptureNetwork } from "./fixtures"

setup("entrar con la cuenta de prueba local", async ({ page, context }) => {
  if (process.env.GM_HYDRATION_DEV === "1") setup.setTimeout(120000)
  const env = localEnv()
  if(process.env.GM_CAPTURE_SCANNER_MANUALS==="1")await restrictCaptureNetwork(context)
  await quietOverlays(context, env.E2E_OWNER_ID)
  await signIn(page, env.E2E_EMAIL, env.E2E_PASSWORD)
  if (process.env.GM_HYDRATION_DEV === "1") {
    // Dev compiles the first protected page after login; wait for its actual
    // authenticated shell before persisting a reusable browser session.
    await expect(page.locator('[data-tour="sidebar"]')).toBeAttached({timeout:60000})
  }
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true })
  await context.storageState({ path: AUTH_FILE })
})
