/** What a plan's monthly AI credit is worth in Rupiah at the AI credit rate; null when the rate or the credit is unknown. */
export function creditValueIdr(creditUsd: number | null, idrPerUsd: number | null): number | null {
  if (creditUsd === null || idrPerUsd === null || creditUsd <= 0 || idrPerUsd <= 0) return null
  return Math.round(creditUsd * idrPerUsd)
}

/** The part of the plan price that pays for hosting once the credit is counted; null when it is unknown or not positive. */
export function hostingShareIdr(priceIdr: number | null, creditIdr: number | null): number | null {
  if (priceIdr === null || creditIdr === null) return null
  const share = priceIdr - creditIdr
  return share > 0 ? share : null
}
