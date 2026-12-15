export interface InventoryItem {
  id: string
  name: string
  category: string
  currentStock: number | null
  minStock: number
  unit: string
  price: number
  netContent?: number
  presentation?: string
  location?: string
  supplier?: string
  lastUpdated: string
  status: "normal" | "low" | "critical"
  // Momento (ISO) en que se fijó currentStock a mano o con un registro — punto de partida
  // del stock teórico (lib/theoretical-stock.ts, docs/134). lastUpdated es texto
  // localizado (toLocaleDateString) y no sirve para comparar fechas.
  stockCountedAt?: string
  // Mercadería sumada al stock desde el último conteo al marcar una orden de compra como
  // «Recibida» (receivePurchaseOrderIntoInventory). El stock teórico la suma; un conteo
  // nuevo la limpia.
  /** Entradas por compra; una devolución al proveedor entra en negativo con kind «return» (docs/322). */
  stockReceipts?: { quantity: number; at: string; kind?: "return" }[]
  // Pérdidas registradas a mano desde el último conteo (docs/283): derrames, botellas
  // rotas, cortesías servidas sin pasar por el POS, vencidos… Ya están restadas de
  // currentStock; el stock teórico las resta y la diferencia del conteo deja de contarlas
  // como faltante. Un conteo nuevo las guarda en el registro (lostSincePrevious) y las limpia.
  stockLosses?: StockLoss[]
}

export type StockLossReason = "spill" | "broken" | "courtesy" | "expired" | "other"

export interface StockLoss {
  /** En la unidad del producto (ml, g, unidad…). */
  quantity: number
  at: string
  reason: StockLossReason
  note?: string
  by?: string
}

export interface InventorySnapshotItem {
  id: string
  // Mercadería recibida (órdenes «Recibida») entre el conteo anterior y este — para que
  // la diferencia vs. el stock teórico no la cuente como sobrante (docs/134).
  receivedSincePrevious?: number
  // Pérdidas registradas desde el registro anterior, por motivo (docs/283).
  lostSincePrevious?: Partial<Record<StockLossReason, number>>
  name: string
  category: string
  quantity: number
  displayQuantity?: number
  unit: string
  price: number
  totalPrice: number
  presentation?: string
  netContent?: number
  priceAtDate?: number
  previousPrice?: number
  supplier?: string
  // Costo por unidad en cada método de valoración el día del conteo (docs/313). Los
  // conteos anteriores no lo tienen y se valoran al precio del envase, como siempre.
  unitCosts?: import("@/lib/inventory-valuation").UnitCosts
}

export interface InventorySnapshot {
  id: string
  date: string
  type: "initial" | "final" | "purchase"
  // En español porque así los escriben y comparan register-inventory-modal.tsx (al
  // guardar) y history-view.tsx (al filtrar) — a diferencia de `type` arriba, acá
  // escritor y lectores ya coincidían entre sí, solo el tipo declarado estaba desfasado.
  periodicity?: "diario" | "semanal" | "mensual"
  period?: "daily" | "weekly" | "monthly" // alias legado, ver register-inventory-modal.tsx
  division?: string
  /** Conteo de una estación (docs/424); `division` lleva su nombre. */
  stationId?: string
  notes?: string
  inventoryMode?: "metric" | "presentation"
  modifiedItems: number
  totalValue: number
  items?: InventorySnapshotItem[]
  dateRange?: { start: string; end: string }
  createdBy?: string
  createdAt?: string
}

export interface InventorySession {
  id: string
  date: string
  type: "initial" | "final" | "purchase"
  periodicity?: "daily" | "weekly" | "monthly"
  division: string
  items: InventorySessionItem[]
  totalValue: number
}

export interface InventorySessionItem {
  id: string
  name: string
  category: string
  quantity: number
  unit: string
  price: number
  totalPrice: number
}

export const categories = [
  "ACEITES",
  "ALCOHOL",
  "AVES",
  "BEBIDAS",
  "CAFÉ",
  "CERDO",
  "CERVEZA DE BARRIL",
  "CERVEZA EMBOTELLADA",
  "CHOCOLATE",
  "GAME",
  "DESECHABLES",
  "DESTILADOS",
  "DULCE",
  "EMBUTIDO",
  "ESENCIA",
  "ESPECIAS",
  "FIDEOS",
  "FLORES",
  "FRUTA",
  "GRANOS",
  "GRASAS",
  "GUARNICIÓN",
  "HARINA",
  "HIERBAS",
  "LÁCTEOS Y DERIVADOS",
  "LEVADURA",
  "MARISCOS",
  "MASA",
  "MOLECULAR",
  "NUECES",
  "OTROS",
  "REFRESCOS Y MIXERS",
  "PESCADO",
  "REPOSTERÍA",
  "RES",
  "SAL",
  "SECOS Y ABARROTES",
  "SIROPES",
  "VEGETAL",
  "VINOS",
] as const

export type Category = (typeof categories)[number]

export const units = ["KILOGRAMO", "LITRO", "UNIDAD"] as const

export type Unit = (typeof units)[number]
