// Importación de ventas del POS (ver docs/32). Un archivo importado se guarda como
// un SalesImport con sus líneas ya resueltas (vinculadas a una receta o no). El
// mapeo de columnas y de nombres de plato se guardan aparte, por negocio, para que
// la siguiente importación del mismo POS sea casi de un solo clic.

import type { SaleModifier } from "@/lib/pos-modifiers"

export interface SalesImportLine {
  id: string
  rawDishName: string // el nombre tal como vino del archivo del POS (o el nombre de la receta/menú, en un registro manual)
  recipeId: string | null // receta vinculada, o null si no se pudo/quiso vincular
  // Menú vendido como una sola unidad (docs/90, registro manual sin POS) — nunca lo
  // pone la importación de POS (esa solo conoce recetas). Mutuamente excluyente con
  // recipeId en la práctica, pero no se fuerza a nivel de tipo para no complicar el
  // resto del código que ya asume recipeId como el único vínculo posible.
  menuId?: string | null
  quantity: number
  unitPrice: number | null // precio de venta si el archivo lo trae; si no, se usa el de la receta
  revenue: number // quantity * (unitPrice ?? recipe.unitPrice ?? 0)
  theoreticalCost: number // quantity * recipe.costPerServing (0 si no hay receta vinculada)
  // Fecha real de ESTA línea (ISO), no la del lote. En un registro manual es siempre
  // la fecha única elegida (periodStart === periodEnd). En una importación de POS
  // multi-día, antes se parseaba la columna de fecha por fila solo para calcular el
  // periodStart/periodEnd del lote y luego se descartaba — sin esto no había forma de
  // saber en qué día se vendió cada línea, y por lo tanto no se podía armar un
  // desglose/historial por día. Ausente en datos guardados antes de este campo, o si
  // el POS no traía columna de fecha: el desglose por día cae a periodStart del lote
  // (o importedAt) como aproximación — ver resolveLineDate en lib/sales-analytics.ts.
  date?: string | null
  /**
   * El importe ya viene SIN impuesto (docs/187): las facturas registran el subtotal. Las
   * ventas manuales y del POS llevan el precio de carta, que en el método Food Cost %
   * incluye el ISV. lib/sales-analytics.ts lo pone al leer una importación de factura.
   */
  netOfTax?: boolean
  /**
   * Impuesto del momento de la venta (docs/435, lib/tax.ts): tasa, neto e impuesto. Sin valor =
   * venta anterior, que se calcula con la receta como siempre. `revenue` es lo que pagó el
   * cliente (impuesto incluido), salvo en facturas (`netOfTax`).
   */
  tax?: import("@/lib/tax").SaleTax
  /** Comisión del canal al vender (docs/442): reemplaza la de la receta. Sin valor = la de la receta. */
  commissionPercent?: number
  /** Monto de la comisión cuando no es solo un % de lo pagado (docs/446): sobre el neto o con parte fija. */
  commissionAmount?: number
  /** Cuenta (mesa) a la que pertenece la línea, en un registro manual por mesas (docs/215). */
  ticketId?: string | null
  /**
   * Extras del POS (docs/261), por cada unidad del plato. Su costo ya está sumado en
   * theoreticalCost; el inventario teórico descuenta también sus ingredientes.
   */
  modifiers?: SaleModifier[]
}

/** Dónde se atendió la cuenta (docs/215). */
/** `own_…` = canal propio del negocio (docs/442, lib/sales-channels.ts). */
export type SalesChannel = "dine_in" | "takeaway" | "delivery" | "bar" | `own_${string}`
export type PaymentMethod = "cash" | "card" | "transfer" | "other"

/**
 * Una cuenta de un registro manual (docs/215): mesa, comensales, hora, mesero, forma de
 * pago, descuento y propina. Sus platos son las líneas con su `ticketId`. El descuento ya
 * está restado del `revenue` de esas líneas (repartido en proporción), así Finanzas no
 * cambia; la propina no es venta y solo vive aquí.
 */
