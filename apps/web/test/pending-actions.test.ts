import { describe, expect, it } from "vitest"
import type { Instance, InstanceStatus } from "../src/lib/api/types"
import {
  PENDING_STATUS,
  PENDING_TTL_MS,
  canBePreTransition,
  clearPendingAction,
  hasPendingAction,
  isProgressed,
  prunePendingActions,
  reconcilePendingAction,
  recordPendingAction,
  type PendingStorage,
} from "../src/lib/pending-actions"

function memoryStorage(): PendingStorage & { dump(): string | null } {
  const data = new Map<string, string>()
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    dump: () => data.get("nibie.pending-actions") ?? null,
  }
}

const instance = (status: InstanceStatus, updatedAt?: string): Instance => ({
  id: "i1",
  tenantId: "t1",
  name: "agent",
  planId: "p1",
  status,
  statusReason: null,
  accessUrl: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  ...(updatedAt ? { updatedAt } : {}),
  trialEndsAt: null,
  trialDataUntil: null,
})

const marker = (action: "start" | "stop" | "restart" | "delete", sourceStatus: InstanceStatus, sourceUpdatedAt: string | null, at = 1000) => ({
  action,
  status: PENDING_STATUS[action],
  sourceStatus,
  sourceUpdatedAt,
  at,
})

describe("optimistic lifecycle reconciliation", () => {
  it("keeps the optimistic status while a queued job has not changed the server row (delayed queue)", () => {
    const storage = memoryStorage()
    recordPendingAction("i1", marker("stop", "ACTIVE", "T1"), storage)
    const view = reconcilePendingAction("i1", instance("ACTIVE", "T1"), 1500, storage)
    expect(view.status).toBe("STOPPING")
    expect(hasPendingAction("i1", 1500, storage)).toBe(true)
  })

  it("clears the marker and accepts the server state once updatedAt moves (started, completed, or restarted)", () => {
    const storage = memoryStorage()
    recordPendingAction("i1", marker("restart", "ACTIVE", "T1"), storage)
    expect(reconcilePendingAction("i1", instance("STARTING", "T2"), 1500, storage).status).toBe("STARTING")
    expect(hasPendingAction("i1", 1500, storage)).toBe(false)

    recordPendingAction("i1", marker("stop", "ACTIVE", "T1"), storage)
    expect(reconcilePendingAction("i1", instance("STOPPED", "T3"), 1500, storage).status).toBe("STOPPED")
    expect(hasPendingAction("i1", 1500, storage)).toBe(false)
  })

  it("distinguishes a completed restart from a delayed one when both return ACTIVE", () => {
    const storage = memoryStorage()
    const previous = instance("ACTIVE", "T1")
    const serverAfterRestart = instance("ACTIVE", "T2")
    recordPendingAction("i1", marker("restart", "ACTIVE", "T1"), storage)
    expect(isProgressed(previous, serverAfterRestart)).toBe(true)
    expect(reconcilePendingAction("i1", serverAfterRestart, 1500, storage).status).toBe("ACTIVE")
    expect(hasPendingAction("i1", 1500, storage)).toBe(false)
  })

  it("survives a browser refresh through sessionStorage and reconciles on the next poll", () => {
    const storage = memoryStorage()
    recordPendingAction("i1", marker("start", "STOPPED", "T1"), storage)
    // A fresh read simulating a reload sees the marker from storage.
    expect(reconcilePendingAction("i1", instance("STOPPED", "T1"), 2000, storage).status).toBe("STARTING")
    expect(reconcilePendingAction("i1", instance("ACTIVE", "T2"), 3500, storage).status).toBe("ACTIVE")
    expect(storage.dump()).toBeNull()
  })

  it("falls back to source status when updatedAt is absent (older API or mock snapshots)", () => {
    const storage = memoryStorage()
    recordPendingAction("i1", marker("stop", "ACTIVE", null), storage)
    expect(reconcilePendingAction("i1", instance("ACTIVE"), 1500, storage).status).toBe("STOPPING")
    expect(reconcilePendingAction("i1", instance("STOPPED"), 2000, storage).status).toBe("STOPPED")
    expect(hasPendingAction("i1", 2000, storage)).toBe(false)
  })

  it("expires a stuck optimistic status at the TTL and exposes the server row", () => {
    const storage = memoryStorage()
    recordPendingAction("i1", marker("stop", "ACTIVE", "T1", 1000), storage)
    expect(reconcilePendingAction("i1", instance("ACTIVE", "T1"), 1000 + PENDING_TTL_MS + 1, storage).status).toBe("ACTIVE")
    expect(hasPendingAction("i1", 1000 + PENDING_TTL_MS + 1, storage)).toBe(false)
  })

  it("bounds an ambiguous timeout marker by its shorter ttl", () => {
    const storage = memoryStorage()
    recordPendingAction("i1", { ...marker("stop", "ACTIVE", "T1", 1000), ttlMs: 30_000 }, storage)
    expect(hasPendingAction("i1", 31_000, storage)).toBe(true)
    expect(reconcilePendingAction("i1", instance("ACTIVE", "T1"), 31_001, storage).status).toBe("ACTIVE")
    expect(hasPendingAction("i1", 31_001, storage)).toBe(false)
  })

  it("drops markers for instances missing from a fresh list (completed deletion) and expired markers", () => {
    const storage = memoryStorage()
    recordPendingAction("i1", marker("delete", "ACTIVE", "T1", 1000), storage)
    recordPendingAction("i2", marker("stop", "ACTIVE", "T2", 1000), storage)
    prunePendingActions(["i2"], 2000, storage)
    expect(hasPendingAction("i1", 2000, storage)).toBe(false)
    expect(hasPendingAction("i2", 2000, storage)).toBe(true)
    prunePendingActions(["i2"], 1000 + PENDING_TTL_MS + 1, storage)
    expect(hasPendingAction("i2", 1000 + PENDING_TTL_MS + 1, storage)).toBe(false)
  })

  it("clears on an API failure rollback and ignores malformed storage", () => {
    const storage = memoryStorage()
    recordPendingAction("i1", marker("stop", "ACTIVE", "T1"), storage)
    clearPendingAction("i1", storage)
    expect(hasPendingAction("i1", 1500, storage)).toBe(false)
    storage.setItem("nibie.pending-actions", "{bad json")
    expect(reconcilePendingAction("i1", instance("ACTIVE", "T1"), 1500, storage).status).toBe("ACTIVE")
    storage.setItem("nibie.pending-actions", JSON.stringify({ i1: { action: "stop", status: "ACTIVE" } }))
    expect(reconcilePendingAction("i1", instance("ACTIVE", "T1"), 1500, storage).status).toBe("ACTIVE")
  })

  it("only treats expected pre-transition statuses as queueable when no previous cache exists", () => {
    expect(canBePreTransition("stop", "ACTIVE")).toBe(true)
    expect(canBePreTransition("stop", "STOPPED")).toBe(false)
    expect(canBePreTransition("start", "STOPPED")).toBe(true)
    expect(canBePreTransition("delete", "ACTIVE")).toBe(true)
    expect(canBePreTransition("restart", "ACTIVE")).toBe(true)
  })
})
