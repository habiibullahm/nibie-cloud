import { describe, expect, it } from "vitest"
import { keyForBody, type KeySlot } from "../src/app/(app)/deploy/idempotency-key"

const body = { name: "agent", planId: "p1", model: "m1" }

describe("keyForBody", () => {
  it("reuses the key for an identical body", () => {
    let n = 0
    const next = () => `k${++n}`
    const a: KeySlot = keyForBody(null, body, next)
    expect(keyForBody(a, { ...body }, next)).toBe(a)
    expect(n).toBe(1)
  })

  it.each([{ name: "other" }, { planId: "p2" }, { model: "m2" }, { model: "" }])("issues a new key when %o changes", (change) => {
    let n = 0
    const next = () => `k${++n}`
    const a = keyForBody(null, body, next)
    const b = keyForBody(a, { ...body, ...change }, next)
    expect(b.key).not.toBe(a.key)
  })
})
