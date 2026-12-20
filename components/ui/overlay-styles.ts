/**
 * Estilo único de ventanas, avisos y paneles (pedido del dueño, docs/457: «todos los pop ups,
 * menús… mantengan una coherencia y mismo estilo en botones, spacing y todo», minimalistas).
 * Dialog, AlertDialog y Sheet toman de aquí su fondo, relleno, encabezado, título, texto y pie;
 * una ventana nueva no repite estas clases ni las cambia con `className` (lo revisa
 * `overlay-styles.test.ts`).
 *
 * Regla del pie: los botones van a la derecha en pantallas grandes (secundario a la izquierda del
 * principal) y apilados en el celular con el principal arriba, todos a lo ancho y del mismo alto.
 */
export const OVERLAY_BACKDROP =
  "fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
export const OVERLAY_SURFACE = "border border-border bg-card text-card-foreground shadow-overlay"
export const OVERLAY_PADDING = "p-5 sm:p-6"
export const OVERLAY_GAP = "gap-4"
export const OVERLAY_HEADER = "flex flex-col gap-1.5 pr-8 text-left"
export const OVERLAY_TITLE = "text-lg font-semibold leading-snug tracking-tight text-foreground"
export const OVERLAY_DESCRIPTION = "text-sm leading-relaxed text-muted-foreground"
export const OVERLAY_FOOTER = "flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto"
