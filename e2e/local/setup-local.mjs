/**
 * Prepara el entorno de pruebas locales (docs/357). Lo llama `npm run test:local`.
 *
 * 1. Levanta Supabase local con Docker (`supabase start`) y aplica las migraciones de
 *    supabase/migrations (la primera vez descarga las imágenes: tarda varios minutos).
 * 2. Lee sus llaves (`supabase status`) y escribe .env.e2e.local (en .gitignore).
 * 3. Crea (o reinicia) la cuenta de prueba e2e@gastrometrics.test con el correo confirmado
 *    y el plan Chef Ejecutivo, para que se puedan probar todos los módulos. Su contraseña
 *    se genera al azar y queda solo en .env.e2e.local.
 *
 * Nunca toca producción: si las llaves no apuntan a 127.0.0.1/localhost, se detiene.
 */

import { execSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { createClient } from "@supabase/supabase-js"

const root = path.resolve(import.meta.dirname, "..", "..")
const envFile = path.join(root, ".env.e2e.local")
const run = (cmd) => execSync(cmd, { cwd: root, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" })

export const E2E_EMAIL = "e2e@gastrometrics.test"
export const E2E_SECOND_EMAIL = "e2e-equipo@gastrometrics.test"

function readStatus() {
  try {
    return JSON.parse(run("npx supabase status -o json"))
  } catch {
    return null
  }
}

console.log("[local] Levantando Supabase local (Docker)…")
let status = readStatus()
if (!status?.API_URL) {
  // Un contenedor que no arranca (p. ej. un puerto ocupado en la máquina de GitHub) deja el
  // arranque a medias: se apaga lo que quedó y se intenta una vez más (docs/395).
  try {
    run("npx supabase start")
  } catch (error) {
    console.log(`[local] Supabase no arrancó a la primera (${String(error).split("\n")[0]}); reintento…`)
    try {
      run("npx supabase stop --no-backup")
    } catch {}
    run("npx supabase start")
  }
  status = readStatus()
}
if (!status?.API_URL) throw new Error("Supabase local no arrancó. ¿Está abierto Docker Desktop?")

const url = status.API_URL
const anonKey = status.ANON_KEY
const serviceKey = status.SERVICE_ROLE_KEY
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) throw new Error(`Supabase no es local (${url}): me detengo.`)

// --reset: base vacía (vuelve a correr todas las migraciones). Cada corrida de pruebas empieza
// de cero: la app guarda borradores y datos por cuenta y no deben arrastrarse.
if (process.argv.includes("--reset")) {
  console.log("[local] Reiniciando la base local (migraciones desde cero)…")
  run("npx supabase db reset --local")
}

// Contraseñas: se conservan entre corridas si ya existen.
const previous = fs.existsSync(envFile) ? Object.fromEntries(fs.readFileSync(envFile, "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])) : {}
const password = previous.E2E_PASSWORD || `e2e-${randomBytes(12).toString("hex")}`
const secondPassword = previous.E2E_SECOND_PASSWORD || `e2e-${randomBytes(12).toString("hex")}`

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

// Versión vigente de los documentos legales: la cuenta de prueba ya los aceptó (si no, el
// aviso fijo de arriba tapa los botones al desplazarse).
const legalVersion = fs.readFileSync(path.join(root, "lib", "legal.ts"), "utf8").match(/CURRENT_LEGAL_VERSION\s*=\s*["']([^"']+)["']/)?.[1]

// La bienvenida antes del Dashboard (docs/404) ya vista: las pruebas entran directo al Dashboard.
const ONBOARDING_SEEN = { gm_onboarding: { status: "skipped", at: "2026-12-12T00:00:00.000Z" } }

async function ensureUser(email, pwd, fullName, plan) {
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  let user = list?.users.find((u) => u.email === email)
  if (user) {
    const { error } = await admin.auth.admin.updateUserById(user.id, { password: pwd, email_confirm: true, user_metadata: { ...(user.user_metadata || {}), ...ONBOARDING_SEEN } })
    if (error) throw error
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email, password: pwd, email_confirm: true, user_metadata: { full_name: fullName, ...ONBOARDING_SEEN } })
    if (error) throw error
    user = data.user
  }
  const { error: profileError } = await admin
    .from("profiles")
    .update({ full_name: fullName, preferred_language: "es", terms_version: legalVersion, terms_accepted_at: new Date().toISOString() })
    .eq("id", user.id)
  if (profileError) throw profileError
  const { error: planError } = await admin.from("account_plans").upsert({ account_id: user.id, plan_slug: plan, updated_at: new Date().toISOString() })
  if (planError) throw planError
  return user.id
}

const ownerId = await ensureUser(E2E_EMAIL, password, "Cocina de Prueba", "chef-ejecutivo")
const secondId = await ensureUser(E2E_SECOND_EMAIL, secondPassword, "Persona de Equipo", "foodie")

const env = {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
  SUPABASE_SERVICE_ROLE_KEY: serviceKey,
  NEXT_PUBLIC_SITE_URL: "http://localhost:3100",
  E2E_LOCAL: "1",
  E2E_EMAIL,
  E2E_PASSWORD: password,
  E2E_OWNER_ID: ownerId,
  E2E_SECOND_EMAIL,
  E2E_SECOND_PASSWORD: secondPassword,
  E2E_SECOND_ID: secondId,
}
fs.writeFileSync(envFile, `# Generado por e2e/local/setup-local.mjs (docs/357). Solo Supabase local. No subir.\n${Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n")}\n`)
console.log(`[local] Listo: ${url}, cuentas ${E2E_EMAIL} (Chef Ejecutivo) y ${E2E_SECOND_EMAIL} (Foodie). Llaves en .env.e2e.local.`)
