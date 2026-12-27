/** Compact display only; never feed this rounded string into costs or storage. */
export function compactRecipeQuantity(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return ""
  const rounded = Number(value.toFixed(decimals))
  // Do not show a positive amount below the displayed precision as an actual zero.
  if (value > 0 && rounded === 0) return "<" + String(10 ** -decimals)
  return String(Object.is(rounded, -0) ? 0 : rounded)
}
