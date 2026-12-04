"use client"

/**
 * Ficha de una cuenta en /admin → «Mensajes con esta persona» (docs/370, pedido del dueño:
 * «haciendo clic sobre el perfil de un usuario ahí pueda yo también ver el historial de todos
 * los mensajes que he mandado»). Reemplaza las secciones separadas de tickets (20 y sin la
 * respuesta) y de chat (20): ahora todo, por fecha, con lo que la persona escribió y lo que se le
 * respondió. Cada chat se abre en Mensajes → Chat.
 */

import { useState } from "react"
import { ChevronDown, LifeBuoy, MessageSquare, MessagesSquare } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { formatDateTime } from "@/lib/date-format"
import { cn } from "@/lib/utils"
import type { TranslationKey } from "@/lib/i18n/translations"
import { messageHistory, repliesSent, type HistoryChat, type HistoryTicket } from "@/lib/admin/message-history"
import { ADMIN_OPEN_CHAT_KEY } from "@/lib/support/board"
import { ADMIN_GO_EVENT } from "@/lib/admin/open-account"

const TICKET_TYPES = new Set(["bug", "sugerencia", "queja", "experiencia"])
const PAGE = 15

export function AccountMessageHistory({ chats, tickets }: { chats: HistoryChat[]; tickets: HistoryTicket[] }) {
  const { t } = useLanguage()
  const [shown, setShown] = useState(PAGE)
  const items = messageHistory(chats, tickets)
  const replies = repliesSent(chats, tickets)

  const openChat = (id: string) => {
    try {
      window.sessionStorage.setItem(ADMIN_OPEN_CHAT_KEY, id)
    } catch {
      /* sin sessionStorage: se abre el tablero y se busca a mano */
    }
    window.dispatchEvent(new CustomEvent(ADMIN_GO_EVENT, { detail: { tab: "buzon", sub: "chat" } }))
  }

  return (
    <section className="space-y-3 rounded-lg border border-border p-4">
      <div className="space-y-1">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <MessagesSquare className="h-4 w-4 text-muted-foreground" />
          {t("admin_insights_msgs_title")} ({items.length})
        </h3>
        <p className="text-xs text-muted-foreground">
          {t("admin_insights_msgs_desc").replace("{chats}", String(chats.length)).replace("{tickets}", String(tickets.length)).replace("{replies}", String(replies))}
        </p>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("admin_insights_msgs_empty")}</p>
      ) : (
        <ol className="space-y-2">
          {items.slice(0, shown).map((item) =>
            item.kind === "chat" ? (
              <ChatItem key={`c-${item.chat.id}`} chat={item.chat} onOpen={() => openChat(item.chat.id)} />
            ) : (
              <TicketItem key={`t-${item.ticket.id ?? item.ticket.created_at}`} ticket={item.ticket} />
            ),
          )}
        </ol>
      )}
      {items.length > shown && (
        <div className="flex justify-center">
          <Button variant="outline" className="h-9" onClick={() => setShown((n) => n + PAGE)}>
            {t("admin_support_history_more")}
          </Button>
        </div>
      )}
    </section>
  )
}

function ChatItem({ chat, onOpen }: { chat: HistoryChat; onOpen: () => void }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  return (
    <li className="rounded-lg border border-border">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-11 w-full items-start gap-3 p-3 text-left hover:bg-muted/40">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <LifeBuoy className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-foreground">
            {t("admin_insights_msgs_chat")} · {t(`support_cat_${chat.category}` as TranslationKey)}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t(`admin_insights_support_status_${chat.status}` as TranslationKey)} · {t("admin_insights_support_messages").replace("{n}", String(chat.messages.length))} · {formatDateTime(chat.lastMessageAt)}
          </span>
        </span>
        <ChevronDown className={cn("mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-border p-3">
          <ul className="max-h-80 space-y-2 overflow-y-auto text-sm">
            {chat.messages.map((m, i) => (
              <li key={i} className={cn("rounded-lg px-3 py-2", m.sender === "admin" ? "ml-6 bg-primary-soft" : "mr-6 bg-muted")}>
                <span className="block text-xs font-medium text-muted-foreground">
                  {t(`admin_insights_support_sender_${m.sender}` as TranslationKey)} · {formatDateTime(m.at)}
                </span>
                <span className="whitespace-pre-wrap break-words text-foreground">
                  {m.body}
                  {m.attachments ? ` 📎 ${m.attachments}` : ""}
                </span>
              </li>
            ))}
          </ul>
          <Button variant="outline" size="sm" className="h-9" onClick={onOpen}>
            {t("admin_insights_msgs_open_chat")}
          </Button>
        </div>
      )}
    </li>
  )
}

function TicketItem({ ticket }: { ticket: HistoryTicket }) {
  const { t } = useLanguage()
  const type = TICKET_TYPES.has(ticket.type) ? t(`contacto_type_${ticket.type}_label` as TranslationKey) : ticket.type
  const reply = (ticket.admin_reply ?? "").trim()
  return (
    <li className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
          <MessageSquare className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">
            {t("admin_insights_msgs_ticket")} · {type}
          </p>
          <p className="text-xs text-muted-foreground">{formatDateTime(ticket.created_at)}</p>
        </div>
      </div>
      <p className="mr-6 whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2 text-sm text-foreground">{ticket.message}</p>
      {reply ? (
        <div className="ml-6 rounded-lg bg-primary-soft px-3 py-2 text-sm">
          <span className="block text-xs font-medium text-muted-foreground">
            {t("admin_insights_msgs_your_reply")}
            {ticket.replied_at ? ` · ${formatDateTime(ticket.replied_at)}` : ""}
          </span>
          <span className="whitespace-pre-wrap break-words text-foreground">{reply}</span>
        </div>
      ) : (
        <p className="ml-6 text-xs text-muted-foreground">{t("admin_insights_msgs_no_reply")}</p>
      )}
    </li>
  )
}
