"use client"

/**
 * /admin → Mensajes → Chat: tablero + uno a uno (docs/368, pedido del dueño: «un mix del B y C
 * donde pueda ver todos los chats, pero al estar en uno y marcarlo como resuelto podamos solo
 * saltar al siguiente»). Antes (docs/204) era una bandeja de lista + hilo.
 *
 * - Tablero: tres columnas (Sin responder, Esperando a la persona, Resueltos), pestañas en el
 *   celular. Las solicitudes de «Recuperar cuenta» sin resolver salen como tarjetas en
 *   «Sin responder» y llevan a su parte (docs/285).
 * - Uno a uno: la conversación en grande con la ficha de la persona (plan, idioma, pantalla
 *   donde pidió ayuda) y respuestas rápidas del manual en su idioma. «Saltar», «Enviar y
 *   siguiente» y «Resuelto y siguiente» pasan a la siguiente sin responder; al vaciar la fila,
 *   «No queda nada sin responder».
 * - Historial (docs/369, pedido del dueño): todas las conversaciones, también las resueltas de
 *   hace más de 7 días, de la más reciente a la más antigua, de a 50 («Cargar más»), con filtro
 *   por estado y búsqueda. Cada una se abre igual que en el tablero (y se puede reabrir). Los
 *   tickets de /contacto (y los de antes de docs/368) siguen en «Mensajes de /contacto → Archivo».
 * Responder manda también un correo a la persona en su idioma. Se actualiza cada 20 s.
 * Orden y fila: lib/support/board.ts.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, BookOpen, CheckCircle2, ChevronRight, History, Inbox, LifeBuoy, Loader2, Paperclip, Send, SkipForward, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { Attachments } from "@/components/support-chat"
import { compressImageToDataUrl } from "@/lib/utils/image-compress"
import { formatDateTime } from "@/lib/date-format"
import { cn } from "@/lib/utils"
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENTS, MAX_TOTAL_ATTACHMENT_BYTES, isAcceptedAttachment, searchHelp, type HelpEntry, type SupportAttachment, type SupportCategory } from "@/lib/support/core"
import { ADMIN_OPEN_CHAT_KEY, BOARD_COLUMNS, boardColumns, focusQueue, initials, nextInQueue, shortName, type BoardColumn } from "@/lib/support/board"
import { helpContextFor } from "@/lib/support/help-context"
import { getPlanBySlug } from "@/lib/plans"
import type { TranslationKey } from "@/lib/i18n/translations"
import { AccountLink } from "@/components/admin/account-link"
import { GmCheckOne, GmCheckTwo } from "@/components/icons/gm-icons"
import { ADMIN_GO_EVENT } from "@/lib/admin/open-account"
import type { MessageReceipt, ReceiptState } from "@/lib/support/core"

/**
 * Palomitas como las de WhatsApp (pedido del dueño, docs/334): una gris = enviada; dos grises =
 * recibida (la app de la persona la cargó); dos de color = vista (abrió el chat).
 */
function ReceiptMark({ state, title }: { state: ReceiptState; title: string }) {
  const Icon = state === "sent" ? GmCheckOne : GmCheckTwo
  return (
    <span title={title} className="inline-flex shrink-0">
      <Icon className={cn("h-4 w-4", state === "seen" ? "text-info" : "text-muted-foreground")} strokeWidth={2} aria-hidden />
      <span className="sr-only">{title}</span>
    </span>
  )
}

interface Row {
  id: string
  account_id: string
  email: string | null
  plan?: string | null
  category: string
  status: "waiting" | "answered" | "closed"
  page: string | null
  language: string
  admin_unread: number
  last_message_at: string
  waiting_since?: string | null
  last_message_preview: string
  position: number | null
  receipt?: ReceiptState | null
}
interface Message {
  id: string
  sender: "user" | "admin" | "bot"
  body: string
  attachments: SupportAttachment[]
  translation?: { text: string; from: string; to: string } | null
  created_at: string
}
interface RecoveryRequest {
  id: string
  kind: string
  full_name: string | null
  contact: string
  details: string | null
  status: "nuevo" | "resuelto"
  created_at: string
}

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

