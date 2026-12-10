// Costo promedio ponderado (método de costo móvil) para compras de inventario.
// Extraído de components/inventory/register-inventory-modal.tsx para poder cubrirlo
// con una prueba unitaria directa — la cantidad comprada se infiere como el
// incremento de stock entre lo que había antes de la compra y lo que hay después.
export interface WeightedAverageCostInput {
  previousStock: number
  newStock: number
  purchasePrice: number
  netContent: number
  previousWeightedAverageCost: number | undefined
  previousWeightedAverageQuantity: number
}

export interface WeightedAverageCostResult {
  weightedAverageCost: number | undefined
  weightedAverageQuantity: number
}

export function computeWeightedAverageCost({
  previousStock,
  newStock,
  purchasePrice,
  netContent,
  previousWeightedAverageCost,
  previousWeightedAverageQuantity,
}: WeightedAverageCostInput): WeightedAverageCostResult {
  const purchasedQuantity = Math.max(0, newStock - previousStock)

  if (purchasedQuantity <= 0) {
    return {
      weightedAverageCost: previousWeightedAverageCost,
      weightedAverageQuantity: previousWeightedAverageQuantity,
    }
  }

  const pricePerUnitThisPurchase = purchasePrice / (netContent || 1)

  // Costo promedio móvil (docs/187): lo que había en stock ANTES de la compra, a su costo
  // promedio, más lo comprado a su precio, entre el stock nuevo. BUG CORREGIDO: antes se
  // ponderaba contra TODO lo comprado en la historia (nunca se restaba lo consumido), así
  // que las compras viejas pesaban para siempre y el promedio casi no se movía.
  const onHand = Math.max(0, previousStock)
  const weightedAverageCost =
    onHand > 0 && previousWeightedAverageCost !== undefined
      ? (onHand * previousWeightedAverageCost + purchasedQuantity * pricePerUnitThisPurchase) / (onHand + purchasedQuantity)
      : pricePerUnitThisPurchase

  return {
    weightedAverageCost,
    // Se conserva el campo por compatibilidad: ahora es el stock sobre el que se calculó.
    weightedAverageQuantity: onHand + purchasedQuantity,
  }
}

/**
 * Costo promedio después de devolver al proveedor (auditoría, docs/380): lo devuelto sale del
 * stock a su precio de factura, el inverso de `computeWeightedAverageCost`. Si no queda stock, no
 * hay precio de la devolución o el resultado no tendría sentido (≤ 0, p. ej. si ya se gastó lo
 * barato), el promedio se queda como estaba.
 */
export function weightedAverageAfterReturn({
  stockBefore,
  returned,
  unitCost,
  weightedAverageCost,
}: {
  stockBefore: number
  returned: number
  unitCost: number
  weightedAverageCost: number | undefined
}): number | undefined {
  if (weightedAverageCost === undefined || !(unitCost > 0) || !(returned > 0)) return weightedAverageCost
  const left = stockBefore - returned
  if (!(left > 0)) return weightedAverageCost
  const value = (stockBefore * weightedAverageCost - returned * unitCost) / left
  return value > 0 ? value : weightedAverageCost
}

export interface ReturnPricing {
  weightedAverageCost?: number
  lastPurchasePrice?: number
  /** Último precio de compra antes del actual (docs/380): permite deshacerlo al devolver ese lote. */
  previousPurchasePrice?: number
}

/**
 * Precios de valoración después de una devolución (docs/380): el promedio sin lo devuelto y, si
 * se devuelve un lote al último precio de compra, ese precio vuelve al anterior (si se conoce).
 */
export function pricingAfterReturn<P extends ReturnPricing>(pricing: P, ret: { stockBefore: number; returned: number; unitCost: number }): P {
  const weightedAverageCost = weightedAverageAfterReturn({ ...ret, weightedAverageCost: pricing.weightedAverageCost })
  const undoLast =
    ret.unitCost > 0 &&
    pricing.lastPurchasePrice !== undefined &&
    Math.abs(pricing.lastPurchasePrice - ret.unitCost) < 1e-9 &&
    pricing.previousPurchasePrice !== undefined
  return {
    ...pricing,
    weightedAverageCost,
    ...(undoLast ? { lastPurchasePrice: pricing.previousPurchasePrice, previousPurchasePrice: undefined } : {}),
  }
}
