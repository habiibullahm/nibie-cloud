import type { Plan } from "@/lib/api"
import { matchPlan } from "@/lib/plan-choice"
import { cheapestPlan } from "@/lib/trial"

/**
 * The plan the form starts on: the one the visitor picked on the landing page (by name, slug, or id),
 * else the free trial while it can start, else the cheapest paid plan for sale.
 * A picked plan that is not available stays the start, so the form says why and offers an alternative.
 */
export function initialPlan(plans: Plan[], picked: string | null): Plan | undefined {
  return matchPlan(plans, picked) ?? plans.find((p) => p.monthlyPriceIdr === null && p.available) ?? cheapestPlan(plans) ?? undefined
}
