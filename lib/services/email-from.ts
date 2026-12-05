/**
 * Remitente de todos los correos de la app (docs/377, punto K de la revisión del backend).
 * Antes, sin `FEEDBACK_NOTIFY_FROM`, cada envío caía en `onboarding@resend.dev`, el
 * remitente de prueba de Resend, que solo entrega a la casilla dueña de la cuenta de Resend.
 * Ahora cae en el dominio propio, ya verificado en Resend (docs/53).
 */
export const DEFAULT_EMAIL_FROM = "GastroMetrics <hola@gastrometrics.org>"

export function emailFrom(): string {
  return process.env.FEEDBACK_NOTIFY_FROM || DEFAULT_EMAIL_FROM
}
