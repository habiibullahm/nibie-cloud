import { describe, expect, it } from "vitest"
import { initialPlan } from "../src/app/(app)/deploy/initial-plan"
import type { Plan } from "../src/lib/api"

const plan = (name: string, monthlyPriceIdr: number | null, available = true) => ({ id: name, name, monthlyPriceIdr, available }) as Plan
const KREDIT = plan("Hosting + Kredit AI", 50_000)
const HOSTING = plan("Hosting", 25_000)

describe("initialPlan", () => {
  it("starts on the free trial while it can start", () => {
    expect(initialPlan([KREDIT, HOSTING, plan("Starter Free", null)], null)?.name).toBe("Starter Free")
  })

  it("starts on the cheapest paid plan once the trial is closed, used or full", () => {
    expect(initialPlan([plan("Starter Free", null, false), KREDIT, HOSTING], null)?.name).toBe("Hosting")
  })

  it("keeps the picked plan, also when it is not available", () => {
    expect(initialPlan([plan("Starter Free", null), HOSTING, KREDIT], KREDIT.name)?.name).toBe(KREDIT.name)
    expect(initialPlan([plan("Starter Free", null), plan("Hosting", 25_000, false)], "Hosting")?.available).toBe(false)
  })

  it("has no start when nothing is open", () => {
    expect(initialPlan([plan("Starter Free", null, false), plan("Hosting", 25_000, false)], null)).toBeUndefined()
  })
})
