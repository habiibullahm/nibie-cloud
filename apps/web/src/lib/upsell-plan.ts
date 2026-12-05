import type { Plan } from "@/lib/api"

/** A plan that is for sale now and includes monthly AI credit. */
const sellsCredit = (p: Plan) => p.available && p.monthlyPriceIdr !== null && !!p.includedCreditUsd && p.includedCreditUsd > 0

/**
 * The paid plan the dashboard offers a free customer: the Kredit plan (`hosting-kredit`) when it is for sale,
 * else the cheapest priced plan that is for sale and includes AI credit, else none.
 */
export function upsellPlan(plans: Plan[] | undefined): Plan | null {
  const offered = (plans ?? []).filter(sellsCredit)
  const kredit = offered.find((p) => p.slug === "hosting-kredit")
  if (kredit) return kredit
  return offered.reduce<Plan | null>((best, p) => (best === null || p.monthlyPriceIdr! < best.monthlyPriceIdr! ? p : best), null)
}
