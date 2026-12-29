import { describe, expect, it } from "vitest"
import type { MobileAccess } from "../src/lib/api/client"
import type { Instance, InstanceStatus, ProviderConfig, TelegramConfig } from "../src/lib/api/types"
import { quickstartDone, quickstartInstance } from "../src/lib/quickstart"

const inst = (id: string, status: InstanceStatus): Instance => ({
  id,
  tenantId: "t",
  name: id,
  planId: "p",
  status,
  statusReason: null,
  accessUrl: null,
  createdAt: "2026-11-19T00:00:00Z",
  trialEndsAt: null,
  trialDataUntil: null,
})

describe("quickstartInstance", () => {
  it("prefers a running instance and skips deleted ones", () => {
    expect(quickstartInstance([inst("a", "DELETED"), inst("b", "STOPPED"), inst("c", "ACTIVE")])?.id).toBe("c")
    expect(quickstartInstance([inst("a", "DELETING"), inst("b", "STOPPED")])?.id).toBe("b")
    expect(quickstartInstance([inst("a", "DELETED")])).toBeNull()
  })
})

describe("quickstartDone", () => {
  const provider = { configured: true } as ProviderConfig
  const tg = (configured: boolean, verified: boolean) => ({ configured, verified, botUsername: "example_bot", restartRequired: false }) as TelegramConfig
  const ready = { status: "READY", instanceRunning: true, url: "https://agent-preview.nibie.app" } as MobileAccess
  const pending = { status: "AUTH_REQUIRED", url: null } as MobileAccess

  it("requires an active runtime and usable provider before opening the webapp", () => {
    const active = inst("a", "ACTIVE")
    for (const status of ["STOPPED", "STARTING", "FAILED", "DEGRADED"] as const) {
      expect(quickstartDone(inst("a", status), provider, undefined, ready).channel).toBe(false)
    }
    expect(quickstartDone({ ...active, trialEndsAt: "2000-01-01T00:00:00Z" }, provider, undefined, ready).channel).toBe(false)
    expect(quickstartDone(active, { ...provider, kind: "byok", status: "error" }, undefined, ready).channel).toBe(false)
    expect(quickstartDone(active, { ...provider, restartRequired: true }, undefined, ready).channel).toBe(false)
    expect(quickstartDone(active, provider, undefined, { ...ready, instanceRunning: false }).channel).toBe(false)
    expect(quickstartDone(active, { ...provider, kind: "byok", status: "connected" }, undefined, ready).channel).toBe(true)
  })

  it("does not open stale or missing Telegram destinations, but keeps an independent working Webapp", () => {
    const active = inst("a", "ACTIVE")
    for (const bot of [{ ...tg(true, true), restartRequired: true }, { ...tg(true, true), botUsername: null }]) {
      expect(quickstartDone(active, provider, bot, pending).channel).toBe(false)
      expect(quickstartDone(active, provider, bot, ready)).toMatchObject({ channel: true, telegram: false })
    }
    expect(quickstartDone(active, provider, undefined, { ...ready, unavailableReason: "node_unsupported" }).channel).toBe(false)
  })

  it("marks nothing done without an instance", () => {
    expect(quickstartDone(null, provider, tg(true, true), ready)).toEqual({
      deploy: false, provider: false, channel: false, telegram: false,
    })
  })

  it("counts Web & Mobile as the primary channel and does not require Telegram", () => {
    const i = inst("a", "ACTIVE")
    expect(quickstartDone(i, undefined, undefined, pending)).toEqual({
      deploy: true, provider: false, channel: false, telegram: false,
    })
    expect(quickstartDone(i, provider, undefined, ready)).toEqual({
      deploy: true, provider: true, channel: true, telegram: false,
    })
  })

  it("keeps existing verified Telegram customers complete when Web & Mobile is not configured", () => {
    const i = inst("a", "ACTIVE")
    expect(quickstartDone(i, provider, tg(true, false), pending).channel).toBe(false)
    expect(quickstartDone(i, provider, tg(true, true), pending)).toEqual({
      deploy: true, provider: true, channel: true, telegram: true,
    })
  })
})