export interface SalesTicket {
  id: string
  channel: SalesChannel
  /** Nombre del canal propio al vender (docs/442): se sigue leyendo aunque el canal se borre. */
  channelName?: string
  /** Comisión del canal al vender (docs/442). Sin valor = la de la ficha de cada receta. */
  commissionPercent?: number
  /** Sobre qué se calcula, monto fijo por cuenta y empaque por plato del canal al vender (docs/446). */
  commissionBase?: "net"
  commissionFixed?: number
  packagingCost?: number
  /** «5», «Terraza 2»… null si no aplica (para llevar, domicilio o sin anotar). */
  table: string | null
  guests: number | null
  /** Hora local «HH:MM». */
  time: string | null
  waiter: string | null
  payment: PaymentMethod | null
  /** Pago en varias formas, con anticipos o por cobrar (docs/445). Sin valor = todo con `payment`. */
  payments?: TicketPayment[]
  discount: number
  tip: number
  note?: string | null
  /** Cuenta cobrada en el POS propio (docs/268). */
  pos?: boolean
  /** Venta de un encargo (docs/445). */
  bookingId?: string
  /** POS propio: minutos promedio entre «Mandar a cocina» y «Listo» de sus platos. */
  kitchenMinutes?: number | null
  /**
   * POS propio (docs/275): platos anulados después de mandarlos a cocina. No son líneas de
   * venta (no cuentan en Menu Engineering ni en el cuadre). Los «waste» y «courtesy» gastan
   * ingredientes (inventario teórico) y su costo sale en Reportes.
   */
  voids?: SalesTicketVoid[]
}

/** Una parte del pago de una cuenta (docs/445, lib/ticket-payments.ts). */
export interface TicketPayment {
  /** «credit» = entregado y por cobrar. */
  method: PaymentMethod | "credit"
  /** Con la propina incluida. */
  amount: number
  /** Parte de `amount` que es propina. */
  tip?: number
  /** Anticipo: entró otro día y la caja lo cuenta ese día (`SalesImport.money`). */
  deposit?: true
}

/**
 * Dinero de un encargo que entró o salió de la caja ese día sin ser venta del día (docs/445):
 * anticipo, devolución (negativa) o cobro de algo ya entregado. La venta se anota al entregar.
 */
export interface DayMoney {
  id: string
  bookingId: string
  label: string
  kind: "deposit" | "refund" | "collection"
  method: PaymentMethod
  amount: number
}

export interface SalesTicketVoid {
  name: string
  quantity: number
  reason: "not_made" | "waste" | "courtesy"
  /** Costo total (cantidad × costo con extras). 0 si no se preparó. */
  cost: number
  /** Lo que se dejó de cobrar (cantidad × precio con extras). */
  value: number
  recipeId: string | null
  menuId?: string | null
  /** Extras unidos a una receta, para el inventario teórico. */
  extras?: { recipeId: string | null; quantity: number }[]
}

/** Una salida de efectivo de la caja durante el día (compra de hielo, vuelto a un proveedor…). */
export interface CashPayout {
  id: string
  concept: string
  amount: number
}

/**
 * Cuadre de caja de un día (docs/217): lo contado contra lo anotado en las cuentas. Solo se
 * guardan los datos que escribe la persona; lo esperado se calcula siempre de las cuentas
 * (lib/cash-up.ts), así que editar una cuenta después corrige el cuadre solo.
 */
export interface CashUp {
  /** Fondo inicial de la caja (el cambio con que se abrió). */
  openingFloat: number
  /** Efectivo contado al cerrar (incluye el fondo). null = no contado. */
  countedCash: number | null
  payouts: CashPayout[]
  /** Total del cierre de lote del datáfono. null = no anotado. */
  terminalTotal: number | null
  /** Transferencias recibidas según el banco o la app. null = no anotado. */
  transferTotal: number | null
  /** Las propinas en efectivo se quedan en la caja (si no, se reparten aparte). */
  cashTipsInDrawer: boolean
  /** Las propinas con tarjeta se cobraron en el datáfono (van dentro de su total). */
  cardTipsInTerminal: boolean
  note: string | null
  closedAt: string
  closedBy: string | null
}

