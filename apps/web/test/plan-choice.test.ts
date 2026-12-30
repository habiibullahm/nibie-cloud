import { describe, expect, it } from "vitest"
import type { Plan } from "@/lib/api/types"
import { alternativePaidPlan, matchPlan, normalizePackageParam, withPackageQuery, withPlanQuery } from "@/lib/plan-choice"

const mk = (id: string, slug: string, name: string, price: number | null, credit: number | null = null, available = true): Plan => ({
  id,
  slug,
  name,
  cpuMillis: 1000,
  memoryMb: 1024,
  storageMb: 10240,
  pids: 512,
  backupRetentionDays: null,
  customDomain: null,
  monthlyPriceIdr: price,
  firstMonthPriceIdr: null,
  includedCreditUsd: credit,
  available,
})

const FREE = mk("p-free", "beta-starter", "Starter Free", null)
const HOSTING = mk("p-host", "hosting", "Hosting", 25_000)
const KREDIT = mk("p-kredit", "hosting-kredit", "Hosting + Kredit AI", 50_000, 1.5)
const PRO = mk("p-pro", "pro", "Pro", 49_000)

describe("normalizePackageParam", () => {
  it("normalizes exact names, case-insensitive names, and slugs against visible packages", () => {
    expect(normalizePackageParam("Hosting + Kredit AI", false)).toBe("Hosting + Kredit AI")
    expect(normalizePackageParam("hosting + kredit ai", false)).toBe("Hosting + Kredit AI")
    expect(normalizePackageParam("hosting-kredit", false)).toBe("Hosting + Kredit AI")
    expect(normalizePackageParam("pro", false)).toBe("Pro")
  })

  it("drops hidden Pro plans and unknown values", () => {
    expect(normalizePackageParam("Pro", true)).toBe("")
    expect(normalizePackageParam("pro-kredit", true)).toBe("")
    expect(normalizePackageParam("Unknown", false)).toBe("")
    expect(normalizePackageParam("", false)).toBe("")
    expect(normalizePackageParam(null, false)).toBe("")
  })
})

describe("matchPlan", () => {
  const plans = [FREE, HOSTING, KREDIT, PRO]
  it("matches by id, case-insensitive slug, or case-insensitive name", () => {
    expect(matchPlan(plans, "p-kredit")?.id).toBe("p-kredit")
    expect(matchPlan(plans, "HOSTING-KREDIT")?.id).toBe("p-kredit")
    expect(matchPlan(plans, "hosting")?.id).toBe("p-host")
    expect(matchPlan(plans, "missing")).toBeUndefined()
    expect(matchPlan(plans, null)).toBeUndefined()
  })
})

describe("alternativePaidPlan", () => {
  it("prefers the recommended available credit plan, else the cheapest available paid plan, excluding the blocked id", () => {
    expect(alternativePaidPlan([FREE, { ...HOSTING, available: false }, KREDIT, PRO], "p-host")?.id).toBe("p-kredit")
    expect(alternativePaidPlan([FREE, HOSTING, { ...KREDIT, available: false }, PRO], "p-kredit")?.id).toBe("p-host")
    expect(alternativePaidPlan([FREE, { ...HOSTING, available: false }, { ...KREDIT, available: false }], "p-host")).toBeNull()
  })
})

describe("query helpers", () => {
  it("appends encoded package or plan params only when non-empty", () => {
    expect(withPackageQuery("/deploy", "Hosting + Kredit AI")).toBe("/deploy?package=Hosting%20%2B%20Kredit%20AI")
    expect(withPackageQuery("/sign-in?foo=1", "Hosting")).toBe("/sign-in?foo=1&package=Hosting")
    expect(withPackageQuery("/sign-in", "")).toBe("/sign-in")
    expect(withPlanQuery("/instances/i1/billing", "p-host")).toBe("/instances/i1/billing?plan=p-host")
    expect(withPlanQuery("/instances/i1/billing", null)).toBe("/instances/i1/billing")
  })
})
