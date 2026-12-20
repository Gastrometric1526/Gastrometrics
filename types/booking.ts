/** Encargos (docs/445): pedidos con fecha de entrega, su cliente y lo que ya pagó. */
import type { PaymentMethod, SalesChannel, TicketPayment } from "@/types/sales-import"

/** quote = cotización; los demás, un pedido en firme. */
export type BookingStatus = "quote" | "confirmed" | "preparing" | "ready" | "delivered" | "cancelled"
export type BookingKind = "order" | "event" | "service"

export interface Customer {
  id: string
  name: string
  phone: string
  email: string
  taxId: string
  address: string
  notes: string
  createdAt: string
  updatedAt: string
}

export interface BookingItem {
  id: string
  /** «custom» = cargo escrito a mano (transporte, montaje…), sin receta. */
  sourceType: "recipe" | "menu" | "custom"
  refId: string
  name: string
  quantity: number
  unitPrice: number
  note: string | null
  /** La cantidad sigue al número de personas del evento (docs/447). */
  perGuest?: boolean
}

export interface BookingPayment {
  id: string
  /** deposit = antes de entregar; refund = se devolvió; collection = cobrado después de entregar. */
  kind: "deposit" | "refund" | "collection"
  method: PaymentMethod
  /** Siempre positivo; una devolución resta. */
  amount: number
  /** Día local en que entró o salió (YYYY-MM-DD). */
  day: string
  at: string
}

export interface Booking {
  id: string
  number: number
  kind: BookingKind
  status: BookingStatus
  customerId: string | null
  /** Datos del cliente al guardar: se siguen leyendo si la ficha cambia o se borra. */
  customer: Pick<Customer, "name" | "phone" | "email" | "taxId">
  address: string | null
  dueDate: string
  dueTime: string | null
  channel: SalesChannel
  guests: number | null
  items: BookingItem[]
  discount: number
  payments: BookingPayment[]
  notes: string
  /** Cotización (docs/447): hasta cuándo vale, condiciones y % de anticipo para confirmar. */
  validUntil?: string | null
  terms?: string
  depositPercent?: number
  createdAt: string
  updatedAt: string
  rev?: number
  /**
   * Cómo se entregó. Se guarda ANTES de anotar la venta: si se corta en medio, reintentar usa
   * el mismo día y la misma cuenta, y la venta no se repite.
   */
  sale?: { ticketId: string; day: string; at: string; tip: number; payments: TicketPayment[] }
  cancelled?: { at: string; day: string; /** Anticipo que se quedó el negocio. */ kept: number }
}
