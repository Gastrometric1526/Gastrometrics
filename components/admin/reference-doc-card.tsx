"use client"

/**
 * /admin → Sistema → Herramientas: «Documento de referencia» (pedido del dueño, docs/364). Solo el
 * dueño descarga la última versión del documento completo o sube una nueva (la genera Claude al
 * terminar cada sesión, desde Gastrometrics-docs). El archivo vive en un espacio privado de
 * Supabase; la ruta es app/api/admin/reference-doc/route.ts.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { BookOpen, Download, Upload } from "lucide-react"
import { AdminCard } from "@/components/admin/ui"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { formatDateTime } from "@/lib/date-format"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { REFERENCE_MAX_BYTES, type ReferenceMeta } from "@/lib/admin/reference-doc"

type State = { loading: true } | { loading: false; forbidden: boolean; meta: ReferenceMeta | null; url: string | null; error?: boolean }

export function ReferenceDocCard() {
  const { t } = useLanguage()
  const [state, setState] = useState<State>({ loading: true })
  const [busy, setBusy] = useState<"download" | "upload" | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/reference-doc", { cache: "no-store" })
    if (res.status === 403) return setState({ loading: false, forbidden: true, meta: null, url: null })
    if (!res.ok) return setState({ loading: false, forbidden: false, meta: null, url: null, error: true })
    const data = (await res.json()) as { meta: ReferenceMeta | null; url: string | null }
    setState({ loading: false, forbidden: false, meta: data.meta, url: data.url })
  }, [])

  useEffect(() => {
    load().catch(() => setState({ loading: false, forbidden: false, meta: null, url: null, error: true }))
  }, [load])

  const download = async () => {
    setBusy("download")
    try {
      // El enlace vence en 2 minutos: se pide uno nuevo justo antes de descargar.
      const res = await fetch("/api/admin/reference-doc", { cache: "no-store" })
      const data = (await res.json()) as { url: string | null }
      if (data.url) window.location.href = data.url
    } finally {
      setBusy(null)
    }
  }

  const upload = async (file: File) => {
    setMessage(null)
    if (!file.name.toLowerCase().endsWith(".pdf") || file.size > REFERENCE_MAX_BYTES) {
      setMessage(t("admin_refdoc_invalid"))
      return
    }
    setBusy("upload")
    try {
      const start = await fetch("/api/admin/reference-doc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "start" }) })
      if (!start.ok) throw new Error("start")
      const { bucket, path, token } = (await start.json()) as { bucket: string; path: string; token: string }
      const { error } = await getSupabaseBrowserClient().storage.from(bucket).uploadToSignedUrl(path, token, file, { contentType: "application/pdf", upsert: true })
      if (error) throw error
      const done = await fetch("/api/admin/reference-doc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "done", meta: { fileName: file.name, sizeBytes: file.size } }),
      })
      if (!done.ok) throw new Error("done")
      setMessage(t("admin_refdoc_uploaded"))
      await load()
    } catch (error) {
      console.error("[reference-doc] No se pudo subir:", error)
      setMessage(t("admin_refdoc_error"))
    } finally {
      setBusy(null)
      if (input.current) input.current.value = ""
    }
  }

  if (!state.loading && state.forbidden) return null

  const meta = state.loading ? null : state.meta
  return (
    <AdminCard title={t("admin_refdoc_title")} icon={BookOpen} description={t("admin_refdoc_desc")}>
      <div className="space-y-3" data-testid="reference-doc-card">
        <p className="text-sm text-muted-foreground">
          {state.loading
            ? "…"
            : meta
              ? t("admin_refdoc_meta")
                  .replace("{date}", formatDateTime(meta.uploadedAt))
                  .replace("{doc}", meta.lastDoc ? String(meta.lastDoc) : "—")
                  .replace("{size}", (meta.sizeBytes / 1024 / 1024).toFixed(1))
              : t("admin_refdoc_none")}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button onClick={download} disabled={!meta || busy !== null} className="h-9 gap-2">
            <Download className="h-4 w-4" />
            {t("admin_refdoc_download")}
          </Button>
          <Button variant="outline" onClick={() => input.current?.click()} disabled={busy !== null} className="h-9 gap-2 bg-transparent">
            <Upload className="h-4 w-4" />
            {busy === "upload" ? t("admin_refdoc_uploading") : t("admin_refdoc_upload")}
          </Button>
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            data-testid="reference-doc-input"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) upload(file)
            }}
          />
        </div>
        {message && <p className="text-sm text-foreground" role="status">{message}</p>}
      </div>
    </AdminCard>
  )
}
