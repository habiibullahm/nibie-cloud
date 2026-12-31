import { describe, expect, it } from "vitest"
import { startCelebrationCanvas } from "../src/components/app/newyear/celebration-canvas"
import {
  hasDevReplayParam,
  hasSeenNewYear2027,
  isCustomerDashboardPath,
  isWithinNewYear2027Campaign,
  markNewYear2027Seen,
  NEW_YEAR_2027_DISMISS_FADEOUT_MS,
  NEW_YEAR_2027_END_MS,
  NEW_YEAR_2027_FADEOUT_MS,
  NEW_YEAR_2027_START_MS,
  NEW_YEAR_2027_STORAGE_KEY,
  NEW_YEAR_2027_TOTAL_MS,
  resolveNewYear2027Trigger,
} from "../src/lib/new-year-2027"

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null
    },
    setItem(key: string, value: string) {
      map.set(key, String(value))
    },
  }
}

describe("new-year-2027 celebration", () => {
  it("matches January 1-3, 2027 in Asia/Jakarta", () => {
    expect(NEW_YEAR_2027_START_MS).toBe(Date.UTC(2026, 11, 31, 17, 0, 0))
    expect(NEW_YEAR_2027_END_MS).toBe(Date.UTC(2027, 0, 3, 17, 0, 0))

    expect(isWithinNewYear2027Campaign(NEW_YEAR_2027_START_MS - 1)).toBe(false)
    expect(isWithinNewYear2027Campaign(NEW_YEAR_2027_START_MS)).toBe(true)
    expect(isWithinNewYear2027Campaign(Date.parse("2027-01-02T12:00:00+07:00"))).toBe(true)
    expect(isWithinNewYear2027Campaign(NEW_YEAR_2027_END_MS - 1)).toBe(true)
    expect(isWithinNewYear2027Campaign(NEW_YEAR_2027_END_MS)).toBe(false)
    expect(isWithinNewYear2027Campaign(Number.NaN)).toBe(false)
  })

  it("triggers once per browser, skips admin routes, and fails closed when storage throws", () => {
    const inWindow = Date.parse("2027-01-01T09:00:00+07:00")
    const store = memoryStorage()

    expect(isCustomerDashboardPath("/instances")).toBe(true)
    expect(isCustomerDashboardPath("/admin")).toBe(false)
    expect(isCustomerDashboardPath("/admin/customers")).toBe(false)

    expect(resolveNewYear2027Trigger({ nowMs: inWindow, pathname: "/admin", storage: store })).toBeNull()
    expect(resolveNewYear2027Trigger({ nowMs: inWindow, pathname: "/instances", storage: store })).toBe("campaign")

    expect(markNewYear2027Seen(store)).toBe(true)
    expect(store.getItem(NEW_YEAR_2027_STORAGE_KEY)).toBe("1")
    expect(hasSeenNewYear2027(store)).toBe(true)
    expect(resolveNewYear2027Trigger({ nowMs: inWindow, pathname: "/instances", storage: store })).toBeNull()

    const broken = {
      getItem() {
        throw new Error("blocked")
      },
      setItem() {
        throw new Error("blocked")
      },
    }
    expect(hasSeenNewYear2027(broken)).toBe(true)
    expect(markNewYear2027Seen(broken)).toBe(false)
    expect(resolveNewYear2027Trigger({ nowMs: inWindow, pathname: "/instances", storage: broken })).toBeNull()
  })

  it("gates dev replay strictly behind isDev", () => {
    const expired = Date.parse("2027-01-05T00:00:00+07:00")
    const seenStore = memoryStorage({ [NEW_YEAR_2027_STORAGE_KEY]: "1" })

    expect(hasDevReplayParam("?replayNewYear2027=1", true)).toBe(true)
    expect(hasDevReplayParam("?replayNewYear2027=1", false)).toBe(false)
    expect(
      resolveNewYear2027Trigger({
        nowMs: expired,
        pathname: "/instances",
        search: "?replayNewYear2027=1",
        isDev: true,
        storage: seenStore,
      }),
    ).toBe("dev-replay")
    expect(
      resolveNewYear2027Trigger({
        nowMs: expired,
        pathname: "/instances",
        search: "?replayNewYear2027=1",
        isDev: false,
        storage: seenStore,
      }),
    ).toBeNull()
  })

  it("auto-dismisses cleanly at 8 seconds with fade-out", () => {
    expect(NEW_YEAR_2027_TOTAL_MS).toBe(8_000)
    expect(NEW_YEAR_2027_FADEOUT_MS).toBeGreaterThan(0)
    expect(NEW_YEAR_2027_FADEOUT_MS).toBeLessThan(NEW_YEAR_2027_TOTAL_MS)
    expect(NEW_YEAR_2027_DISMISS_FADEOUT_MS).toBeGreaterThan(0)
  })

  it("respects reduced motion (zero RAF) and cleans up frames and listeners on unmount", () => {
    const prevWindow = Object.getOwnPropertyDescriptor(globalThis, "window")
    const listeners = new Map<string, EventListenerOrEventListenerObject>()
    const mockWindow = {
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 2,
      addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
        listeners.set(type, fn)
      },
      removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
        if (listeners.get(type) === fn) listeners.delete(type)
      },
    }

    let clearCount = 0
    let strokeCount = 0
    const ctx = {
      globalCompositeOperation: "source-over",
      globalAlpha: 1,
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      lineCap: "butt",
      setTransform() {},
      clearRect() {
        clearCount++
      },
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      ellipse() {},
      fill() {},
      fillRect() {},
      stroke() {
        strokeCount++
      },
      createRadialGradient() {
        return { addColorStop() {} }
      },
    }

    const canvas = {
      width: 0,
      height: 0,
      getBoundingClientRect() {
        return { width: 1280, height: 720 }
      },
      getContext(kind: string) {
        return kind === "2d" ? ctx : null
      },
    } as unknown as HTMLCanvasElement

    try {
      Object.defineProperty(globalThis, "window", { configurable: true, value: mockWindow })

      let rafCalls = 0
      const stopReduced = startCelebrationCanvas(canvas, {
        reducedMotion: true,
        durationMs: 8000,
        scheduler: {
          requestFrame() {
            rafCalls++
            return rafCalls
          },
          cancelFrame() {},
          now: () => 0,
        },
      })
      expect(rafCalls).toBe(0)
      expect(strokeCount).toBeGreaterThan(0)
      expect(listeners.has("resize")).toBe(true)
      stopReduced()
      expect(listeners.has("resize")).toBe(false)

      let nextId = 1
      let scheduledCb: FrameRequestCallback | null = null
      let cancelledId: number | null = null
      let clock = 100
      const stopAnimated = startCelebrationCanvas(canvas, {
        reducedMotion: false,
        durationMs: 8000,
        scheduler: {
          requestFrame(cb) {
            scheduledCb = cb
            return nextId++
          },
          cancelFrame(id) {
            cancelledId = id
          },
          now: () => clock,
        },
      })
      expect(typeof scheduledCb).toBe("function")
      clock = 200
      scheduledCb!(clock)
      clock = 232
      scheduledCb!(clock)
      const activeFrameId = nextId - 1
      const clearsBeforeStop = clearCount

      stopAnimated()
      expect(cancelledId).toBe(activeFrameId)
      expect(listeners.has("resize")).toBe(false)
      expect(clearCount).toBeGreaterThan(clearsBeforeStop)
    } finally {
      if (prevWindow) Object.defineProperty(globalThis, "window", prevWindow)
      else Reflect.deleteProperty(globalThis, "window")
    }
  })
})
