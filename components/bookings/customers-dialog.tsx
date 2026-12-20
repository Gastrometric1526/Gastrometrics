"use client"

/** Clientes del negocio (docs/445): buscar, corregir sus datos y ver lo que compró y lo que debe. */
import { useMemo, useState } from "react"
import { v4 as uuidv4 } from "uuid"
import { ArrowLeft, ChevronRight, Plus, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/currency"
import { normalizeSearch } from "@/lib/manual-sales"
import { customerSummary } from "@/lib/bookings"
import type { Booking, Customer } from "@/types/booking"

const FIELDS = [
  { key: "name", label: "bk_customer_name", type: "text", max: 80 },
  { key: "phone", label: "bk_phone", type: "tel", max: 30 },
  { key: "email", label: "pos_invoice_email", type: "email", max: 120 },
  { key: "taxId", label: "pos_invoice_tax_id", type: "text", max: 40 },
  { key: "address", label: "bk_address", type: "text", max: 200 },
] as const

export function CustomersDialog({ open, onClose, customers, bookings, totalOf, saving, onSave, onDelete }: {
  open: boolean
  onClose: () => void
  customers: Customer[]
  bookings: Booking[]
  totalOf: (b: Booking) => number
  saving: boolean
  /** true = se guardó. */
  onSave: (c: Customer) => Promise<boolean>
  onDelete: (c: Customer) => Promise<boolean>
}) {
  const { t } = useLanguage()
  const [query, setQuery] = useState("")
  const [edit, setEdit] = useState<Customer | null>(null)
  const list = useMemo(() => {
    const q = normalizeSearch(query)
    return customers.filter((c) => !q || normalizeSearch(`${c.name} ${c.phone} ${c.email}`).includes(q))
  }, [customers, query])
  const exists = !!edit && customers.some((c) => c.id === edit.id)
  const summary = edit && exists ? customerSummary(edit.id, bookings, totalOf) : null
  const blank = (): Customer => {
    const at = new Date().toISOString()
    return { id: uuidv4(), name: query.trim(), phone: "", email: "", taxId: "", address: "", notes: "", createdAt: at, updatedAt: at }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) return
        setEdit(null)
        setQuery("")
        onClose()
      }}
    >
      <DialogContent className="max-h-[92vh] max-w-lg grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{edit ? (exists ? edit.name || t("bk_customers") : t("bk_customer_new")) : t("bk_customers")}</DialogTitle>
          <DialogDescription>{t("bk_customers_desc")}</DialogDescription>
        </DialogHeader>
        {edit ? (
          <>
            {summary && (
              <dl className="grid grid-cols-3 gap-3 border-y border-border py-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">{t("bk_tab")}</dt>
                  <dd className="font-semibold tabular-nums">{summary.bookings}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{t("bk_bought")}</dt>
                  <dd className="break-words font-semibold tabular-nums">{formatCurrency(summary.sold)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{t("bk_owes")}</dt>
                  <dd className="break-words font-semibold tabular-nums">{formatCurrency(summary.owes)}</dd>
                </div>
              </dl>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <label key={f.key} className={`block space-y-1 ${f.key === "address" ? "sm:col-span-2" : ""}`}>
                  <span className="text-sm font-medium">{t(f.label)}</span>
                  <Input type={f.type} maxLength={f.max} value={edit[f.key]} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />
                </label>
              ))}
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-sm font-medium">{t("bk_notes")}</span>
                <Textarea rows={2} maxLength={400} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
              </label>
            </div>
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button variant="outline" onClick={() => setEdit(null)}>
                  <ArrowLeft className="h-4 w-4" />
                  {t("common_back")}
                </Button>
                {exists && (
                  <Button variant="ghost" className="text-destructive" disabled={saving} onClick={async () => (await onDelete(edit)) && setEdit(null)}>
                    <Trash2 className="h-4 w-4" />
                    {t("common_delete")}
                  </Button>
                )}
              </div>
              <Button
                disabled={saving || !edit.name.trim()}
                onClick={async () => (await onSave({ ...edit, name: edit.name.trim(), updatedAt: new Date().toISOString() })) && setEdit(null)}
              >
                {t("common_save")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("bk_customer_search")} aria-label={t("bk_customer_search")} />
              <Button className="shrink-0" onClick={() => setEdit(blank())}>
                <Plus className="h-4 w-4" />
                {t("bk_add")}
              </Button>
            </div>
            {list.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t(customers.length ? "bk_no_results" : "bk_customers_empty")}</p>
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {list.map((c) => {
                  const s = customerSummary(c.id, bookings, totalOf)
                  return (
                    <li key={c.id}>
                      <button type="button" onClick={() => setEdit(c)} className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left hover:bg-accent">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{c.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{c.phone || c.email || "—"}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums">
                          {s.owes > 0 && <span className="text-warning">{t("bk_owes_n").replace("{n}", formatCurrency(s.owes))}</span>}
                          <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
