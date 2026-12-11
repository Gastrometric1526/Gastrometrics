/**
 * Correos con problema (rebote, fallo, queja…) que piden atención en /admin → Salud (docs/390).
 * Solo los de los últimos 7 días: un rebote viejo ya está atendido (Resend deja de escribir a
 * esa dirección) y antes dejaba el aviso encendido durante semanas. Los viejos se siguen
 * listando en el detalle.
 */
export const EMAIL_PROBLEM_WINDOW_DAYS = 7

export function emailProblemsNeedAttention(problems: { at: string }[], now: number = Date.now()): boolean {
  const since = now - EMAIL_PROBLEM_WINDOW_DAYS * 86_400_000
  return problems.some((p) => Date.parse(p.at) >= since)
}
