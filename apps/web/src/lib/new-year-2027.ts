export const NEW_YEAR_2027_STORAGE_KEY = "nibie:cloud:new-year-2027:seen:v1"
export const NEW_YEAR_2027_REPLAY_PARAM = "replayNewYear2027"

// Campaign window: January 1-3, 2027 in Asia/Jakarta (WIB, UTC+07:00).
// End is exclusive midnight at the start of January 4, 2027 WIB.
export const NEW_YEAR_2027_START_MS = Date.parse("2027-01-01T00:00:00+07:00")
export const NEW_YEAR_2027_END_MS = Date.parse("2027-01-04T00:00:00+07:00")

// Auto-dismiss completes at 8 seconds after a smooth 500ms fade-out.
export const NEW_YEAR_2027_TOTAL_MS = 8_000
export const NEW_YEAR_2027_FADEOUT_MS = 500
export const NEW_YEAR_2027_DISMISS_FADEOUT_MS = 220

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function isWithinNewYear2027Campaign(nowMs = Date.now()): boolean {
  return Number.isFinite(nowMs) && nowMs >= NEW_YEAR_2027_START_MS && nowMs < NEW_YEAR_2027_END_MS
}

export function hasSeenNewYear2027(storage?: StorageLike | null): boolean {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (!store) return true
    return store.getItem(NEW_YEAR_2027_STORAGE_KEY) === "1"
  } catch {
    // Fail closed when storage is blocked so we never replay on every navigation.
    return true
  }
}

export function markNewYear2027Seen(storage?: StorageLike | null): boolean {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (!store) return false
    store.setItem(NEW_YEAR_2027_STORAGE_KEY, "1")
    return true
  } catch {
    return false
  }
}

export function hasDevReplayParam(search: string, isDev: boolean): boolean {
  if (!isDev || !search) return false
  const value = new URLSearchParams(search).get(NEW_YEAR_2027_REPLAY_PARAM)
  return value === "1" || value === "true"
}

export function isCustomerDashboardPath(pathname: string): boolean {
  return !pathname.startsWith("/admin")
}

export interface CelebrationEligibilityInput {
  nowMs?: number
  search?: string
  pathname?: string
  isDev?: boolean
  storage?: StorageLike | null
}

export type CelebrationTrigger = "campaign" | "dev-replay" | null

export function resolveNewYear2027Trigger({
  nowMs = Date.now(),
  search = "",
  pathname = "/",
  isDev = false,
  storage,
}: CelebrationEligibilityInput = {}): CelebrationTrigger {
  if (!isCustomerDashboardPath(pathname)) return null
  if (hasDevReplayParam(search, isDev)) return "dev-replay"
  if (!isWithinNewYear2027Campaign(nowMs)) return null
  if (hasSeenNewYear2027(storage)) return null
  return "campaign"
}
