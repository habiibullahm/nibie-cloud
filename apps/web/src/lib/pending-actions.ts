import type { Instance, InstanceStatus } from "./api/types"

export type PendingAction = "start" | "stop" | "restart" | "delete"

/** The transitional status shown while a queued action waits for its worker. */
export const PENDING_STATUS: Record<PendingAction, InstanceStatus> = {
  start: "STARTING",
  stop: "STOPPING",
  restart: "STARTING",
  delete: "DELETING",
}

/** Upper bound for keeping an optimistic status when the server row never moves (queue stuck or API divergence). */
export const PENDING_TTL_MS = 120_000
const STORAGE_KEY = "nibie.pending-actions"

export interface PendingMarker {
  action: PendingAction
  status: InstanceStatus
  /** Server status/updatedAt snapshot the action was queued from; reconciliation stops once either moves. */
  sourceStatus: InstanceStatus
  sourceUpdatedAt: string | null
  at: number
  /** Optional shorter bound for ambiguous timeout reconciliation; defaults to PENDING_TTL_MS. */
  ttlMs?: number
}

export interface PendingStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

type PendingMap = Record<string, PendingMarker>

const SOURCE_STATUS: Record<PendingAction, ReadonlySet<InstanceStatus>> = {
  start: new Set<InstanceStatus>(["STOPPED"]),
  stop: new Set<InstanceStatus>(["ACTIVE", "DEGRADED"]),
  restart: new Set<InstanceStatus>(["ACTIVE", "DEGRADED", "STOPPED"]),
  delete: new Set<InstanceStatus>(["ACTIVE", "DEGRADED", "STOPPED", "FAILED"]),
}

/** True when the response status can be the pre-transition state of an action (useful when no prior cache exists). */
export function canBePreTransition(action: PendingAction, status: InstanceStatus): boolean {
  return SOURCE_STATUS[action].has(status)
}

function defaultStorage(): PendingStorage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null
  } catch {
    return null
  }
}

function isAction(value: unknown): value is PendingAction {
  return value === "start" || value === "stop" || value === "restart" || value === "delete"
}

function isMarker(value: unknown): value is PendingMarker {
  if (!value || typeof value !== "object") return false
  const m = value as Partial<PendingMarker>
  return (
    isAction(m.action) &&
    m.status === PENDING_STATUS[m.action] &&
    typeof m.sourceStatus === "string" &&
    (m.sourceUpdatedAt === null || typeof m.sourceUpdatedAt === "string") &&
    typeof m.at === "number" &&
    Number.isFinite(m.at) &&
    (m.ttlMs === undefined || (typeof m.ttlMs === "number" && Number.isFinite(m.ttlMs) && m.ttlMs > 0))
  )
}
function expiryOf(marker: PendingMarker): number {
  return marker.at + (marker.ttlMs ?? PENDING_TTL_MS)
}

function readMap(storage: PendingStorage | null): PendingMap {
  if (!storage) return {}
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const out: PendingMap = {}
    for (const [id, value] of Object.entries(parsed)) {
      if (isMarker(value)) out[id] = value
    }
    return out
  } catch {
    return {}
  }
}

function writeMap(map: PendingMap, storage: PendingStorage | null): void {
  if (!storage) return
  try {
    if (Object.keys(map).length === 0) storage.removeItem(STORAGE_KEY)
    else storage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Storage can be unavailable (private mode, quota): optimistic UI still works in memory through query data.
  }
}

export function recordPendingAction(id: string, marker: PendingMarker, storage = defaultStorage()): void {
  const map = readMap(storage)
  map[id] = marker
  writeMap(map, storage)
}

export function clearPendingAction(id: string, storage = defaultStorage()): void {
  const map = readMap(storage)
  if (!(id in map)) return
  delete map[id]
  writeMap(map, storage)
}

export function getPendingAction(id: string, now = Date.now(), storage = defaultStorage()): PendingMarker | null {
  const marker = readMap(storage)[id]
  if (!marker) return null
  if (now > expiryOf(marker)) {
    clearPendingAction(id, storage)
    return null
  }
  return marker
}

export function hasPendingAction(id: string, now = Date.now(), storage = defaultStorage()): boolean {
  return getPendingAction(id, now, storage) !== null
}

/** True when the server row has changed since the pre-action snapshot. */
export function isProgressed(previous: Instance | undefined, next: Instance): boolean {
  if (!previous) return false
  if (previous.status !== next.status) return true
  return previous.updatedAt !== undefined && next.updatedAt !== undefined && previous.updatedAt !== next.updatedAt
}

/**
 * Returns the server instance with the optimistic transitional status only while the row still matches
 * the snapshot taken when the action was queued. On progress, expiry, or missing storage it clears the
 * marker and returns the server state unchanged.
 */
export function reconcilePendingAction(
  id: string,
  instance: Instance,
  now = Date.now(),
  storage = defaultStorage(),
): Instance {
  const marker = getPendingAction(id, now, storage)
  if (!marker) return instance
  const progressed =
    marker.sourceUpdatedAt !== null && instance.updatedAt !== undefined
      ? instance.updatedAt !== marker.sourceUpdatedAt
      : instance.status !== marker.sourceStatus
  if (progressed) {
    clearPendingAction(id, storage)
    return instance
  }
  return { ...instance, status: marker.status }
}

/** Drops markers for instances no longer in the fetched list (deleted or removed) and expired markers. */
export function prunePendingActions(ids: readonly string[], now = Date.now(), storage = defaultStorage()): void {
  const map = readMap(storage)
  const keep = new Set(ids)
  let changed = false
  for (const [id, marker] of Object.entries(map)) {
    if (!keep.has(id) || now > expiryOf(marker)) {
      delete map[id]
      changed = true
    }
  }
  if (changed) writeMap(map, storage)
}
