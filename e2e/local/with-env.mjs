/**
 * Corre un comando con las llaves del Supabase local (.env.e2e.local, docs/357).
 *   node e2e/local/with-env.mjs npm run build
 * Se niega si las llaves no apuntan a esta computadora: nunca prueba contra producción.
 */

import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..", "..")
const envFile = path.join(root, ".env.e2e.local")
if (!fs.existsSync(envFile)) {
  console.error("Falta .env.e2e.local: corre primero `node e2e/local/setup-local.mjs`.")
  process.exit(1)
}
const env = { ...process.env }
for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
  if (!line || line.startsWith("#") || !line.includes("=")) continue
  env[line.slice(0, line.indexOf("="))] = line.slice(line.indexOf("=") + 1)
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(env.NEXT_PUBLIC_SUPABASE_URL || "")) {
  console.error(`NEXT_PUBLIC_SUPABASE_URL no es local (${env.NEXT_PUBLIC_SUPABASE_URL}): me detengo.`)
  process.exit(1)
}
const [cmd, ...args] = process.argv.slice(2)
const result = spawnSync(cmd, args, { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" })
process.exit(result.status ?? 1)
