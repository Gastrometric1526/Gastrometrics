"use client"

/**
 * Ayuda dentro de la app (chat de soporte de docs/204; rediseño «ayuda según la pantalla»,
 * docs/368). Montado en app/layout.tsx.
 *
 * - No intrusivo: un botón redondo en la esquina (encima de la barra inferior en el celular).
 *   Nunca se abre solo; solo muestra un número cuando hay una respuesta sin leer. No aparece en
 *   páginas públicas, /admin ni en la Vista previa de equipo (mismo criterio que las preguntas
 *   cortas, components/feedback/feedback-orchestrator.tsx).
 * - Dos vistas:
 *   · Ayuda: sabe en qué módulo estás (lib/support/help-context.ts) y muestra una captura real
 *     de esa pantalla, lo más preguntado ahí (secciones del manual), un buscador, el tutorial
 *     de la pantalla y el manual en PDF; al final, «¿Sigues con dudas? Escribir».
 *   · Conversación: el chat de siempre (fila por orden de llegada, adjuntos, respuestas aquí y
 *     por correo), con los globos del color del tema. El tema se elige con un toque (también
 *     «Reportar un error», «Sugerencia» y «Queja»: ya no hay un ticket aparte) y llega
 *     preseleccionado según la pantalla.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  History,
  Loader2,
  Mail,
  MessageCircleQuestion,
  Paperclip,
  Search,
  Send,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { useTeamPreview } from "@/lib/plan-access"
import { useContextualGuide, GuidanceTip, GuideCatalogue, FocalGuide, focalFor, focalRoute, currentGuideAccess } from "@/components/contextual-guidance"
import { GUIDE_BY_ID, guideAllowed, guideManual, type Guide } from "@/lib/contextual-guidance/catalog"
import { guideCopy } from "@/lib/contextual-guidance/copy"
import { currentScope, visibleGuideTarget,markGuidanceFact,screenQuiet } from "@/lib/contextual-guidance/client"
import { isQuiet } from "@/components/feedback/feedback-orchestrator"
import { compressImageToDataUrl } from "@/lib/utils/image-compress"
import { formatDate, formatDateTime } from "@/lib/date-format"
import { cn } from "@/lib/utils"
import { needsHomeScreen, pushSupported, registerDevice } from "@/lib/push-client"
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS,
  MAX_TOTAL_ATTACHMENT_BYTES,
  SUPPORT_CATEGORIES,
  isAcceptedAttachment,
  searchHelp,
  type HelpEntry,
  type SupportAttachment,
  type SupportCategory,
} from "@/lib/support/core"
import { GENERAL_HELP, helpContextFor, shotUrl, topQuestions } from "@/lib/support/help-context"
import { TOUR_KEY_PREFIX, TOUR_PAGES, tourHref } from "@/lib/tour-links"
import { EMPTY_JOURNEY,JOURNEY_PAUSED_KEY,readJourney,restartJourney,writeJourney } from "@/lib/journey"
import type { TranslationKey } from "@/lib/i18n/translations"

interface Conversation {
  id: string
  category: string
  status: "waiting" | "answered" | "closed"
  user_unread: number
}
interface Message {
  id: string
  sender: "user" | "admin" | "bot"
  body: string
  attachments: SupportAttachment[]
  translation?: { text: string; from: string; to: string } | null
  created_at: string
}
interface HistoryItem {
  id: string
  category: string
  status: "waiting" | "answered" | "closed"
  createdAt: string
  lastMessageAt: string
  preview: string
}
interface ChatState {
  available: boolean
  conversation: Conversation | null
  messages: Message[]
  position: number | null
  /** Conversaciones anteriores (docs/349). */
  history?: HistoryItem[]
}

type View = "help" | "chat"

/**
 * Abre el panel desde cualquier parte: `window.dispatchEvent(new CustomEvent(SUPPORT_OPEN_EVENT,
 * { detail: { tab: "chat" } }))`. `tab: "ticket"` (de antes de docs/368) abre la conversación
 * con «Reportar un error» elegido.
 */
export const SUPPORT_OPEN_EVENT = "gm:support:open"

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

const PUSH_ASK_KEY = "gm_push_chat_asked"
function pushAskDismissed(): boolean {
  try {
    return window.localStorage.getItem(PUSH_ASK_KEY) === "1"
  } catch {
    return true
  }
}
function dismissPushAsk(): void {
  try {
    window.localStorage.setItem(PUSH_ASK_KEY, "1")
  } catch {
    // almacenamiento bloqueado: no se vuelve a ofrecer en esta sesión
  }
}

