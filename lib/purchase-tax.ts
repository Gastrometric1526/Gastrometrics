/**
 * Impuesto de las compras (docs/439). Al costo entra solo la parte que el negocio no recupera:
 * 100 + 15 cuesta 100 si lo recupera todo, 115 si nada, 107.50 si la mitad.
 *
 * Sin perfil de impuestos no hay regla (`undefined`) y las compras siguen como antes.
 */

import type { TaxProfile } from "@/lib/tax"

/** Parte del impuesto que entra al costo, de 0 a 1. Quien no cobra impuesto no lo recupera. */
export function taxToCostShare(profile: TaxProfile | null | undefined): number | undefined {
  if (!profile) return undefined
  if (!profile.chargesTax || profile.purchaseRecoverable === "none") return 1
  if (profile.purchaseRecoverable === "all") return 0
  return 1 - (profile.purchaseRecoverablePercent ?? 0) / 100
}

/** Lo que cuesta una compra: su valor sin impuesto más el impuesto que no se recupera. */
export function landedCost(net: number, tax: number, share: number): number {
  return Math.round((net + tax * share) * 1e6) / 1e6
}