export interface SalesImport {
  /** Versión del registro del día al sumarle cuentas del POS (docs/275): evita que dos aparatos se pisen. */
  posRev?: number
  id: string
  businessId: string
  fileName: string
  importedAt: string
  periodStart: string | null
  periodEnd: string | null
  totalRevenue: number
  totalTheoreticalCost: number
  lineCount: number
  unmatchedDishNames: string[]
  lines: SalesImportLine[]
  // "manual" = registrado a mano desde /estadisticas → Ventas (docs/90, sin POS).
  // "invoice" = generado solo al guardar una Factura (app/facturas/page.tsx,
  // docs/123) — una factura a un cliente ES una venta, y por eso también aparece acá:
  // sin esto, facturar catering/mayoreo quedaría invisible para Finanzas/Menu
  // Engineering/food cost real vs. teórico. Ausente/"pos_import" en todo lo
  // importado antes de esto — se trata como "pos_import" en cualquier lugar que lo
  // lea, para no romper datos ya guardados.
  source?: "pos_import" | "manual" | "invoice"
  // Presente solo cuando source === "invoice" — id de la factura de origen, para
  // poder llevar de vuelta a su PDF desde Estadísticas → Ventas sin tener que
  // adivinar el vínculo por nombre.
  invoiceId?: string
  /** Cuentas por mesa de un registro manual (docs/215). Ausente en registros anteriores. */
  tickets?: SalesTicket[]
  /** Dinero de encargos que pasó por la caja ese día (docs/445). No es venta. */
  money?: DayMoney[]
  /** Cuadre de caja del día (docs/217). Solo en registros manuales. */
  cashUp?: CashUp
}

// Formato de fecha del archivo del POS — necesario porque "03/04/2026" es ambiguo
// (3 de abril o 4 de marzo) y antes se le pasaba tal cual a `new Date(...)`, que en
// el navegador interpreta MM/DD/AAAA sin avisar, dando fechas silenciosamente mal
// para cualquier POS que exporte DD/MM/AAAA (la norma en Centroamérica). "auto"
// detecta el formato mirando los valores reales de la columna (ver detectDateFormat
// en components/pos-sales-import-dialog.tsx); YMD (ISO) nunca es ambiguo así que no
// hace falta elegirlo a mano, pero se guarda igual para que una plantilla con fechas
// ISO no vuelva a preguntar.
export type DateFormatHint = "auto" | "DMY" | "MDY" | "YMD"

// Mapeo de columnas del archivo del POS -> campos que necesitamos. Antes existía una
// sola plantilla por negocio (se sobrescribía en cada importación); ahora puede haber
// varias con nombre ("Toast", "SoftRestaurant") para negocios que usan más de un POS
// o que cambiaron de sistema — ver spec del dueño del proyecto ("las siguientes
// importaciones son casi de un solo clic", ahora por plantilla en vez de por negocio).
export interface POSColumnMapping {
  id: string // id de la plantilla (uuid) — antes no existía, había una sola por negocio
  name: string // nombre elegido por el usuario, p.ej. "Toast" — antes no existía
  businessId: string
  dateColumn: string | null
  dishColumn: string
  quantityColumn: string
  priceColumn: string | null
  /** Columna de modificadores o extras (docs/261), opcional. */
  modifiersColumn?: string | null
  dateFormat?: DateFormatHint
  updatedAt: string
}

// Vínculo aprendido entre un nombre de plato tal como aparece en el POS (normalizado)
// y una receta real — así una vez que el usuario vincula "Hamburguesa Clasica" con
// la receta "Hamburguesa Clásica", las próximas importaciones lo hacen solas.
export interface DishNameMapping {
  businessId: string
  normalizedPosName: string
  recipeId: string
  updatedAt: string
}