export function SupportChat() {
  const { user } = useAuth()
  return user ? <AuthenticatedSupportChat key={user.id}/> : null
}
function AuthenticatedSupportChat() {
  const { user } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const { active: previewActive } = useTeamPreview()
  const { t, language } = useLanguage()
  const { toast } = useToast()

  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>("help")
  const [state, setState] = useState<ChatState | null>(null)
  const [category, setCategory] = useState<SupportCategory | null>(null)
  const [draft, setDraft] = useState("")
  const [files, setFiles] = useState<SupportAttachment[]>([])
  const [sending, setSending] = useState(false)
  // Tras escribir al soporte es cuando un aviso tiene sentido (docs/241): se ofrece una vez.
  const [askPush, setAskPush] = useState(false)
  const [startNew, setStartNew] = useState(false)
  // Conversaciones anteriores (docs/349): la lista o una abierta para leerla.
  const [historyView, setHistoryView] = useState<null | "list" | { conversation: Conversation & { created_at?: string }; messages: Message[] }>(null)
  const [emailing, setEmailing] = useState<string | null>(null)
  const [helpIndex, setHelpIndex] = useState<HelpEntry[] | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [shotFailed, setShotFailed] = useState(false)
  const [focusedGuide, setFocusedGuide] = useState<string|null>(null)
  const [focalGuide, setFocalGuide] = useState<{id:string;title:string;body:string;selector:string;path:string;scope:string}|null>(null)
  const pendingFocal=useRef<{id:string;userId:string;scope:string;path:string}|null>(null)
  const identityRef=useRef({id:user?.id,path:pathname,scope:currentScope()})
  identityRef.current={id:user?.id,path:pathname,scope:currentScope()}

  const fileInput = useRef<HTMLInputElement>(null)
  const textArea = useRef<HTMLTextAreaElement>(null)
  const bottom = useRef<HTMLDivElement>(null)

  const hidden = !user || previewActive || isQuiet(pathname)
  const context = useMemo(() => helpContextFor(pathname), [pathname])
  const chapters = context?.chapters ?? GENERAL_HELP.chapters
  const shot = context ? context.shot : GENERAL_HELP.shot
  const contextCategory = context?.category ?? GENERAL_HELP.category

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/support", { cache: "no-store" })
      if (!res.ok) return
      setState(await res.json())
    } catch {
      /* sin red: se intenta en la próxima vuelta */
    }
  }, [])

  // Al entrar y cada 2 minutos (cada 20 s con el panel abierto), para la fila y las respuestas.
  useEffect(() => {
    if (hidden) return
    load()
    const id = window.setInterval(load, open ? 20_000 : 120_000)
    return () => window.clearInterval(id)
  }, [hidden, open, load])

  useEffect(() => {
    const onOpen = (e: Event) => {
      const wanted = (e as CustomEvent<{ tab?: string }>).detail?.tab
      if (wanted === "ticket") setCategory("error")
      setView(wanted === "chat" || wanted === "ticket" ? "chat" : "help")
      setOpen(true)
    }
    window.addEventListener(SUPPORT_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(SUPPORT_OPEN_EVENT, onOpen)
  }, [])

  // Enlace del correo de respuesta (docs/229): /dashboard?soporte=chat abre el chat con la
  // conversación, y se limpia el parámetro para que no se vuelva a abrir al recargar.
  useEffect(() => {
    if (hidden || typeof window === "undefined") return
    const url = new URL(window.location.href)
    if (url.searchParams.get("soporte") !== "chat") return
    setView("chat")
    setOpen(true)
    url.searchParams.delete("soporte")
    window.history.replaceState(null, "", url.pathname + (url.search || "") + url.hash)
  }, [hidden])

  // Explicit section links preserve account/business and open ONLY that explanation.
  useEffect(()=>{
    if(hidden)return
    const url=new URL(window.location.href),id=url.searchParams.get("guide")
    const help=url.searchParams.get("tour")==="ayuda"
    if(!id&&!help)return
    const g=GUIDE_BY_ID.get(help?"problemas-03":id??"")
    const requested=pendingFocal.current
    pendingFocal.current=null
    url.searchParams.delete("guide");if(help)url.searchParams.delete("tour")
    window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash)
    if(!g||g.chapter==="admin"||!guideAllowed(g,currentGuideAccess()))return
    const here={...identityRef.current}
    const showText=()=>{setView("help");setFocusedGuide(g.id);setOpen(true)}
    // Only a deliberate tap on "Show on screen" may navigate and highlight.
    // Generic/deep links are text only, and the guide never opens a modal/tab for the user.
    if(!requested||requested.id!==g.id||requested.userId!==here.id||requested.scope!==here.scope||requested.path!==here.path){showText();return}
    const selector=focalFor(g.id,here.path??"")
    if(!selector){showText();return}
    let alive=true
    const deadline=Date.now()+6500
    const check=async()=>{
      try{
       const r=await fetch(`/help/manual-${language}.json`)
       const index:HelpEntry[]|null=r.ok?await r.json():null
       const manual=index?guideManual(g,language,index):undefined
       const copy=guideCopy(g,language,manual)
       while(alive&&Date.now()<deadline){
        const n=identityRef.current
        if(n.id!==here.id||n.scope!==here.scope||n.path!==here.path||!guideAllowed(g,currentGuideAccess()))return
        if(copy&&visibleGuideTarget(selector)&&screenQuiet()){
          setOpen(false);setFocusedGuide(g.id);setFocalGuide({id:g.id,title:copy.title,body:manual?.text??copy.body,selector,path:here.path??"",scope:here.scope});return
        }
        await new Promise(resolve=>setTimeout(resolve,200))
       }
      }catch{}
      const n=identityRef.current
      if(alive&&n.id===here.id&&n.scope===here.scope&&n.path===here.path&&guideAllowed(g,currentGuideAccess()))showText()
    }
    void check()
    return()=>{alive=false}
  },[hidden,pathname,language])
  useEffect(()=>{
    const onRestart=(e:Event)=>{
      if((e as CustomEvent<{storageKey?:string}>).detail?.storageKey==="tour_completed_ayuda"){
        setView("help");setFocusedGuide("problemas-03");setOpen(true)
      }
    }
    window.addEventListener("gm:tour:restart",onRestart);return()=>window.removeEventListener("gm:tour:restart",onRestart)
  },[])

  // Escape cierra el panel.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  // Al cambiar de pantalla, la ayuda vuelve a empezar (otra captura, otras preguntas).
  useEffect(() => {
    setQuery("")
    setExpanded(null)
    setShotFailed(false)
    setFocalGuide(null)
  }, [pathname])

  // Índice del manual en el idioma de la cuenta (se baja solo al abrir el panel).
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setHelpIndex(null)
    fetch(`/help/manual-${language}.json`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => !cancelled && setHelpIndex(Array.isArray(data) ? data : []))
      .catch(() => !cancelled && setHelpIndex([]))
    return () => {
      cancelled = true
    }
  }, [open, language])

  const conversation = state?.conversation ?? null
  const unread = conversation?.user_unread ?? 0
  const guidance=useContextualGuide({hidden,open:open||!!focalGuide,unread,ready:state!==null,chapters})
  const showThread = !!conversation && !(conversation.status === "closed" && startNew)
  const activeCategory = (showThread && conversation?.status !== "closed" ? (conversation?.category as SupportCategory) : category) ?? null

  // Con una respuesta sin leer, el panel abre directo en la conversación.
  const openPanel = () => {
    if (unread > 0) setView("chat")
    setOpen(true)
  }

  // Marca leída la respuesta del dueño cuando la persona abre la conversación.
  useEffect(() => {
    if (!open || view !== "chat" || !conversation || unread === 0) return
    fetch("/api/support", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "read", conversationId: conversation.id }) })
      .then(() => setState((s) => (s?.conversation ? { ...s, conversation: { ...s.conversation, user_unread: 0 } } : s)))
      .catch(() => {})
  }, [open, view, conversation, unread])

  useEffect(() => {
    if (open && view === "chat") bottom.current?.scrollIntoView({ block: "end" })
  }, [open, view, state?.messages.length, showThread])

  // El cuadro de texto crece con lo escrito (hasta 5 líneas).
  useEffect(() => {
    const el = textArea.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [draft, open, view])

  // Preguntas de la pantalla, o lo que se busca (en todo el manual, con más peso al módulo).
  const helpItems = useMemo(() => {
    if (!helpIndex) return []
    if (query.trim().length >= (language==="zh"?2:3)) return searchHelp(helpIndex, query, null, 5)
    return topQuestions(helpIndex, chapters, 4)
  }, [helpIndex, query, chapters, contextCategory, language])

  // Sugerencias del manual mientras se escribe al equipo (docs/204).
  const suggestions = useMemo(() => {
    if (!helpIndex || !activeCategory || showThread) return []
    if (draft.trim().length < 4) return ["sugerencia", "queja", "otro"].includes(activeCategory) ? [] : searchHelp(helpIndex, "", activeCategory, 3)
    return searchHelp(helpIndex, draft, activeCategory, 3)
  }, [helpIndex, draft, activeCategory, showThread])

  // Que se vean las sugerencias del manual apenas aparecen o cambian.
  const suggestionKey = suggestions.map((s) => s.section).join("|")
  useEffect(() => {
    if (open && view === "chat" && suggestionKey) bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" })
  }, [open, view, suggestionKey])

  if (hidden) return null

  // ─── Acciones ───

  const showGuide = async (guide:Guide, fromTip=false, onScreen=false) => {
    if(!guideAllowed(guide,currentGuideAccess()))return
    const here={...identityRef.current}
    if(here.id)markGuidanceFact(here.id,here.scope,"guide-opened:"+guide.id)
    const suggestion=fromTip?guidance.selected:null
    if(fromTip)void guidance.clear("opened")
    const mapped=focalFor(guide.id,pathname??"")
    const actual=suggestion?.selector?visibleGuideTarget(suggestion.selector):null
    const selector=mapped&&actual?.matches(mapped)?suggestion!.selector:mapped
    const route=guide.id==="cuenta-07"&&here.scope!=="main"?"/business/"+encodeURIComponent(here.scope):focalRoute(guide.id)
    if(onScreen&&route&&!selector&&here.id){
      pendingFocal.current={id:guide.id,userId:here.id,scope:here.scope,path:route}
      const params=new URLSearchParams({guide:guide.id})
      if(here.scope!=="main")params.set("business",here.scope)
      setOpen(false);router.push(route+"?"+params.toString());return
    }
    // Help remains exact even if the control is absent on this screen (empty or locked).
    if(!selector||!visibleGuideTarget(selector)){
      setView("help");setFocusedGuide(guide.id);setOpen(true);return
    }
    let index=helpIndex
    if(!index){
      try{const r=await fetch(`/help/manual-${language}.json`);if(r.ok)index=await r.json()}catch{}
    }
    const now=identityRef.current
    if(now.id!==here.id||now.path!==here.path||now.scope!==here.scope||!guideAllowed(guide,currentGuideAccess()))return
    const manual=index?guideManual(guide,language,index):undefined
    const copy=guideCopy(guide,language,manual,suggestion??undefined)
    if(!copy||!visibleGuideTarget(selector)){
      setView("help");setFocusedGuide(guide.id);setOpen(true);return
    }
    setOpen(false)
    setFocusedGuide(guide.id)
    setFocalGuide({id:guide.id,title:copy.title,body:manual?.text??copy.body,selector,path:here.path??"",scope:here.scope})
  }

  const goToChat = () => {
    // El tema llega elegido según la pantalla; se cambia con un toque.
    if (!category) setCategory(contextCategory)
    setView("chat")
    window.setTimeout(() => textArea.current?.focus(), 80)
  }

  const replayTour = () => {
    const slug = context?.tour
    if (!slug) return
    setOpen(false)
    if (pathname === TOUR_PAGES[slug] || /^\/business\/[^/]+\/ordenes-compra/.test(pathname??"") && slug==="ordenes-compra") window.dispatchEvent(new CustomEvent("gm:tour:restart", { detail: { storageKey: `${TOUR_KEY_PREFIX}${slug}` } }))
    else {const scope=currentScope();router.push(tourHref(slug)+(scope!=="main"?"&business="+encodeURIComponent(scope):""))}
  }

  const addFiles = async (list: FileList | null) => {
    if (!list) return
    const next = [...files]
    for (const file of Array.from(list)) {
      if (next.length >= MAX_ATTACHMENTS) {
        toast({ title: t("support_attach_too_many"), variant: "destructive" })
        break
      }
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

  const send = async () => {
    const body = draft.trim()
    if (!body && !files.length) return
    setSending(true)
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: activeCategory ?? "otro", body, attachments: files, page: pathname, language }),
      })
      const data = await res.json().catch(() => null)
      if (res.status === 429) throw new Error(t("support_too_many"))
      if (!res.ok || !data?.available) throw new Error(t("support_send_error"))
      setState(data)
      setDraft("")
      setFiles([])
      setStartNew(false)
      if (pushSupported() && !needsHomeScreen() && Notification.permission === "default" && !pushAskDismissed()) setAskPush(true)
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : t("support_send_error"), variant: "destructive" })
    } finally {
      setSending(false)
    }
  }

  const closeConversation = async () => {
    if (!conversation) return
    await fetch("/api/support", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "close", conversationId: conversation.id }) }).catch(() => {})
    // docs/349: al cerrarla le llega la conversación completa por correo.
    toast({ title: t("support_closed_emailed") })
    setStartNew(true)
    setCategory(null)
    load()
  }

  /** La conversación completa a su correo (docs/349). */
  const emailConversation = async (conversationId: string) => {
    setEmailing(conversationId)
    try {
      const res = await fetch("/api/support", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "email", conversationId }) })
      const data = await res.json().catch(() => null)
      if (res.status === 429) throw new Error(t("support_too_many"))
      if (!res.ok || !data?.ok) throw new Error(t("support_email_error"))
      toast({ title: t("support_email_sent").replace("{email}", data.email || user?.email || "") })
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : t("support_email_error"), variant: "destructive" })
    } finally {
      setEmailing(null)
    }
  }

  const openHistoryThread = async (id: string) => {
    try {
      const res = await fetch(`/api/support?id=${encodeURIComponent(id)}`, { cache: "no-store" })
      if (!res.ok) throw new Error()
      setHistoryView(await res.json())
    } catch {
      toast({ title: t("support_send_error"), variant: "destructive" })
    }
  }

  // ─── Vista ───

  const position = state?.position ?? 0
  const queueText = position === 0 ? t("support_queue_next") : position === 1 ? t("support_queue_one") : t("support_queue_many").replace("{n}", String(position))
  const manualHref = `/api/manual?v=${(process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "dev").slice(0, 7)}`
  const canWrite = showThread ? conversation?.status !== "closed" : !!category
  const moduleName = context ? t(context.label) : null
  const openConversation = conversation && conversation.status !== "closed" ? conversation : null
  const conversationStatus = (c: Conversation) => (c.status === "waiting" ? queueText : c.status === "answered" ? t("support_status_answered") : t("support_status_closed"))

  const TeamBubble = ({ children }: { children: ReactNode }) => (
    <div className="flex items-end gap-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <MessageCircleQuestion className="h-4 w-4" />
      </span>
      <div className="max-w-[85%] rounded-lg rounded-bl-md bg-muted px-3 py-2">{children}</div>
    </div>
  )
  const MyBubble = ({ children }: { children: ReactNode }) => (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-lg rounded-br-md bg-primary px-3 py-2 text-primary-foreground">{children}</div>
    </div>
  )

  const HelpItem = ({ entry, showChapter }: { entry: HelpEntry; showChapter?: boolean }) => {
    const key = `${entry.chapterId}-${entry.section}`
    const isOpen = expanded === key
    return (
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <button type="button" className="flex min-h-11 w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-muted/50" onClick={() => setExpanded(isOpen ? null : key)} aria-expanded={isOpen}>
          <span className="min-w-0 flex-1">
            {showChapter && <span className="block text-xs text-muted-foreground">{entry.chapter}</span>}
            <span className="block text-sm font-medium leading-snug">{entry.section}</span>
          </span>
          <ChevronDown className={cn("mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
        </button>
        {isOpen && <p className="whitespace-pre-wrap border-t border-border px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">{entry.text}</p>}
      </div>
    )
  }

  const searching = query.trim().length >= (language==="zh"?2:3)

  return (
    <>
      {guidance.selected&&!focalGuide&&<GuidanceTip selected={guidance.selected} onOpen={()=>{const g=GUIDE_BY_ID.get(guidance.selected!.id);if(g)void showGuide(g,true)}} onClose={()=>void guidance.clear("dismissed")}/>}
      {focalGuide&&pathname===focalGuide.path&&currentScope()===focalGuide.scope&&guideAllowed(GUIDE_BY_ID.get(focalGuide.id)!,currentGuideAccess())&&
        <FocalGuide guide={GUIDE_BY_ID.get(focalGuide.id)!} title={focalGuide.title} body={focalGuide.body} selector={focalGuide.selector} onClose={()=>setFocalGuide(null)}/>}
      {!open && (
        <button
          type="button"
          onClick={openPanel}
          aria-label={t("support_open")}
          title={t("support_open")}
          className="fixed right-3 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/15 transition hover:-translate-y-0.5 hover:shadow-xl md:bottom-5 md:right-5 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] print:hidden"
          data-tour="support-chat"
          data-support-fab=""
        >
          <MessageCircleQuestion className="h-6 w-6" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-background bg-destructive px-1 text-xs font-semibold text-destructive-foreground">{unread}</span>
          )}
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={t("support_title")}
          className="fixed right-3 z-50 flex h-[min(640px,calc(100dvh-7rem))] w-[calc(100vw-1.5rem)] max-w-[400px] flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200 md:bottom-5 md:right-5 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] print:hidden"
        >
          {/* Encabezado */}
          <div className="bg-primary px-4 pb-4 pt-3.5 text-primary-foreground">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {view === "chat" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="-ml-2 h-9 w-9 shrink-0 p-0 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
                    onClick={() => {
                      setView("help")
                      setHistoryView(null)
                    }}
                    aria-label={t("help_back")}
                    title={t("help_back")}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                )}
                <div className="min-w-0">
                  <p className="text-xs opacity-85">{view === "chat" ? t("support_title") : moduleName ? t("help_you_are_in") : t("support_title")}</p>
                  <p className="truncate text-lg font-semibold leading-tight">
                    {view === "chat" ? t("help_chat_title") : moduleName ? t("help_title_module").replace("{module}", moduleName) : t("help_title_general")}
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 w-9 shrink-0 p-0 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
                onClick={() => setOpen(false)}
                aria-label={t("support_close_panel")}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            {view === "help" && (
              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("help_search_placeholder")}
                  aria-label={t("help_search_placeholder")}
                  className="h-10 rounded-lg border-0 bg-card pl-9 text-sm text-foreground shadow-sm"
                />
              </div>
            )}
          </div>

          {view === "help" ? (
            <>
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm">
                {/* Captura real de la pantalla (las del manual) */}
                {!searching && shot && !shotFailed && (
                  <a href={shotUrl(shot, language)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-border bg-muted" title={t("help_shot_open")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={shotUrl(shot, language)}
                      alt={moduleName ? t("help_shot_alt").replace("{module}", moduleName) : t("help_title_general")}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-cover object-top"
                      onError={() => setShotFailed(true)}
                    />
                  </a>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">{searching ? t("help_results_title") : moduleName ? t("help_faq_title") : t("help_faq_general")}</p>
                  {!helpIndex ? (
                    <div className="flex justify-center py-6">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : helpItems.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">{t("help_no_results")}</p>
                  ) : (
                    helpItems.map((e) => <HelpItem key={`${e.chapterId}-${e.section}`} entry={e} showChapter={searching} />)
                  )}
                </div>

                <GuideCatalogue index={helpIndex} chapters={chapters} profile={guidance.business} access={guidance.access} focused={focusedGuide} path={pathname??""} query={query} preference={guidance.preference} prefSync={guidance.prefSync} onPreference={guidance.setPreference} onSelect={(g,screen)=>void showGuide(g,false,screen)}/>
                <div className="space-y-2">
                  <button type="button" onClick={()=>{setOpen(false);try{sessionStorage.removeItem(JOURNEY_PAUSED_KEY)}catch{};writeJourney(restartJourney(readJourney()??EMPTY_JOURNEY));router.push("/dashboard")}} className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-left hover:bg-muted/50">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-soft text-primary"><Compass className="h-4 w-4"/></span><span className="flex-1 text-sm font-medium">{t("journey_start")}</span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground"/>
                  </button>
                  {context?.tour && (
                    <button type="button" onClick={replayTour} className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-left hover:bg-muted/50">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                        <Compass className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1 font-medium">{t("help_replay_tour")}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  )}
                  <a href={manualHref} target="_blank" rel="noopener noreferrer" className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 hover:bg-muted/50">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                      <BookOpen className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 font-medium">{t("help_manual_pdf")}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </a>
                </div>
              </div>

              {/* ¿Sigues con dudas? */}
              <div className="border-t border-border bg-muted/40 p-3">
                <button type="button" onClick={goToChat} className="flex w-full items-center gap-3 rounded-lg bg-card px-3 py-2.5 text-left shadow-sm ring-1 ring-border hover:ring-primary/40">
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <MessageCircleQuestion className="h-5 w-5" />
                    {unread > 0 && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-card bg-destructive" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{openConversation ? t("help_your_conversation") : t("help_contact_title")}</span>
                    <span className="block truncate text-xs text-muted-foreground">{openConversation ? conversationStatus(openConversation) : t("help_contact_desc")}</span>
                  </span>
                  <span className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{openConversation ? t("help_open") : t("help_contact_button")}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Estado de la conversación */}
              {showThread && conversation && (
                <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
                  {conversation.status === "waiting" ? <Clock className="h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                  <span className="min-w-0 flex-1">{conversationStatus(conversation)}</span>
                  <span className="shrink-0 rounded-md bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">{t(`support_cat_${conversation.category}` as TranslationKey)}</span>
                </div>
              )}

              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm">
                {!historyView && (state?.history?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setHistoryView("list")}
                    className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  >
                    <History className="h-3.5 w-3.5" />
                    {t("support_history_link").replace("{count}", String(state?.history?.length ?? 0))}
                  </button>
                )}
                {historyView === "list" ? (
                  <div className="space-y-2">
                    <button type="button" onClick={() => setHistoryView(null)} className="flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                      <ArrowLeft className="h-3.5 w-3.5" />
                      {t("support_history_back")}
                    </button>
                    <p className="text-sm font-medium text-foreground">{t("support_history_title")}</p>
                    {(state?.history ?? []).map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => openHistoryThread(h.id)}
                        className="w-full rounded-lg border border-border bg-card px-3 py-2 text-left hover:bg-muted/50"
                      >
                        <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span>{formatDate(h.createdAt)} · {t(`support_cat_${h.category}` as TranslationKey)}</span>
                          <span>{h.status === "closed" ? t("support_status_closed") : h.status === "answered" ? t("support_status_answered") : t("support_history_open")}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-sm text-foreground">{h.preview || "—"}</span>
                      </button>
                    ))}
                  </div>
                ) : historyView ? (
                  <div className="space-y-3">
                    <button type="button" onClick={() => setHistoryView("list")} className="flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                      <ArrowLeft className="h-3.5 w-3.5" />
                      {t("support_history_title")}
                    </button>
                    {historyView.messages.map((m) =>
                      m.sender === "user" ? (
                        <MyBubble key={m.id}>
                          {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                          <Attachments items={m.attachments} />
                          <p className="mt-1 text-right text-xs opacity-75">{formatDateTime(m.created_at)}</p>
                        </MyBubble>
                      ) : (
                        <TeamBubble key={m.id}>
                          <p className="mb-0.5 text-xs font-medium text-muted-foreground">{m.sender === "admin" ? t("support_from_team") : t("support_bot_name")}</p>
                          {m.body && <TranslatedBody body={m.body} translation={m.translation} />}
                          <Attachments items={m.attachments} />
                          <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(m.created_at)}</p>
                        </TeamBubble>
                      ),
                    )}
                    <Button variant="outline" size="sm" className="w-full gap-1.5" disabled={emailing === historyView.conversation.id} onClick={() => emailConversation(historyView.conversation.id)}>
                      {emailing === historyView.conversation.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                      {t("support_email_me")}
                    </Button>
                  </div>
                ) : state && !state.available ? (
                  <TeamBubble>
                    {t("support_unavailable")}{" "}
                    <a className="underline" href="/contacto">
                      {t("help_unavailable_contact")}
                    </a>
                  </TeamBubble>
                ) : !state ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : showThread ? (
                  <>
                    {state.messages.map((m, i) => {
                      const day = formatDate(m.created_at)
                      const newDay = i === 0 || formatDate(state.messages[i - 1].created_at) !== day
                      const mine = m.sender === "user"
                      return (
                        <div key={m.id} className="space-y-3">
                          {newDay && <p className="text-center text-xs text-muted-foreground">{day}</p>}
                          {mine ? (
                            <MyBubble>
                              {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                              <Attachments items={m.attachments} />
                              <p className="mt-1 text-right text-xs opacity-75">{formatDateTime(m.created_at).split(" ").pop()}</p>
                            </MyBubble>
                          ) : (
                            <TeamBubble>
                              <p className="mb-0.5 text-xs font-medium text-muted-foreground">{t("support_from_team")}</p>
                              {m.body && <TranslatedBody body={m.body} translation={m.translation} />}
                              <Attachments items={m.attachments} />
                              <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(m.created_at).split(" ").pop()}</p>
                            </TeamBubble>
                          )}
                        </div>
                      )
                    })}
                    {conversation?.status === "closed" && (
                      <div className="space-y-2">
                        <Button variant="outline" size="sm" className="w-full gap-1.5" disabled={emailing === conversation.id} onClick={() => emailConversation(conversation.id)}>
                          {emailing === conversation.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                          {t("support_email_me")}
                        </Button>
                        <Button variant="outline" size="sm" className="w-full" onClick={() => setStartNew(true)}>
                          {t("support_new_conversation")}
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <TeamBubble>
                      <p className="mb-0.5 text-xs font-medium text-muted-foreground">{t("support_bot_name")}</p>
                      <p>{t("support_bot_greeting")}</p>
                    </TeamBubble>
                    <div className="flex flex-wrap gap-1.5 pl-9">
                      {SUPPORT_CATEGORIES.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setCategory(c.id)
                            window.setTimeout(() => textArea.current?.focus(), 50)
                          }}
                          aria-pressed={category === c.id}
                          className={cn(
                            "min-h-9 rounded-md border px-3 py-1.5 text-xs leading-tight transition-colors",
                            category === c.id ? "border-primary bg-primary text-primary-foreground" : "border-primary/30 bg-primary-soft text-primary hover:border-primary/60",
                          )}
                        >
                          {t(`support_cat_${c.id}` as TranslationKey)}
                        </button>
                      ))}
                    </div>
                    {category && (
                      <TeamBubble>
                        <p>{category === "error" ? t("support_bot_ask_error") : category === "sugerencia" ? t("support_bot_ask_idea") : t("support_bot_ask")}</p>
                      </TeamBubble>
                    )}
                    {suggestions.length > 0 && (
                      <div className="space-y-1.5 pl-9">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <BookOpen className="h-3.5 w-3.5" />
                          {t("support_manual_suggest")}
                        </p>
                        {suggestions.map((s) => (
                          <HelpItem key={`${s.chapterId}-${s.section}`} entry={s} showChapter />
                        ))}
                        <a href={manualHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs underline">
                          <FileText className="h-3.5 w-3.5" />
                          {t("support_manual_download")}
                        </a>
                      </div>
                    )}
                  </>
                )}
                <div ref={bottom} />
              </div>

              {state?.available && canWrite && !historyView && (
                <div className="border-t border-border p-3">
                  {files.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {files.map((f, i) => (
                        <span key={i} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs">
                          <Paperclip className="h-3 w-3 shrink-0" />
                          <span className="truncate">{f.name}</span>
                          <button type="button" aria-label={t("support_attach_remove")} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {askPush && (
                    <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs text-foreground">
                      <span>{t("push_chat_ask")}</span>
                      <span className="flex shrink-0 gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-9 px-2 text-xs"
                          onClick={() => {
                            dismissPushAsk()
                            setAskPush(false)
                          }}
                        >
                          {t("feedback_not_now")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-9 px-2 text-xs"
                          onClick={() => {
                            dismissPushAsk()
                            setAskPush(false)
                            registerDevice("/api/push").catch(() => toast({ title: t("push_error"), variant: "destructive" }))
                          }}
                        >
                          {t("push_chat_yes")}
                        </Button>
                      </span>
                    </div>
                  )}
                  <div className="flex items-end gap-1.5 rounded-lg border border-border bg-background px-1.5 py-1.5 focus-within:ring-2 focus-within:ring-primary/30">
                    <input ref={fileInput} type="file" accept={ATTACHMENT_ACCEPT} multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
                    <Button type="button" variant="ghost" size="sm" className="h-9 w-9 shrink-0 p-0" onClick={() => fileInput.current?.click()} aria-label={t("support_attach")} title={t("support_attach_hint")}>
                      <Paperclip className="h-4 w-4" />
                    </Button>
                    <Textarea
                      ref={textArea}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !sending && window.matchMedia("(pointer: fine)").matches) {
                          e.preventDefault()
                          send()
                        }
                      }}
                      placeholder={t("support_placeholder")}
                      aria-label={t("support_placeholder")}
                      rows={1}
                      maxLength={4000}
                      className="min-h-[36px] flex-1 resize-none border-0 bg-transparent px-1 py-2 text-sm shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                    <Button
                      type="button"
                      size="sm"
                      className="h-9 w-9 shrink-0 rounded-full p-0"
                      onClick={send}
                      disabled={sending || (!draft.trim() && !files.length)}
                      aria-label={showThread ? t("support_send") : t("support_send_to_team")}
                      title={showThread ? t("support_send") : t("support_send_to_team")}
                    >
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </Button>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{showThread ? t("support_attach_hint") : t("support_send_hint")}</span>
                    {showThread && conversation && conversation.status !== "closed" && (
                      <button type="button" className="shrink-0 underline hover:text-foreground" onClick={closeConversation}>
                        {t("support_resolved")}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}

export function Attachments({ items }: { items: SupportAttachment[] | null | undefined }) {
  if (!items?.length) return null
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {items.map((a, i) =>
        /^data:image\/(png|jpe?g|webp|gif);base64,/.test(a.data) ? (
          <a key={i} href={a.data} download={a.name} title={a.name}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.data} alt={a.name} className="h-20 w-20 rounded-md border border-border object-cover" />
          </a>
        ) : (
          <a key={i} href={a.data} download={a.name} className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground underline">
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{a.name}</span>
          </a>
        ),
      )}
    </div>
  )
}

/** Respuesta del equipo en tu idioma, con el original a un toque (docs/252). */
function TranslatedBody({ body, translation }: { body: string; translation?: { text: string } | null }) {
  const { t } = useLanguage()
  const [original, setOriginal] = useState(false)
  if (!translation?.text) return <p className="whitespace-pre-wrap break-words">{body}</p>
  return (
    <>
      <p className="whitespace-pre-wrap break-words">{original ? body : translation.text}</p>
      <button type="button" className="mt-1 text-xs text-muted-foreground underline underline-offset-2" onClick={() => setOriginal((v) => !v)}>
        {original ? t("support_show_translation") : t("support_show_original")}
      </button>
    </>
  )
}
