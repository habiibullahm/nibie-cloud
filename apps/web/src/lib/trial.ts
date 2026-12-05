import type { Instance, Plan } from "./api/types"

const DAY_MS = 86_400_000

export type TrialInfo =
  | { phase: "running"; endsAt: string; dataUntil: string | null; daysLeft: number }
  | { phase: "ended"; endsAt: string; dataUntil: string | null; daysLeft: 0 }

/**
 * Where a free instance stands in its trial, or null when it has none (a paid instance, or a free one created before the
 * trial existed). A deleted instance has nothing left to show.
 */
export function trialInfo(
  instance: Pick<Instance, "trialEndsAt" | "trialDataUntil" | "status">,
  now = Date.now()
): TrialInfo | null {
  if (!instance.trialEndsAt) return null
  if (instance.status === "DELETED" || instance.status === "DELETING") return null
  const left = new Date(instance.trialEndsAt).getTime() - now
  if (left <= 0) return { phase: "ended", endsAt: instance.trialEndsAt, dataUntil: instance.trialDataUntil, daysLeft: 0 }
  return { phase: "running", endsAt: instance.trialEndsAt, dataUntil: instance.trialDataUntil, daysLeft: Math.ceil(left / DAY_MS) }
}

/** True once the trial has ended: the backend refuses start and restart (`free_trial_ended`) until a paid plan is bought. */
export function trialEnded(instance: Pick<Instance, "trialEndsAt" | "trialDataUntil" | "status">, now = Date.now()): boolean {
  return trialInfo(instance, now)?.phase === "ended"
}

/** The cheapest priced plan this account can buy now: what the trial banner offers. Null when none is for sale. */
export function cheapestPlan(plans: Plan[] | undefined): Plan | null {
  const priced = (plans ?? []).filter((p) => p.monthlyPriceIdr !== null && p.available)
  if (priced.length === 0) return null
  return priced.reduce((a, b) => (b.monthlyPriceIdr! < a.monthlyPriceIdr! ? b : a))
}
