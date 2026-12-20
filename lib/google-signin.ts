/**
 * Entrar con Google (docs/253, docs/254). El botón solo aparece con
 * `NEXT_PUBLIC_GOOGLE_SIGNIN=on`, después de que el dueño cree el cliente OAuth en Google
 * Cloud y active el proveedor Google en Supabase (todo gratis).
 */

export function googleSignInEnabled(): boolean {
  return process.env.NEXT_PUBLIC_GOOGLE_SIGNIN === "on"
}

/** Rutas que se pueden ver sin completar el perfil. */
const OPEN_PATHS = ["/completar-perfil", "/terminos-de-uso", "/politica-privacidad", "/aviso-de-responsabilidad", "/auth/"]

interface SessionUserLike {
  app_metadata?: Record<string, unknown> | null
  user_metadata?: Record<string, unknown> | null
}

/** Proveedores con los que entra la cuenta («email», «google»…). */
export function authProviders(user: SessionUserLike | null | undefined): string[] {
  const meta = user?.app_metadata || {}
  const list = Array.isArray(meta.providers) ? (meta.providers as unknown[]).map(String) : []
  if (typeof meta.provider === "string" && !list.includes(meta.provider)) list.push(meta.provider)
  return list
}

/**
 * Una cuenta que entró con Google y nunca aceptó los Términos tiene que completar su perfil
 * (país, moneda y aceptación) antes de usar la app. Desde docs/452 también las de correo creadas
 * con el registro corto (`profile_pending`), que ya aceptaron los Términos pero todavía no
 * dijeron su país. Las cuentas anteriores y los invitados de un equipo no pasan por aquí. Puro.
 */
export function needsProfileCompletion(
  user: SessionUserLike | null | undefined,
  profile: { termsVersion?: string | null; nationality?: string | null } | null | undefined,
  pathname: string,
): boolean {
  if (!user || !profile) return false
  if (!shortSignupPending(user, profile)) {
    if (profile.termsVersion) return false
    if (!authProviders(user).includes("google")) return false
  }
  return !OPEN_PATHS.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`))
}

/** Cuenta del registro corto (docs/452) a la que todavía le falta su país. Puro. */
export function shortSignupPending(
  user: SessionUserLike | null | undefined,
  profile: { nationality?: string | null } | null | undefined,
): boolean {
  return Boolean(user?.user_metadata?.profile_pending === true && profile && !profile.nationality)
}

/** Adónde volver después del retorno de Google: solo rutas internas. Puro. */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/dashboard"
  // docs/312: el navegador quita tabuladores y saltos de línea de una URL, así que «/\t/otro-sitio»
  // terminaba en «//otro-sitio». Cualquier carácter de control o espacio deja la ruta por defecto.
  if (/[\u0000- \u007f]/.test(raw)) return "/dashboard"
  return raw
}
