import { describe, expect, it } from "vitest"
import { initialPlan, resolveDeployPlans } from "../src/app/(app)/deploy/initial-plan"
import type { Plan } from "../src/lib/api"

const plan = (name: string, monthlyPriceIdr: number | null, available = true, availability?: Plan["availability"], slug?: string) =>
  ({ id: name, slug: slug ?? name.toLowerCase().replace(/\s+/g, "-"), name, monthlyPriceIdr, available, availability }) as Plan
const FREE = (available = true, availability: Plan["availability"] = available ? "available" : "trial_closed") =>
  plan("Starter Free", null, available, availability, "beta-starter")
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

describe("resolveDeployPlans", () => {
  it("keeps Starter Free visible with trial_used before cutoff, and hides it on/after cutoff", () => {
    const pre = resolveDeployPlans([FREE(false, "trial_used"), HOSTING, KREDIT], {
      clockClosed: false, pickedQuery: null, planId: "", hadFreeSelection: false,
    })
    expect(pre.freeClosed).toBe(false)
    expect(pre.availablePlans.map((p) => p.name)).toContain("Starter Free")

    const post = resolveDeployPlans([FREE(false, "trial_used"), HOSTING, KREDIT], {
      clockClosed: true, pickedQuery: null, planId: "", hadFreeSelection: false,
    })
    expect(post.freeClosed).toBe(true)
    expect(post.availablePlans.map((p) => p.name)).not.toContain("Starter Free")
    expect(post.selected?.name).toBe("Hosting")
    expect(post.fallback).toBe(true)
  })

  it("suppresses stale infrastructure_full once cutoff passes", () => {
    const res = resolveDeployPlans([FREE(false, "infrastructure_full"), HOSTING, KREDIT], {
      clockClosed: true, pickedQuery: null, planId: "", hadFreeSelection: false,
    })
    expect(res.freeClosed).toBe(true)
    expect(res.freeFull).toBe(false)
    expect(res.availablePlans.map((p) => p.name)).toEqual(["Hosting", "Hosting + Kredit AI"])
  })

  it("never auto-selects a paid plan when an open tab started on Starter Free", () => {
    const preOpen = resolveDeployPlans([FREE(true, "available"), HOSTING, KREDIT], {
      clockClosed: false, pickedQuery: null, planId: "", hadFreeSelection: true,
    })
    expect(preOpen.selected?.name).toBe("Starter Free")
    expect(preOpen.plan?.name).toBe("Starter Free")

    const implicit = resolveDeployPlans([FREE(false, "trial_closed"), HOSTING, KREDIT], {
      clockClosed: true, pickedQuery: null, planId: "", hadFreeSelection: true,
    })
    expect(implicit.selected).toBeUndefined()
    expect(implicit.plan).toBeUndefined()

    const explicit = resolveDeployPlans([FREE(false, "trial_closed"), HOSTING, KREDIT], {
      clockClosed: true, pickedQuery: null, planId: "Starter Free", hadFreeSelection: true,
    })
    expect(explicit.selected).toBeUndefined()
    expect(explicit.plan).toBeUndefined()

    const fullMidSession = resolveDeployPlans([FREE(false, "infrastructure_full"), HOSTING, KREDIT], {
      clockClosed: false, pickedQuery: null, planId: "", hadFreeSelection: true,
    })
    expect(fullMidSession.selected?.name).toBe("Starter Free")
    expect(fullMidSession.plan).toBeUndefined()
    expect(fullMidSession.freeFull).toBe(true)
  })

  it("never auto-selects a paid plan for retired Starter Free query parameters", () => {
    for (const q of ["Starter Free", "beta-starter"]) {
      const res = resolveDeployPlans([FREE(false, "trial_closed"), HOSTING, KREDIT], {
        clockClosed: true, pickedQuery: q, planId: "", hadFreeSelection: false,
      })
      expect(res.freeClosed).toBe(true)
      expect(res.pickedFreeQuery).toBe(true)
      expect(res.selected).toBeUndefined()
      expect(res.plan).toBeUndefined()
    }
    const byPlanId = resolveDeployPlans([FREE(false, "trial_closed"), HOSTING, KREDIT], {
      clockClosed: true, pickedQuery: "Starter Free", planId: "Starter Free", hadFreeSelection: false,
    })
    expect(byPlanId.selected).toBeUndefined()
    expect(byPlanId.plan).toBeUndefined()
  })

  it("preserves picked paid plans after cutoff and reports all paid sold out cleanly", () => {
    const picked = resolveDeployPlans([FREE(false, "trial_closed"), HOSTING, KREDIT], {
      clockClosed: true, pickedQuery: "Hosting + Kredit AI", planId: "", hadFreeSelection: false,
    })
    expect(picked.selected?.name).toBe("Hosting + Kredit AI")
    expect(picked.plan?.name).toBe("Hosting + Kredit AI")

    const soldOut = resolveDeployPlans([FREE(false, "trial_closed"), plan("Hosting", 25_000, false, "sold_out"), plan("Hosting + Kredit AI", 50_000, false, "sold_out")], {
      clockClosed: true, pickedQuery: null, planId: "", hadFreeSelection: false,
    })
    expect(soldOut.openPlans).toHaveLength(0)
    expect(soldOut.plan).toBeUndefined()
  })

  it("leaves unpriced-only catalogs untouched after cutoff", () => {
    const res = resolveDeployPlans([plan("Demo small", null, true, "available")], {
      clockClosed: true, pickedQuery: null, planId: "", hadFreeSelection: false,
    })
    expect(res.hasPaidPlans).toBe(false)
    expect(res.freeClosed).toBe(false)
    expect(res.availablePlans.map((p) => p.name)).toEqual(["Demo small"])
  })
})
