/**
 * Costos protegidos en el servidor (docs/381, sigue a docs/304 y a la auditoría de docs/380).
 *
 * Hasta docs/380, un invitado sin «Ver costos, márgenes y precios de compra» (parte
 * `info.costs`) no los veía en pantalla, pero la base le mandaba la fila completa: los precios
 * y costos viajaban a su navegador. Desde aquí, ese invitado lee y escribe por
 * `/api/team/data`, que le entrega los datos SIN costos y, al guardar, conserva los costos
 * que había (decisión del dueño, docs/381: «ver y editar sin costos»).
 *
 * Puro (lo usan la ruta del servidor y las pruebas). Tres partes:
 * - quién ve costos (`memberSeesCosts`, la misma regla que `member_sees_costs` en la base);
 * - qué se recorta al leer (`redactCostData`);
 * - qué conserva el servidor al guardar (`mergeCostlessWrite`).
 */

export { COST_MODULES, memberSeesCosts } from "./team-parts"

// ─── Lectura: qué se recorta ─────────────────────────────────────────────────

/** Tablas que el invitado sin costos lee por el servidor. */
export const COSTLESS_TABLES = [
  "ingredients",
  "recipes",
  "inventory_items",
  "inventory_snapshots",
  "purchase_orders",
  "sales_imports",
  "businesses",
  "products",
] as const
export type CostlessTable = (typeof COSTLESS_TABLES)[number]

export function isCostlessTable(t: unknown): t is CostlessTable {
  return typeof t === "string" && (COSTLESS_TABLES as readonly string[]).includes(t)
}

/** Campos de costo que pueden ir en una línea de receta, de orden o de venta. */
const LINE_KEYS = ["cost", "unitCost", "costPerMeasure", "extension", "costPerUnit", "purchaseCost", "theoreticalCost"]

/** Campos (en cualquier nivel) que se ponen en 0 al leer. */
const COST_KEYS: Record<CostlessTable, string[]> = {
  ingredients: [
    ...LINE_KEYS,
    "purchasePrice",
    "pricePerUnit",
    "weightedAverageCost",
    "lastPurchasePrice",
    "previousPurchasePrice",
    "recipeTotalCost",
    "recipeUnitCost",
    "recipeUnitProfit",
    "recipeContributionMargin",
    "pricePaid",
    "valuePerUnit",
  ],
  recipes: [
    ...LINE_KEYS,
    "totalCost",
    "costPerServing",
    "ingredientsCost",
    "contributionMargin",
    "netProfit",
    "customUnitProfit",
    "publicServices",
    "marketing",
    "operationalCosts",
    "laborCosts",
    "targetFoodCostPercent",
  ],
  // Hoy el producto solo guarda `price`; el resto es por si se agrega (no deja pasar un costo nuevo).
  inventory_items: [...LINE_KEYS, "price", "pricePerUnit", "weightedAverageCost", "lastPurchasePrice", "totalValue"],
  inventory_snapshots: ["price", "totalPrice", "priceAtDate", "previousPrice", "totalValue"],
  purchase_orders: [...LINE_KEYS, "total", "subtotal", "tax", "unitPrice", "totalPrice"],
  sales_imports: [...LINE_KEYS, "totalTheoreticalCost", "packagingCost"],
  products: ["cost"],
  businesses: ["netProfitPercentage", "targetFoodCostPercent", "hourlyRate", "rate", "packagingCost"],
}

/** Partes enteras (todos sus números) que se ponen en 0 al leer. */
const COST_SUBTREES: Partial<Record<CostlessTable, string[]>> = {
  recipes: ["pricingConfig", "originalCosts"],
  inventory_snapshots: ["unitCosts"],
  businesses: ["expenses", "budget", "pricingPercentages"],
}

function zeroNumbers(value: unknown): unknown {
  if (typeof value === "number") return 0
  if (Array.isArray(value)) return value.map(zeroNumbers)
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, zeroNumbers(v)]))
  }
  return value
}

/**
 * Los datos de una fila sin costos: cada campo de costo queda en 0 (no se quita, para que las
 * pantallas no se rompan al leerlo). Los precios de venta no se tocan.
 */
export function redactCostData(table: CostlessTable, data: unknown): unknown {
  const keys = new Set(COST_KEYS[table])
  const subtrees = new Set(COST_SUBTREES[table] ?? [])
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk)
    if (!value || typeof value !== "object") return value
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => {
        if (subtrees.has(k)) return [k, zeroNumbers(v)]
        if (keys.has(k) && typeof v === "number") return [k, 0]
        return [k, walk(v)]
      }),
    )
  }
  return walk(data)
}

