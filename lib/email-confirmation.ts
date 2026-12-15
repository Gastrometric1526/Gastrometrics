/**
 * Solo se usa la cuenta con el correo confirmado (pedido del dueño, docs/421; regla de docs/201).
 * No depende del ajuste «Confirm email» de Supabase: aunque Supabase deje entrar, la app cierra
 * la sesión de una cuenta sin confirmar y pide confirmar desde el correo.
 */
export interface ConfirmableUser {
  email_confirmed_at?: string | null
  confirmed_at?: string | null
  app_metadata?: { provider?: string } | Record<string, unknown>
}

export function isEmailConfirmed(user: ConfirmableUser | null | undefined): boolean {
  if (!user) return false
  return Boolean(user.email_confirmed_at || user.confirmed_at)
}
