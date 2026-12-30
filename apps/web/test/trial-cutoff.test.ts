import { afterEach, describe, expect, it, vi } from "vitest"
import { FREE_TRIAL_CLOSES_AT, freeTrialClosed, subscribeTrialCutoff } from "../src/lib/trial-cutoff"

function makeWindow() {
  const winListeners = new Map<string, Set<() => void>>()
  const docListeners = new Map<string, Set<() => void>>()
  const doc = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (type: string, fn: () => void) => {
      const set = docListeners.get(type) ?? new Set()
      set.add(fn)
      docListeners.set(type, set)
    },
    removeEventListener: (type: string, fn: () => void) => {
      docListeners.get(type)?.delete(fn)
    },
  }
  const win = {
    addEventListener: (type: string, fn: () => void) => {
      const set = winListeners.get(type) ?? new Set()
      set.add(fn)
      winListeners.set(type, set)
    },
    removeEventListener: (type: string, fn: () => void) => {
      winListeners.get(type)?.delete(fn)
    },
  }
  vi.stubGlobal("window", win)
  vi.stubGlobal("document", doc)
  return {
    doc,
    emitWin: (type: string) => winListeners.get(type)?.forEach((fn) => fn()),
    emitDoc: (type: string) => docListeners.get(type)?.forEach((fn) => fn()),
    count: () =>
      [...winListeners.values(), ...docListeners.values()].reduce((sum, s) => sum + s.size, 0),
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("trial cutoff", () => {
  it("closes exactly at 2027-01-01T00:00:00+07:00", () => {
    expect(freeTrialClosed(FREE_TRIAL_CLOSES_AT - 1)).toBe(false)
    expect(freeTrialClosed(FREE_TRIAL_CLOSES_AT)).toBe(true)
  })

  it("fires when a scheduled timer crosses midnight WIB", () => {
    vi.useFakeTimers()
    makeWindow()
    const now = Date.parse("2026-12-31T23:58:00+07:00")
    vi.setSystemTime(now)
    const onChange = vi.fn()
    const unsubscribe = subscribeTrialCutoff(onChange)
    vi.advanceTimersByTime(119_999)
    expect(onChange).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onChange).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it("chunks distant deadlines without firing early", () => {
    vi.useFakeTimers()
    makeWindow()
    vi.setSystemTime(FREE_TRIAL_CLOSES_AT - 2_500_000_000)
    const onChange = vi.fn()
    const unsubscribe = subscribeTrialCutoff(onChange)
    vi.advanceTimersByTime(2_147_483_647)
    expect(onChange).not.toHaveBeenCalled()
    vi.advanceTimersByTime(352_516_353)
    expect(onChange).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it("rechecks on focus, pageshow, and visibilitychange after sleep and cleans up listeners", () => {
    vi.useFakeTimers()
    const env = makeWindow()
    vi.setSystemTime(FREE_TRIAL_CLOSES_AT - 10_000)
    const onFocus = vi.fn()
    const unsubFocus = subscribeTrialCutoff(onFocus)
    expect(env.count()).toBe(3)
    vi.setSystemTime(FREE_TRIAL_CLOSES_AT + 1_000)
    env.emitWin("focus")
    expect(onFocus).toHaveBeenCalledTimes(1)
    unsubFocus()
    expect(env.count()).toBe(0)

    vi.setSystemTime(FREE_TRIAL_CLOSES_AT - 10_000)
    const onPageShow = vi.fn()
    const unsubPageShow = subscribeTrialCutoff(onPageShow)
    vi.setSystemTime(FREE_TRIAL_CLOSES_AT + 1_000)
    env.emitWin("pageshow")
    expect(onPageShow).toHaveBeenCalledTimes(1)
    unsubPageShow()

    vi.setSystemTime(FREE_TRIAL_CLOSES_AT - 10_000)
    const onVisible = vi.fn()
    const unsubVisible = subscribeTrialCutoff(onVisible)
    vi.setSystemTime(FREE_TRIAL_CLOSES_AT + 1_000)
    env.doc.visibilityState = "hidden"
    env.emitDoc("visibilitychange")
    expect(onVisible).not.toHaveBeenCalled()
    env.doc.visibilityState = "visible"
    env.emitDoc("visibilitychange")
    expect(onVisible).toHaveBeenCalledTimes(1)
    unsubVisible()
    expect(env.count()).toBe(0)
  })
})
