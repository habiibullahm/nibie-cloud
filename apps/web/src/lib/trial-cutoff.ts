import { useSyncExternalStore } from "react"

/** Last moment a new free trial may start, in words. The backend enforces it (`FREE_TRIAL_CLOSES_AT`); keep both the same. */
export const FREE_TRIAL_DEADLINE = "31 Desember 2026 pukul 23.59 WIB"

/** First instant at which no new Starter Free trial starts; matches backend `FREE_TRIAL_CLOSES_AT`. */
export const FREE_TRIAL_CLOSES_AT = Date.parse("2027-01-01T00:00:00+07:00")

const MAX_TIMEOUT_MS = 2_147_483_647

export function freeTrialClosed(now: number = Date.now()): boolean {
  return now >= FREE_TRIAL_CLOSES_AT
}

/**
 * Notifies subscribers when the local clock crosses the cutoff, including after OS sleep or tab throttling.
 * Distant deadlines are rechecked in chunks to stay within the 32-bit timer limit.
 */
export function subscribeTrialCutoff(onChange: () => void, now: () => number = Date.now): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let notified = freeTrialClosed(now())
  const schedule = () => {
    clearTimeout(timer)
    const remaining = FREE_TRIAL_CLOSES_AT - now()
    if (remaining <= 0) {
      if (!notified) {
        notified = true
        onChange()
      }
      return
    }
    timer = setTimeout(schedule, Math.min(Math.max(1, remaining), MAX_TIMEOUT_MS))
  }
  const onVisible = () => {
    if (document.visibilityState === "visible") schedule()
  }
  if (!notified) schedule()
  window.addEventListener("pageshow", schedule)
  window.addEventListener("focus", schedule)
  document.addEventListener("visibilitychange", onVisible)
  return () => {
    clearTimeout(timer)
    window.removeEventListener("pageshow", schedule)
    window.removeEventListener("focus", schedule)
    document.removeEventListener("visibilitychange", onVisible)
  }
}

/** Whether new Starter Free trials are closed on the client clock (`false` during SSR to match static HTML). */
export function useTrialClosed(): boolean {
  return useSyncExternalStore(subscribeTrialCutoff, () => freeTrialClosed(), () => false)
}