const COLUMN_LABEL: Record<BoardColumn, TranslationKey> = {
  waiting: "admin_support_col_waiting",
  answered: "admin_support_col_answered",
  closed: "admin_support_col_closed",
}
const COLUMN_HINT: Record<BoardColumn, TranslationKey> = {
  waiting: "admin_support_col_waiting_hint",
  answered: "admin_support_col_answered_hint",
  closed: "admin_support_col_closed_hint",
}

export function SupportInbox({ onWaitingChange }: { onWaitingChange?: (n: number) => void }) {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [recovery, setRecovery] = useState<RecoveryRequest[]>([])
  const [available, setAvailable] = useState(true)
  // Modo uno a uno: la conversación abierta y la fila que se va recorriendo.
  const [selected, setSelected] = useState<string | null>(null)
  const [queue, setQueue] = useState<string[]>([])
  const [done, setDone] = useState<{ replied: number; resolved: number } | null>(null)
  const [counts, setCounts] = useState({ replied: 0, resolved: 0 })
  const [messages, setMessages] = useState<Message[]>([])
  const [receipts, setReceipts] = useState<Record<string, MessageReceipt>>({})
  const [loadingThread, setLoadingThread] = useState(false)
  const [mobileColumn, setMobileColumn] = useState<BoardColumn>("waiting")
  const [search, setSearch] = useState("")
  const [draft, setDraft] = useState("")
  const [files, setFiles] = useState<SupportAttachment[]>([])
  const [sending, setSending] = useState(false)
  const [helpIndex, setHelpIndex] = useState<{ lang: string; entries: HelpEntry[] } | null>(null)
  // Historial (docs/369).
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyRows, setHistoryRows] = useState<Row[]>([])
  const [historyPage, setHistoryPage] = useState(0)
  const [historyHasMore, setHistoryHasMore] = useState(false)
  const [historyStatus, setHistoryStatus] = useState<BoardColumn | "all">("all")
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historySearch, setHistorySearch] = useState("")
  const fileInput = useRef<HTMLInputElement>(null)
  const bottom = useRef<HTMLDivElement>(null)

  const loadList = useCallback(async (): Promise<Row[] | null> => {
    try {
      const res = await fetch("/api/admin/support", { cache: "no-store" })
      if (!res.ok) return null
      const data = await res.json()
      setAvailable(data.available !== false)
      const list: Row[] = data.conversations ?? []
      setRows(list)
      return list
    } catch {
      return null // se reintenta en la próxima vuelta
    }
  }, [])

  const loadRecovery = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/recovery", { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      setRecovery(data?.ready ? ((data.requests ?? []) as RecoveryRequest[]).filter((r) => r.status === "nuevo") : [])
    } catch {
      /* sin solicitudes: el tablero sigue igual */
    }
  }, [])

  const loadHistory = useCallback(async (page: number, status: BoardColumn | "all") => {
    setHistoryLoading(true)
    try {
      const res = await fetch(`/api/admin/support?history=${page}${status === "all" ? "" : `&status=${status}`}`, { cache: "no-store" })
      if (!res.ok) throw new Error()
      const data = await res.json()
      const list: Row[] = data.conversations ?? []
      setHistoryRows((prev) => (page === 0 ? list : [...prev, ...list.filter((r) => !prev.some((x) => x.id === r.id))]))
      setHistoryPage(page)
      setHistoryHasMore(!!data.hasMore)
    } catch {
      toast({ title: t("support_send_error"), variant: "destructive" })
    } finally {
      setHistoryLoading(false)
    }
  }, [t, toast])

  const loadThread = useCallback(async (id: string, quiet = false) => {
    if (!quiet) setLoadingThread(true)
    try {
      const res = await fetch(`/api/admin/support/${id}`, { cache: "no-store" })
      if (res.ok) {
        const data = await res.json()
        setMessages(data.messages ?? [])
        setReceipts(data.receipts ?? {})
      }
    } finally {
      if (!quiet) setLoadingThread(false)
    }
  }, [])

  useEffect(() => {
    loadList()
    loadRecovery()
    const iv = window.setInterval(() => {
      loadList()
      loadRecovery()
      if (selected) loadThread(selected, true)
    }, 20_000)
    return () => window.clearInterval(iv)
  }, [loadList, loadRecovery, loadThread, selected])

  useEffect(() => {
    onWaitingChange?.(rows?.filter((r) => r.status === "waiting").length ?? 0)
  }, [rows, onWaitingChange])

  // «Abrir en el chat» desde la ficha de una cuenta (docs/370): abre esa conversación, aunque
  // sea vieja y no esté en el tablero.
  const openedFromAccount = useRef(false)
  useEffect(() => {
    if (!rows || openedFromAccount.current) return
    openedFromAccount.current = true
    let id: string | null = null
    try {
      id = window.sessionStorage.getItem(ADMIN_OPEN_CHAT_KEY)
      window.sessionStorage.removeItem(ADMIN_OPEN_CHAT_KEY)
    } catch {
      id = null
    }
    if (!id) return
    const open = (target: string) => {
      setSelected(target)
      loadThread(target)
    }
    if (rows.some((r) => r.id === id)) return open(id)
    fetch(`/api/admin/support?id=${encodeURIComponent(id)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.conversation) return
        setHistoryRows((prev) => [data.conversation as Row, ...prev.filter((r) => r.id !== id)])
        open(id as string)
      })
      .catch(() => {})
  }, [rows, loadThread])

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" })
  }, [messages.length, selected])

  // Una conversación vieja del Historial puede no estar en el tablero.
  const current = rows?.find((r) => r.id === selected) ?? historyRows.find((r) => r.id === selected) ?? null

  // Manual en el idioma de la persona, para las respuestas rápidas.
  useEffect(() => {
    const lang = current?.language
    if (!lang || helpIndex?.lang === lang) return
    let cancelled = false
    fetch(`/help/manual-${lang}.json`)
      .then((r) => (r.ok ? r.json() : []))
      .then((entries) => !cancelled && setHelpIndex({ lang, entries: Array.isArray(entries) ? entries : [] }))
      .catch(() => !cancelled && setHelpIndex({ lang, entries: [] }))
    return () => {
      cancelled = true
    }
  }, [current?.language, helpIndex?.lang])

  const columns = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = (rows ?? []).filter((r) => !q || (r.email ?? "").toLowerCase().includes(q) || r.last_message_preview.toLowerCase().includes(q))
    return boardColumns(filtered, Date.now())
  }, [rows, search])

  const historyVisible = useMemo(() => {
    const q = historySearch.trim().toLowerCase()
    return historyRows.filter((r) => !q || (r.email ?? "").toLowerCase().includes(q) || r.last_message_preview.toLowerCase().includes(q))
  }, [historyRows, historySearch])

  const quickReplies = useMemo(() => {
    if (!current || !helpIndex || helpIndex.lang !== current.language) return []
    const lastUser = [...messages].reverse().find((m) => m.sender === "user")?.body ?? current.last_message_preview
    return searchHelp(helpIndex.entries, lastUser, current.category as SupportCategory, 3)
  }, [current, helpIndex, messages])

  if (!available) return <p className="text-sm text-muted-foreground">{t("admin_support_unavailable")}</p>
  if (!rows) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />

  // ─── Acciones ───

  const openConversation = (id: string) => {
    setSelected(id)
    setDraft("")
    setFiles([])
    loadThread(id)
    setRows((rs) => rs?.map((r) => (r.id === id ? { ...r, admin_unread: 0 } : r)) ?? rs)
  }

  const startFocus = (startId?: string) => {
    const q = focusQueue(rows, startId)
    if (!q.length) return
    setQueue(q)
    setCounts({ replied: 0, resolved: 0 })
    setDone(null)
    openConversation(q[0])
  }

  const goNext = (latest: Row[] | null, tally = counts) => {
    if (!selected) return
    const next = nextInQueue(queue, selected, latest ?? rows)
    if (next) openConversation(next)
    else {
      setSelected(null)
      setDone(tally)
    }
  }

  // Desde una conversación abierta en el Historial se vuelve al Historial.
  const backToBoard = () => {
    setSelected(null)
    setDone(null)
    loadList()
    if (historyOpen) loadHistory(0, historyStatus)
  }

  const openHistory = () => {
    setHistoryOpen(true)
    setSelected(null)
    setDone(null)
    loadHistory(0, historyStatus)
  }

  const setHistoryFilter = (status: BoardColumn | "all") => {
    setHistoryStatus(status)
    loadHistory(0, status)
  }

  const addFiles = async (list: FileList | null) => {
    if (!list) return
    const next = [...files]
    for (const file of Array.from(list)) {
      if (next.length >= MAX_ATTACHMENTS) break
      try {
        if (file.type.startsWith("image/") && !/gif$/.test(file.type)) {
          const data = await compressImageToDataUrl(file)
          next.push({ name: file.name.replace(/\.[^.]+$/, "") + ".jpg", type: "image/jpeg", size: Math.floor((data.length * 3) / 4), data })
        } else if (isAcceptedAttachment(file)) {
          next.push({ name: file.name, type: file.type, size: file.size, data: await readFile(file) })
        } else {
          toast({ title: t("support_attach_invalid"), description: file.name, variant: "destructive" })
        }
      } catch {
        toast({ title: t("support_attach_invalid"), description: file.name, variant: "destructive" })
      }
    }
    // Tope entre todos los adjuntos (Vercel corta los pedidos grandes).
    while (next.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_ATTACHMENT_BYTES) {
      const dropped = next.pop()
      toast({ title: t("support_attach_invalid"), description: dropped?.name, variant: "destructive" })
    }
    setFiles(next)
    if (fileInput.current) fileInput.current.value = ""
  }

  /** Manda lo escrito (si hay algo). Devuelve false si falló. */
  const sendDraft = async (): Promise<boolean> => {
    if (!selected || (!draft.trim() && !files.length)) return true
    const res = await fetch(`/api/admin/support/${selected}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: draft.trim(), attachments: files }),
    }).catch(() => null)
    const data = await res?.json().catch(() => null)
    if (!res?.ok) {
      toast({ title: t("support_send_error"), variant: "destructive" })
      return false
    }
    setDraft("")
    setFiles([])
    toast({ title: data?.emailSent ? t("admin_support_sent_email") : t("admin_support_sent_no_email") })
    return true
  }

  const setStatus = async (status: Row["status"]): Promise<boolean> => {
    if (!selected) return false
    const res = await fetch(`/api/admin/support/${selected}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }).catch(() => null)
    if (!res?.ok) {
      toast({ title: t("support_send_error"), variant: "destructive" })
      return false
    }
    return true
  }

  /** Enviar y quedarse (fuera de la fila, o para seguir la conversación). */
  const reply = async () => {
    setSending(true)
    try {
      if (await sendDraft()) {
        if (selected) await loadThread(selected, true)
        await loadList()
      }
    } finally {
      setSending(false)
    }
  }

  const sendAndNext = async () => {
    setSending(true)
    try {
      if (!(await sendDraft())) return
      const tally = { ...counts, replied: counts.replied + 1 }
      setCounts(tally)
      goNext(await loadList(), tally)
    } finally {
      setSending(false)
    }
  }

  const resolveAndNext = async () => {
    setSending(true)
    try {
      const hadDraft = !!(draft.trim() || files.length)
      if (!(await sendDraft())) return
      if (!(await setStatus("closed"))) return
      const tally = { replied: counts.replied + (hadDraft ? 1 : 0), resolved: counts.resolved + 1 }
      setCounts(tally)
      goNext(await loadList(), tally)
    } finally {
      setSending(false)
    }
  }

  const skip = () => goNext(rows)

  const reopen = async () => {
    if (await setStatus("waiting")) loadList()
  }

  const insertReply = (entry: HelpEntry) => setDraft((d) => (d.trim() ? `${d.trim()}\n\n${entry.text}` : entry.text))

  // ─── Textos ───

  const receiptLabel = (state: ReceiptState, r?: MessageReceipt) => {
    if (state === "seen") return r?.seenAt ? t("admin_support_receipt_seen_at").replace("{date}", formatDateTime(r.seenAt)) : t("admin_support_receipt_seen")
    if (state === "delivered") return r?.deliveredAt ? t("admin_support_receipt_delivered_at").replace("{date}", formatDateTime(r.deliveredAt)) : t("admin_support_receipt_delivered")
    return t("admin_support_receipt_sent")
  }
  const pageLabel = (page: string | null) => {
    if (!page) return null
    const ctx = helpContextFor(page)
    return ctx ? t(ctx.label) : page
  }
  const nameOf = (r: Row) => shortName(r.email, r.account_id)
  const planName = (r: Row) => getPlanBySlug(r.plan ?? "foodie").name
  // La hora de «Recibido»/«Visto» se escribe solo bajo la última respuesta; las demás, solo palomitas.
  const lastAdminId = [...messages].reverse().find((m) => m.sender === "admin")?.id
  const waitingCount = columns.waiting.length

  // ─── Fila terminada ───

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-border px-6 py-12 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success">
          <CheckCircle2 className="h-6 w-6" />
        </span>
        <p className="text-base font-semibold">{t("admin_support_queue_done_title")}</p>
        <p className="text-sm text-muted-foreground">
          {t("admin_support_queue_done_desc").replace("{replied}", String(done.replied)).replace("{resolved}", String(done.resolved))}
        </p>
        <Button variant="outline" className="mt-2 h-9 gap-1.5" onClick={backToBoard}>
          <ArrowLeft className="h-4 w-4" />
          {t("admin_support_back_board")}
        </Button>
      </div>
    )
  }

  // ─── Uno a uno ───

  if (current) {
    const position = queue.indexOf(current.id)
    const inQueue = position >= 0
    const nextId = inQueue ? nextInQueue(queue, current.id, rows) : null
    const nextRow = nextId ? rows.find((r) => r.id === nextId) : null
    const where = pageLabel(current.page)
    return (
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
          <Button variant="ghost" size="sm" className="h-9 gap-1.5 px-2" onClick={backToBoard}>
            <ArrowLeft className="h-4 w-4" />
            {historyOpen ? t("admin_support_history") : t("admin_support_back_board")}
          </Button>
          {inQueue && (
            <span className="text-sm font-semibold">
              {t("admin_support_focus_count")
                .replace("{i}", String(position + 1))
                .replace("{n}", String(queue.length))}
            </span>
          )}
          {nextRow && (
            <span className="ml-auto truncate text-xs text-muted-foreground">
              {t("admin_support_next_up").replace("{who}", nameOf(nextRow))}
            </span>
          )}
        </div>

        {/* minmax(0, …): sin esto, un correo largo o una línea sin cortes ensanchaba la columna
            en el celular y la conversación quedaba recortada a los lados. */}
        <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_260px]" style={{ minHeight: "min(640px, 72vh)" }}>
          {/* Conversación */}
          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="flex items-center gap-3 border-b border-border px-4 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">{initials(nameOf(current))}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  <AccountLink email={current.email} userId={current.account_id}>
                    {current.email ?? current.account_id.slice(0, 8)}
                  </AccountLink>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {t(`support_cat_${current.category}` as TranslationKey)}
                  {where ? ` · ${t("admin_support_where").replace("{page}", where)}` : ""} · {formatDateTime(current.last_message_at)}
                </p>
              </div>
            </div>
            <div className="max-h-[52vh] flex-1 space-y-2 overflow-y-auto bg-muted/20 px-4 py-4 text-sm">
              {loadingThread ? (
                <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.sender === "admin" ? "justify-end" : "justify-start")}>
                    <div
                      className={cn(
                        "max-w-[80%] rounded-2xl px-3 py-2",
                        m.sender === "admin" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border border-border bg-card",
                      )}
                    >
                      {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                      {m.translation?.text && (
                        <p className={cn("mt-1 whitespace-pre-wrap break-words border-t pt-1 text-xs", m.sender === "admin" ? "border-primary-foreground/30 opacity-85" : "border-border text-muted-foreground")}>
                          {t(m.sender === "admin" ? "admin_support_sent_as" : "admin_support_translated").replace("{lang}", m.sender === "admin" ? m.translation.to : m.translation.from)}{" "}
                          {m.translation.text}
                        </p>
                      )}
                      <Attachments items={m.attachments} />
                      <p className={cn("mt-1 flex items-center gap-1 text-xs", m.sender === "admin" ? "justify-end opacity-85" : "text-muted-foreground")}>
                        {formatDateTime(m.created_at)}
                        {m.sender === "admin" && receipts[m.id] && <ReceiptMark state={receipts[m.id].state} title={receiptLabel(receipts[m.id].state, receipts[m.id])} />}
                      </p>
                      {m.id === lastAdminId && receipts[m.id] && receipts[m.id].state !== "sent" && (
                        <p className="text-right text-xs opacity-85">{receiptLabel(receipts[m.id].state, receipts[m.id])}</p>
                      )}
                    </div>
                  </div>
                ))
              )}
              <div ref={bottom} />
            </div>

            <div className="space-y-2 border-t border-border p-3">
              {files.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {files.map((f, i) => (
                    <span key={i} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                      {f.name}
                      <button type="button" aria-label={t("support_attach_remove")} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <Textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={t("admin_support_reply_placeholder")}
                aria-label={t("admin_support_reply_placeholder")}
                rows={3}
                className="resize-none text-sm"
              />
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-1">
                  <input ref={fileInput} type="file" accept={ATTACHMENT_ACCEPT} multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
                  <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 px-2 text-xs" onClick={() => fileInput.current?.click()}>
                    <Paperclip className="h-4 w-4" />
                    {t("support_attach")}
                  </Button>
                  {current.status === "closed" && (
                    <Button type="button" variant="ghost" size="sm" className="h-9 px-2 text-xs" onClick={reopen}>
                      {t("admin_support_reopen")}
                    </Button>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  {inQueue ? (
                    <>
                      <Button type="button" variant="ghost" size="sm" className="h-9 gap-1" onClick={skip} disabled={sending}>
                        <SkipForward className="h-4 w-4" />
                        {t("admin_support_skip")}
                      </Button>
                      <Button type="button" variant="secondary" size="sm" className="h-9 gap-1" onClick={resolveAndNext} disabled={sending}>
                        <CheckCircle2 className="h-4 w-4" />
                        {t("admin_support_resolve_next")}
                      </Button>
                      <Button type="button" size="sm" className="h-9 gap-1" onClick={sendAndNext} disabled={sending || (!draft.trim() && !files.length)}>
                        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        {t("admin_support_send_next")}
                      </Button>
                    </>
                  ) : (
                    <>
                      {current.status !== "closed" && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-9 gap-1"
                          disabled={sending}
                          onClick={async () => {
                            if (await setStatus("closed")) backToBoard()
                          }}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {t("admin_support_resolve")}
                        </Button>
                      )}
                      <Button type="button" size="sm" className="h-9 gap-1" onClick={reply} disabled={sending || (!draft.trim() && !files.length)}>
                        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        {t("admin_support_reply")}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Ficha de la persona */}
          <aside className="min-w-0 space-y-4 border-t border-border p-4 text-sm md:border-l md:border-t-0">
            <div>
              <p className="font-semibold">{nameOf(current)}</p>
              <p className="text-xs text-muted-foreground">
                {planName(current)} · {current.language.toUpperCase()}
              </p>
              {where && <p className="mt-1 text-xs text-muted-foreground">{t("admin_support_where").replace("{page}", where)}</p>}
            </div>
            {quickReplies.length > 0 && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <BookOpen className="h-3.5 w-3.5" />
                  {t("admin_support_quick_replies")}
                </p>
                {quickReplies.map((e) => (
                  <button
                    key={`${e.chapterId}-${e.section}`}
                    type="button"
                    onClick={() => insertReply(e)}
                    title={t("admin_support_quick_reply_insert")}
                    className="flex min-h-9 w-full items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-left text-xs hover:border-primary/50"
                  >
                    <span className="min-w-0 flex-1 truncate">{e.section}</span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
            <AccountLink email={current.email} userId={current.account_id} className="inline-flex min-h-9 items-center text-xs font-medium text-primary underline-offset-2 hover:underline">
              {t("admin_support_open_account")}
            </AccountLink>
          </aside>
        </div>
      </div>
    )
  }

  // ─── Tablero ───

  const Card = ({ r, showStatus }: { r: Row; showStatus?: boolean }) => {
    // Sin repetir: si la pantalla se llama igual que el tema (Ficha Técnica · Ficha Técnica).
    const page = pageLabel(r.page)
    const where = page && page !== t(`support_cat_${r.category}` as TranslationKey) ? page : null
    return (
      <button
        type="button"
        onClick={() => (r.status === "waiting" ? startFocus(r.id) : openConversation(r.id))}
        className={cn(
          "w-full rounded-xl border bg-card p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md",
          r.admin_unread > 0 ? "border-primary/50" : "border-border",
          r.status === "closed" && !showStatus && "opacity-70",
        )}
      >
        <span className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">{initials(nameOf(r))}</span>
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-sm", r.admin_unread > 0 ? "font-semibold" : "font-medium")}>{nameOf(r)}</span>
            <span className="block text-xs text-muted-foreground">{formatDateTime(r.last_message_at)}</span>
          </span>
          {r.admin_unread > 0 && <span className="shrink-0 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">{r.admin_unread}</span>}
        </span>
        <span className="mt-2 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          {r.receipt && <ReceiptMark state={r.receipt} title={receiptLabel(r.receipt)} />}
          <span className="truncate">{r.last_message_preview || "—"}</span>
        </span>
        <span className="mt-2 flex flex-wrap gap-1">
          <span className={cn("rounded-full px-2 py-0.5 text-xs", r.category === "error" ? "bg-danger-soft text-destructive" : r.category === "sugerencia" ? "bg-info-soft text-info" : "bg-muted text-foreground")}>
            {t(`support_cat_${r.category}` as TranslationKey)}
          </span>
          {where && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{where}</span>}
          {showStatus && (
            <span className={cn("rounded-full px-2 py-0.5 text-xs", r.status === "waiting" ? "bg-primary-soft text-primary" : r.status === "answered" ? "bg-warning-soft text-warning" : "bg-success-soft text-success")}>
              {t(COLUMN_LABEL[r.status])}
            </span>
          )}
        </span>
      </button>
    )
  }

  const RecoveryCard = ({ r }: { r: RecoveryRequest }) => (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent(ADMIN_GO_EVENT, { detail: { tab: "buzon", sub: "recuperar" } }))}
      className="w-full rounded-xl border border-border bg-card p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <span className="flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
          <LifeBuoy className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{r.full_name || r.contact}</span>
          <span className="block text-xs text-muted-foreground">{formatDateTime(r.created_at)}</span>
        </span>
      </span>
      {r.details && <span className="mt-2 block truncate text-xs text-muted-foreground">{r.details}</span>}
      <span className="mt-2 inline-block rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">{t("admin_recovery_title")}</span>
    </button>
  )

  const columnCount = (c: BoardColumn) => columns[c].length + (c === "waiting" ? recovery.length : 0)

  // ─── Historial (docs/369) ───

  if (historyOpen) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" className="h-9 gap-1.5 px-2" onClick={() => setHistoryOpen(false)}>
            <ArrowLeft className="h-4 w-4" />
            {t("admin_support_back_board")}
          </Button>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t("admin_support_history_title")}</p>
            <p className="text-xs text-muted-foreground">{t("admin_support_history_desc")}</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} placeholder={t("admin_support_history_search")} aria-label={t("admin_support_history_search")} className="h-9 w-full sm:max-w-xs" />
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...BOARD_COLUMNS] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setHistoryFilter(f)}
                aria-pressed={historyStatus === f}
                className={cn("min-h-9 rounded-full border px-3 text-xs", historyStatus === f ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}
              >
                {f === "all" ? t("admin_support_filter_all") : t(COLUMN_LABEL[f])}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {historyVisible.map((r) => (
            <Card key={r.id} r={r} showStatus />
          ))}
        </div>
        {historyLoading ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
        ) : historyVisible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("admin_support_history_empty")}</p>
        ) : null}
        {historyHasMore && !historyLoading && (
          <div className="flex justify-center">
            <Button variant="outline" className="h-9" onClick={() => loadHistory(historyPage + 1, historyStatus)}>
              {t("admin_support_history_more")}
            </Button>
          </div>
        )}
        <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>{t("admin_support_history_tickets")}</span>
          <Button
            variant="outline"
            size="sm"
            className="h-9 shrink-0"
            onClick={() => window.dispatchEvent(new CustomEvent(ADMIN_GO_EVENT, { detail: { tab: "buzon", sub: "mensajes" } }))}
          >
            {t("admin_support_history_tickets_go")}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("admin_support_search")} aria-label={t("admin_support_search")} className="h-9 w-full sm:max-w-xs" />
        <Button variant="outline" className="h-9 gap-1.5 sm:ml-auto" onClick={openHistory}>
          <History className="h-4 w-4" />
          {t("admin_support_history")}
        </Button>
        <Button className="h-9 gap-1.5" onClick={() => startFocus()} disabled={waitingCount === 0}>
          <Inbox className="h-4 w-4" />
          {t("admin_support_start").replace("{n}", String(waitingCount))}
        </Button>
      </div>

      {/* Celular: una columna a la vez */}
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 md:hidden" role="tablist">
        {BOARD_COLUMNS.map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={mobileColumn === c}
            onClick={() => setMobileColumn(c)}
            className={cn("min-h-9 rounded-md px-2 text-xs font-medium", mobileColumn === c ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
          >
            {t(COLUMN_LABEL[c])} · {columnCount(c)}
          </button>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {BOARD_COLUMNS.map((c) => (
          <section key={c} className={cn("flex min-h-[200px] flex-col gap-2 rounded-xl bg-muted/50 p-2.5", mobileColumn !== c && "hidden md:flex")}>
            <div className="px-1">
              <p className="text-sm font-semibold">
                {t(COLUMN_LABEL[c])} · {columnCount(c)}
              </p>
              <p className="text-xs text-muted-foreground">{t(COLUMN_HINT[c])}</p>
            </div>
            <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
              {c === "waiting" && recovery.map((r) => <RecoveryCard key={r.id} r={r} />)}
              {columns[c].map((r) => (
                <Card key={r.id} r={r} />
              ))}
              {columnCount(c) === 0 && <p className="px-1 py-6 text-center text-xs text-muted-foreground">{t("admin_support_empty")}</p>}
            </div>
            {c === "closed" && (
              <button type="button" onClick={openHistory} className="mt-auto flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-primary hover:bg-card">
                <History className="h-3.5 w-3.5" />
                {t("admin_support_history_all")}
              </button>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
