/**
 * Documento de referencia completo en /admin (pedido del dueño, docs/364): el dueño siempre puede
 * descargar la última versión. Vive en un espacio PRIVADO de Supabase Storage: tiene correos
 * personales e información interna, nunca va al sitio ni al repositorio público. Puro (pruebas en
 * reference-doc.test.ts); la ruta es app/api/admin/reference-doc/route.ts.
 */

export const REFERENCE_BUCKET = "admin-private"
export const REFERENCE_FILE = "referencia/referencia-completa.pdf"
export const REFERENCE_META = "referencia/meta.json"
/** Tope del archivo (el plan gratis de Supabase deja hasta 50 MB por archivo). */
export const REFERENCE_MAX_BYTES = 50 * 1024 * 1024

export interface ReferenceMeta {
  /** Nombre del archivo subido, p. ej. «GastroMetrics-referencia-2026-11-28-hasta-364.pdf». */
  fileName: string
  sizeBytes: number
  uploadedAt: string
  /** Último documento de sesión que cubre (sale del nombre: «…-hasta-364.pdf»). */
  lastDoc: number | null
  uploadedBy: string | null
}

/** «…-hasta-364.pdf» → 364. */
export function lastDocFromFileName(name: string): number | null {
  const m = name.match(/hasta[-_ ]?(?:docs[-_/]?)?(\d{2,4})/i)
  return m ? Number(m[1]) : null
}

/** Revisa lo que manda el navegador antes de guardarlo como metadatos. */
export function sanitizeMeta(input: unknown, uploadedBy: string | null, now: Date): ReferenceMeta | null {
  if (!input || typeof input !== "object") return null
  const raw = input as Record<string, unknown>
  const fileName = typeof raw.fileName === "string" ? raw.fileName.replace(/[^\w.\- ]/g, "").slice(0, 120) : ""
  const sizeBytes = Number(raw.sizeBytes)
  if (!fileName.toLowerCase().endsWith(".pdf")) return null
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > REFERENCE_MAX_BYTES) return null
  return { fileName, sizeBytes: Math.round(sizeBytes), uploadedAt: now.toISOString(), lastDoc: lastDocFromFileName(fileName), uploadedBy }
}

/** Nombre con el que se descarga: el que tenía al subirlo, o uno con la fecha. */
export function downloadName(meta: ReferenceMeta | null): string {
  return meta?.fileName || "GastroMetrics-referencia-completa.pdf"
}
