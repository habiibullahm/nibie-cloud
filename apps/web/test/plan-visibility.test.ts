import { afterEach, describe, expect, it } from "vitest"
import { hideProPlans, visiblePackages, visiblePlans } from "@/lib/plan-visibility"

const previous = process.env.NEXT_PUBLIC_HIDE_PRO_PLANS
afterEach(() => {
  if (previous === undefined) delete process.env.NEXT_PUBLIC_HIDE_PRO_PLANS
  else process.env.NEXT_PUBLIC_HIDE_PRO_PLANS = previous
})

describe("plan visibility", () => {
  const plans = [
    { slug: "beta-starter", name: "Starter Free" },
    { slug: "hosting", name: "Hosting" },
    { slug: "hosting-kredit", name: "Hosting + Kredit AI" },
    { slug: "pro", name: "Pro" },
    { slug: "pro-kredit", name: "Pro + Kredit AI" },
  ]

  it("is on only for the exact value true", () => {
    expect(hideProPlans("true")).toBe(true)
    expect(hideProPlans(" TRUE ")).toBe(true)
    for (const v of ["", "false", "1", "yes"]) expect(hideProPlans(v)).toBe(false)
  })

  it("is off by default when the build variable is unset", () => {
    delete process.env.NEXT_PUBLIC_HIDE_PRO_PLANS
    expect(hideProPlans()).toBe(false)
  })

  it("removes both Pro plans only when enabled, without mutating the input", () => {
    expect(visiblePlans(plans, true).map((p) => p.slug)).toEqual(["beta-starter", "hosting", "hosting-kredit"])
    expect(visiblePlans(plans, false).map((p) => p.slug)).toEqual(plans.map((p) => p.slug))
    expect(plans).toHaveLength(5)
  })

  it("filters hidden package pre-selections with the same switch", () => {
    expect(visiblePackages(true)).toEqual(["Hosting", "Hosting + Kredit AI"])
    expect(visiblePackages(false)).toEqual(["Hosting", "Hosting + Kredit AI", "Pro", "Pro + Kredit AI"])
  })

  it("uses NEXT_PUBLIC_HIDE_PRO_PLANS by default", () => {
    process.env.NEXT_PUBLIC_HIDE_PRO_PLANS = "true"
    expect(visiblePlans(plans).map((p) => p.slug)).not.toContain("pro")
    process.env.NEXT_PUBLIC_HIDE_PRO_PLANS = "false"
    expect(visiblePlans(plans).map((p) => p.slug)).toContain("pro")
  })
})
