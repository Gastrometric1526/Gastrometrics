/**
 * Producto sin receta (docs/438): lo que se vende sin prepararlo. Las recetas y los menús se
 * venden igual que siempre; nadie tiene que convertirlos en producto.
 */
export type ProductKind = "purchased" | "service" | "package"

export interface ProductContent {
  refType: "recipe" | "product"
  refId: string
  /** Cuántas unidades (porciones de la receta o productos) lleva cada paquete. */
  quantity: number
}

export interface Product {
  id: string
  businessId?: string
  name: string
  kind: ProductKind
  price: number
  /** Precio propio en cada canal de venta (docs/446). */
  channelPrices?: Record<string, number>
  /** Comprado: el ingrediente del que sale su costo y su inventario, y cuánto gasta cada venta (en la unidad del ingrediente). */
  ingredientId?: string | null
  quantity?: number
  /** Servicio: costo escrito, opcional. Ausente o 0 = sin costo (nunca «cuesta cero»). */
  cost?: number | null
  /** Paquete: lo que lleva. */
  contents?: ProductContent[]
  /** Impuesto sobre el precio, igual que en una receta (docs/437). */
  taxMode?: "included" | "added"
  isv?: number
  taxCategoryId?: string
  createdAt: string
  updatedAt: string
}
