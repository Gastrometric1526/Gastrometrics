"use client"

/** Crear o corregir un encargo (docs/445): cliente, entrega, qué pidió, descuento y anticipo. */
import { useEffect, useMemo, useState } from "react"
import { v4 as uuidv4 } from "uuid"
import { Minus, Plus, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { NumericInput } from "@/components/ui/numeric-input"
import { DateField } from "@/components/ui/date-field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PaymentFields } from "@/components/pos/payment-fields"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/currency"
import { normalizeSearch } from "@/lib/manual-sales"
import { channelLabel, channelOptions, isTableChannel, type ChannelProfile } from "@/lib/sales-channels"
import { withGuests } from "@/lib/bookings"
import { ONE_PAYMENT, type PaymentChoice } from "@/lib/ticket-payments"
import type { PosSellable } from "@/lib/pos-carta"
import type { Booking, BookingItem, BookingKind, Customer } from "@/types/booking"
import type { PaymentMethod, SalesChannel } from "@/types/sales-import"

const KINDS: BookingKind[] = ["order", "event", "service"]

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block min-w-0 space-y-1">
    <span className="text-sm font-medium">{label}</span>
    {children}
  </label>
)

export function BookingEditor({ initial, isNew, onClose, onSave, customers, sellables, priceOf, totalOf, channels, saving, canCharge, canDiscount, margin }: {
  /** null = cerrado. */
  initial: Booking | null
  isNew: boolean
  onClose: () => void
  onSave: (booking: Booking, deposit: { amount: number; method: PaymentMethod } | null) => void
  customers: Customer[]
  sellables: PosSellable[]
  priceOf: (s: PosSellable, channel: SalesChannel) => number
  totalOf: (b: Booking) => number
  channels: ChannelProfile | null
  saving: boolean
  canCharge: boolean
  canDiscount: boolean
  /** Lo que queda (solo para quien ve costos). */
  margin?: (b: Booking) => React.ReactNode
}) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState<Booking | null>(initial)
  const [query, setQuery] = useState("")
  const [more, setMore] = useState(false)
  const [deposit, setDeposit] = useState(0)
  const [choice, setChoice] = useState<PaymentChoice>(ONE_PAYMENT)
  const [tried, setTried] = useState(false)
  useEffect(() => {
    setDraft(initial)
    setQuery("")
    setMore(!!(initial?.customer.email || initial?.customer.taxId))
    setDeposit(0)
    setChoice(ONE_PAYMENT)
    setTried(false)
    // Solo al abrir otro encargo: una lectura nueva no borra lo que se está escribiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.id])

  const results = useMemo(() => {
    const q = normalizeSearch(query)
    return q ? sellables.filter((s) => normalizeSearch(s.name).includes(q)).slice(0, 6) : []
  }, [query, sellables])
  const name = draft?.customer.name ?? ""
  const matches = useMemo(() => {
    const q = normalizeSearch(name)
    return q.length < 2 || draft?.customerId ? [] : customers.filter((c) => normalizeSearch(`${c.name} ${c.phone}`).includes(q)).slice(0, 4)
  }, [name, draft?.customerId, customers])

  if (!draft) return null
  const set = (patch: Partial<Booking>) => setDraft({ ...draft, ...patch })
  const setCustomer = (patch: Partial<Booking["customer"]>) => set({ customer: { ...draft.customer, ...patch } })
  const setItem = (id: string, patch: Partial<BookingItem>) => set({ items: draft.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) })
  const addItem = (s: PosSellable) => {
    const unitPrice = priceOf(s, draft.channel)
    const same = draft.items.find((i) => i.sourceType === s.sourceType && i.refId === s.refId && i.unitPrice === unitPrice && !i.note)
    if (same) setItem(same.id, { quantity: same.quantity + 1 })
    else set({ items: [...draft.items, { id: uuidv4(), sourceType: s.sourceType, refId: s.refId, name: s.name, quantity: 1, unitPrice, note: null }] })
    setQuery("")
  }
  const addCustom = () => {
    set({ items: [...draft.items, { id: uuidv4(), sourceType: "custom", refId: "", name: query.trim(), quantity: 1, unitPrice: 0, note: null }] })
    setQuery("")
  }
  /** Otro canal: los precios de carta pasan a los de ese canal; los escritos a mano se respetan. */
  const changeChannel = (channel: SalesChannel) =>
    set({
      channel,
      items: draft.items.map((i) => {
        const s = sellables.find((x) => x.sourceType === i.sourceType && x.refId === i.refId)
        return s && i.unitPrice === priceOf(s, draft.channel) ? { ...i, unitPrice: priceOf(s, channel) } : i
      }),
    })
  const quote = draft.status === "quote"
  const event = draft.kind === "event"
  const total = totalOf(draft)
  const missingName = !name.trim()
  const invalid = missingName || (!quote && !draft.dueDate) || draft.items.length === 0 || draft.items.some((i) => !i.name.trim())
  const error = tried && invalid ? t(missingName ? "bk_need_name" : !quote && !draft.dueDate ? "bk_need_date" : "bk_need_items") : null
  const options = channelOptions(channels, draft.channel)

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? t(quote ? "bk_quote_new" : "bk_new") : t(quote ? "bk_quote_title" : "bk_edit_title").replace("{n}", String(draft.number))}</DialogTitle>
          <DialogDescription>{t("bk_editor_desc")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("bk_kind_label")}>
            {KINDS.map((k) => (
              <Button key={k} type="button" variant={draft.kind === k ? "selected" : "outline"} aria-pressed={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k, ...(k === "event" ? {} : { guests: null, items: draft.items.map((i) => ({ ...i, perGuest: undefined })) }) })}>
                {t(`bk_kind_${k}` as "bk_kind_order")}
              </Button>
            ))}
          </div>
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">{t("bk_customer")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Field label={t("bk_customer_name")}>
                  <Input value={name} maxLength={80} autoComplete="off" onChange={(e) => set({ customerId: null, customer: { ...draft.customer, name: e.target.value } })} />
                </Field>
                {matches.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {matches.map((c) => (
                      <Button key={c.id} type="button" size="sm" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal text-left" onClick={() => set({ customerId: c.id, customer: { name: c.name, phone: c.phone, email: c.email, taxId: c.taxId }, address: draft.address || c.address || null })}>
                        {[c.name, c.phone].filter(Boolean).join(" · ")}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
              <Field label={t("bk_phone")}>
                <Input type="tel" inputMode="tel" value={draft.customer.phone} maxLength={30} onChange={(e) => setCustomer({ phone: e.target.value })} placeholder={t("ventas_optional")} />
              </Field>
              {more ? (
                <>
                  <Field label={t("pos_invoice_email")}>
                    <Input type="email" inputMode="email" value={draft.customer.email} maxLength={120} onChange={(e) => setCustomer({ email: e.target.value })} placeholder={t("ventas_optional")} />
                  </Field>
                  <Field label={t("pos_invoice_tax_id")}>
                    <Input value={draft.customer.taxId} maxLength={40} onChange={(e) => setCustomer({ taxId: e.target.value })} placeholder={t("ventas_optional")} />
                  </Field>
                </>
              ) : (
                <Button type="button" size="sm" variant="ghost" className="justify-self-start text-muted-foreground" onClick={() => setMore(true)}>
                  <Plus className="h-4 w-4" />
                  {t("bk_more_customer")}
                </Button>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">{t(draft.kind === "order" ? "bk_delivery" : event ? "bk_kind_event" : "bk_kind_service")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("bk_date")}>
                <DateField value={draft.dueDate} onChange={(dueDate) => set({ dueDate })} />
              </Field>
              <Field label={t("bk_time")}>
                <Input type="time" value={draft.dueTime ?? ""} onChange={(e) => set({ dueTime: e.target.value || null })} />
              </Field>
              <div className="space-y-1">
                <span className="text-sm font-medium">{t("bk_channel")}</span>
                <Select value={draft.channel} onValueChange={(v) => changeChannel(v as SalesChannel)}>
                  <SelectTrigger aria-label={t("bk_channel")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {channelLabel(c.id, t as (k: string) => string, channels)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {event && (
              <Field label={t("bk_guests")}>
                <NumericInput value={draft.guests || ""} placeholder="0" onChange={(v) => setDraft(withGuests(draft, v > 0 ? Math.round(v) : null))} />
              </Field>
            )}
            {(event || (draft.channel !== "takeaway" && !isTableChannel(draft.channel))) && (
              <Field label={t(event ? "bk_event_place" : "bk_address")}>
                <Input value={draft.address ?? ""} maxLength={200} onChange={(e) => set({ address: e.target.value || null })} placeholder={t("ventas_optional")} />
              </Field>
            )}
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">{t("bk_items")}</h3>
            <div className="space-y-1.5">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("bk_search")} aria-label={t("bk_search")} />
              {query.trim() && (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {results.map((s) => (
                    <li key={s.key}>
                      <button type="button" onClick={() => addItem(s)} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent">
                        <span className="min-w-0">{s.name}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">{formatCurrency(priceOf(s, draft.channel))}</span>
                      </button>
                    </li>
                  ))}
                  <li>
                    <button type="button" onClick={addCustom} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary hover:bg-accent">
                      <Plus className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 break-words">{t("bk_add_custom").replace("{name}", query.trim())}</span>
                    </button>
                  </li>
                </ul>
              )}
            </div>
            {draft.items.length > 0 && (
              <ul className="divide-y divide-border border-y border-border">
                {draft.items.map((i) => (
                  <li key={i.id} className="space-y-2 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 break-words text-sm font-medium">{i.name}</p>
                      <p className="shrink-0 text-sm font-medium tabular-nums">{formatCurrency(i.quantity * i.unitPrice)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="icon" variant="outline" aria-label={`${t("ventas_less")}: ${i.name}`} disabled={i.quantity <= 1} onClick={() => setItem(i.id, { quantity: i.quantity - 1, perGuest: undefined })}>
                        <Minus className="h-4 w-4" />
                      </Button>
                      <NumericInput className="w-16 text-center" aria-label={`${t("bk_quantity")}: ${i.name}`} value={i.quantity} onChange={(v) => v > 0 && setItem(i.id, { quantity: v, perGuest: undefined })} />
                      <Button type="button" size="icon" variant="outline" aria-label={`${t("ventas_more")}: ${i.name}`} onClick={() => setItem(i.id, { quantity: i.quantity + 1, perGuest: undefined })}>
                        <Plus className="h-4 w-4" />
                      </Button>
                      <NumericInput className="w-28" aria-label={`${t("bk_unit_price")}: ${i.name}`} value={i.unitPrice || ""} placeholder={t("bk_unit_price")} onChange={(v) => setItem(i.id, { unitPrice: v })} />
                      <Button type="button" size="icon" variant="ghost" aria-label={`${t("common_delete")}: ${i.name}`} onClick={() => set({ items: draft.items.filter((x) => x.id !== i.id) })}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    {event && !!draft.guests && (
                      <Button type="button" size="sm" variant={i.perGuest ? "selected" : "outline"} aria-pressed={!!i.perGuest} onClick={() => setItem(i.id, i.perGuest ? { perGuest: undefined } : { perGuest: true, quantity: draft.guests! })}>
                        {t("bk_per_guest")}
                      </Button>
                    )}
                    <Input value={i.note ?? ""} maxLength={160} onChange={(e) => setItem(i.id, { note: e.target.value || null })} placeholder={t("bk_item_note")} aria-label={`${t("bk_item_note")}: ${i.name}`} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            {quote && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("bk_valid_until")}>
                  <DateField value={draft.validUntil ?? ""} onChange={(v) => set({ validUntil: v || null })} />
                </Field>
                <Field label={t("bk_deposit_percent")}>
                  <NumericInput value={draft.depositPercent || ""} placeholder="0" onChange={(v) => set({ depositPercent: Math.min(Math.max(v, 0), 100) || undefined })} />
                </Field>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {canDiscount && (
                <Field label={t("ventas_discount_label")}>
                  <NumericInput value={draft.discount || ""} placeholder="0" onChange={(discount) => set({ discount })} />
                </Field>
              )}
              {isNew && canCharge && !quote && (
                <Field label={t("bk_deposit_now")}>
                  <NumericInput value={deposit || ""} placeholder="0" onChange={setDeposit} />
                </Field>
              )}
            </div>
            {isNew && canCharge && deposit > 0 && <PaymentFields value={choice} onChange={setChoice} total={deposit} allowSplit={false} />}
            {deposit > total && <p className="text-sm text-warning">{t("bk_deposit_over")}</p>}
            {quote && (
              <Field label={t("bk_terms")}>
                <Textarea rows={3} value={draft.terms ?? ""} maxLength={1200} onChange={(e) => set({ terms: e.target.value || undefined })} placeholder={t("bk_terms_placeholder")} />
              </Field>
            )}
            <Field label={t("bk_notes")}>
              <Textarea rows={2} value={draft.notes} maxLength={600} onChange={(e) => set({ notes: e.target.value })} placeholder={t("ventas_optional")} />
            </Field>
          </section>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
          <span className="text-sm text-muted-foreground">{t("ventas_ticket_total")}</span>
          <span className="text-2xl font-bold tabular-nums">{formatCurrency(total)}</span>
        </div>
        {margin?.(draft)}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" onClick={onClose} disabled={saving}>{t("common_cancel")}</Button>
          <Button disabled={saving || deposit > total} onClick={() => (invalid ? setTried(true) : onSave(draft, isNew && deposit > 0 ? { amount: deposit, method: choice.method } : null))}>
            {t("common_save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