// ─── Escritura: qué conserva el servidor ─────────────────────────────────────

type Data = Record<string, unknown>

/**
 * Lo que un invitado sin costos puede cambiar de una receta que ya existe (docs/381): nombre,
 * clasificación, plato, paso, procedimiento, observaciones, notas, foto, presentación y lo que
 * confirma del plato. Los ingredientes, cantidades, rendimiento, costos y precio se quedan como
 * estaban: cambiarlos mueve el costo, y eso lo hace quien ve costos.
 */
const RECIPE_EDITABLE = ["plate", "step", "procedure", "observations", "notes", "image", "presentation", "dietClaims", "updatedAt"]
/** Del servicio de una bebida, solo el texto (vaso, hielo, decoración, método). */
const BEVERAGE_EDITABLE = ["glass", "ice", "garnish", "method"]

/**
 * Lo que puede cambiar de un ingrediente que ya existe: proveedor, notas, alérgenos, tipo,
 * presentación, nombres alternos y pesos de botella. El precio, la unidad, la merma y el
 * vínculo con su subreceta se quedan como estaban.
 */
const INGREDIENT_EDITABLE = ["supplier", "notes", "allergens", "dietOverride", "presentation", "alternativeIds", "bottleWeights"]

function pick(data: Data, keys: string[]): Data {
  return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]))
}

function mergeMetadata(oldData: Data, next: Data): Data | undefined {
  if (!oldData.metadata && !next.metadata) return undefined
  const oldMeta = (oldData.metadata ?? {}) as Data
  const nextMeta = (next.metadata ?? {}) as Data
  return { ...oldMeta, ...pick(nextMeta, ["updatedAt", "version"]) }
}

function withMetadata(data: Data, metadata: Data | undefined): Data {
  return metadata ? { ...data, metadata } : data
}

export class CostlessWriteError extends Error {
  constructor(public code: "create_recipe" | "table" | "lines" | "price") {
    super(code)
  }
}

/**
 * Datos que se guardan cuando escribe un invitado sin costos. `oldData` = lo que hay en la
 * base (null si la fila es nueva). Las ventas no pasan por aquí: sus costos los completa
 * `fillSaleCosts` (lib/sale-costs.ts).
 */
/** Lo que define el costo de una receta: qué lleva, cuánto y cuánto rinde. */
function recipeShape(data: Data): string {
  const lines = Array.isArray(data.ingredients) ? (data.ingredients as Data[]) : []
  return JSON.stringify({
    // Redondeado y sin distinguir vacío de ausente: la pantalla puede normalizar sin cambiar nada.
    lines: lines.map((l) => [l.ingredientId || null, Math.round((Number(l.quantity) || 0) * 1e6), l.unit || null]),
    yieldAmount: Math.round((Number(data.yieldAmount) || 0) * 1e6),
    yieldUnit: data.yieldUnit || null,
  })
}

/** Precio de compra que mandó el navegador. Sin costos llega en 0: otro valor es un intento de cambiarlo. */
function sentPurchasePrice(data: Data): boolean {
  const pricing = (data.pricing ?? {}) as Data
  return ["purchasePrice", "pricePerUnit", "lastPurchasePrice", "weightedAverageCost"].some((k) => Number(pricing[k]) > 0)
}

export function mergeCostlessWrite(table: "recipes" | "ingredients", oldData: Data | null, next: Data): Data {
  if (table === "recipes") {
    if (!oldData) throw new CostlessWriteError("create_recipe")
    // Cambiar ingredientes, cantidades o rendimiento cambia el costo: se rechaza, no se ignora.
    if (recipeShape(oldData) !== recipeShape(next)) throw new CostlessWriteError("lines")
    const merged: Data = withMetadata({ ...oldData, ...pick(next, RECIPE_EDITABLE) }, mergeMetadata(oldData, next))
    if (oldData.beverage && next.beverage && typeof next.beverage === "object") {
      merged.beverage = { ...(oldData.beverage as Data), ...pick(next.beverage as Data, BEVERAGE_EDITABLE) }
    }
    return merged
  }
  // Un ingrediente nuevo sí se crea con su precio (docs/304); después ya no lo ve ni lo cambia.
  if (!oldData) return next
  if (sentPurchasePrice(next)) throw new CostlessWriteError("price")
  if ((next.unit ?? oldData.unit) !== oldData.unit) throw new CostlessWriteError("lines")
  return withMetadata({ ...oldData, ...pick(next, INGREDIENT_EDITABLE) }, mergeMetadata(oldData, next))
}
