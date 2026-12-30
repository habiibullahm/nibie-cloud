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

export interface DeployPlanResolution {
  availablePlans: Plan[]
  openPlans: Plan[]
  freePlan: Plan | undefined
  hasPaidPlans: boolean
  freeFull: boolean
  freeClosed: boolean
  pickedFreeQuery: boolean
  initial: Plan | undefined
  selected: Plan | undefined
  plan: Plan | undefined
  fallback: boolean
}

/**
 * Resolves the deploy catalog and active selection safely across the Starter Free cutoff.
 *
 * - Keeps unpriced-only catalogs untouched (`hasPaidPlans === false`, e.g. default mock / T1 seeds).
 * - Hides Starter Free once the server marks it `trial_closed` OR the clock passes cutoff on a priced catalog
 *   (including when a returning user still sees `trial_used` or stale `infrastructure_full`).
 * - Never auto-selects a paid plan when the user started on Starter Free (`hadFreeSelection`) or followed a
 *   retired Starter Free query (`?package=Starter Free` / `?plan=<freeId>`).
 */
export function resolveDeployPlans(
  catalog: Plan[],
  opts: {
    clockClosed: boolean
    pickedQuery: string | null
    planId: string
    hadFreeSelection: boolean
    plansError?: boolean
  }
): DeployPlanResolution {
  const freePlan = catalog.find((p) => p.monthlyPriceIdr === null)
  const hasPaidPlans = catalog.some((p) => p.monthlyPriceIdr !== null)
  const freeClosed = freePlan !== undefined && (freePlan.availability === "trial_closed" || (opts.clockClosed && hasPaidPlans))
  const availablePlans = freeClosed ? catalog.filter((p) => p.monthlyPriceIdr !== null) : catalog
  const openPlans = availablePlans.filter((p) => p.available)
  const freeFull = !freeClosed && freePlan !== undefined && !freePlan.available && freePlan.availability === "infrastructure_full"
  const pickedFreeQuery = freePlan !== undefined && matchPlan([freePlan], opts.pickedQuery) !== undefined
  const blockPaidAutoSelect = !opts.planId && (opts.hadFreeSelection || (freeClosed && pickedFreeQuery))
  const initial = blockPaidAutoSelect ? undefined : initialPlan(availablePlans, opts.pickedQuery)
  const selected = opts.planId
    ? availablePlans.find((p) => p.id === opts.planId)
    : blockPaidAutoSelect
      ? !freeClosed && freePlan
        ? freePlan
        : undefined
      : initial
  const plan = selected?.available && !opts.plansError ? selected : undefined
  const fallback = !opts.planId && !opts.pickedQuery && initial?.monthlyPriceIdr != null
  return { availablePlans, openPlans, freePlan, hasPaidPlans, freeFull, freeClosed, pickedFreeQuery, initial, selected, plan, fallback }
}
