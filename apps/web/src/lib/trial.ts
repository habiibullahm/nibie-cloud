import type { Instance, Plan } from "./api/types"
import { formatDate } from "./format"
import type { T } from "./i18n"
import type { Lang } from "./prefs"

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

/** A passed deadline is not evidence of deletion. Only the backend can confirm it. */
export function retentionPassed(info: TrialInfo | null, now = Date.now()): boolean {
  return info?.phase === "ended" && !!info.dataUntil && Date.parse(info.dataUntil) <= now
}

/** The one sentence that says when the trial ends, or that it ended and until when the data is kept. */
export function trialText(info: TrialInfo, t: T, lang: Lang, now = Date.now()): string {
  if (retentionPassed(info, now)) return t("The data retention period has ended. Check billing for any pending payment.")
  if (info.phase === "ended" && !info.dataUntil) return t("The trial has ended. Check billing for recovery options.")
  if (info.phase === "ended") {
    return t("Your free trial has ended. The agent is stopped and your data is kept until {date}.", {
      date: info.dataUntil ? formatDate(info.dataUntil, lang) : "-",
    })
  }
  const date = formatDate(info.endsAt, lang)
  return info.daysLeft <= 1
    ? t("Free trial ends on {date} (less than a day left).", { date })
    : t("Free trial ends on {date} ({days} days left).", { date, days: info.daysLeft })
}

/** The trial needs a decision now: it ended, or it ends within three days. */
export function trialUrgent(info: TrialInfo): boolean {
  return info.phase === "ended" || info.daysLeft <= 3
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
