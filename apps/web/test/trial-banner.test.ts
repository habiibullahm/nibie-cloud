import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { TrialBanner } from "@/components/app/trial-banner"
import type { Instance, Plan } from "@/lib/api/types"
import { FixedLang } from "@/lib/i18n"
import { cheapestPlan, trialInfo, trialUrgent } from "@/lib/trial"
import { errorMessage } from "@/hooks/use-hermes"
import { ApiError } from "@/lib/api/client"

const DAY = 86_400_000
const NOW = new Date("2026-12-10T05:00:00.000Z").getTime()
const iso = (days: number) => new Date(NOW + days * DAY).toISOString()

const FREE: Plan = {
  id: "plan-free", slug: "free", name: "Free", cpuMillis: 500, memoryMb: 1024, storageMb: 5120, pids: 256,
  backupRetentionDays: null, customDomain: null, monthlyPriceIdr: null, firstMonthPriceIdr: null, includedCreditUsd: null, available: true,
}
const KREDIT: Plan = { ...FREE, id: "plan-kredit", slug: "hosting-kredit", name: "Hosting + Kredit AI", monthlyPriceIdr: 50_000, includedCreditUsd: 2 }
const HOSTING: Plan = { ...FREE, id: "plan-hosting", slug: "hosting", name: "Hosting", monthlyPriceIdr: 25_000 }

const instance = (o: Partial<Instance> = {}): Instance => ({
  id: "inst-1", tenantId: "t", name: "agent", planId: FREE.id, status: "ACTIVE", statusReason: null, accessUrl: null,
  createdAt: iso(-3), trialEndsAt: iso(11), trialDataUntil: iso(25), ...o,
})

const render = (lang: "en" | "id", i: Instance, plans?: Plan[]) =>
  renderToStaticMarkup(createElement(FixedLang, { value: lang }, createElement(TrialBanner, { instance: i, plans, now: NOW })))

describe("trialInfo", () => {
  it("is null without a trial end, and for a deleted instance", () => {
    expect(trialInfo(instance({ trialEndsAt: null, trialDataUntil: null }), NOW)).toBeNull()
    expect(trialInfo(instance({ status: "DELETED" }), NOW)).toBeNull()
    expect(trialInfo(instance({ status: "DELETING" }), NOW)).toBeNull()
  })

  it("counts whole days left, rounded up, while the trial runs", () => {
    expect(trialInfo(instance(), NOW)).toMatchObject({ phase: "running", daysLeft: 11 })
    expect(trialInfo(instance({ trialEndsAt: iso(0.2) }), NOW)).toMatchObject({ phase: "running", daysLeft: 1 })
  })

  it("is ended from the end on", () => {
    expect(trialInfo(instance({ trialEndsAt: iso(-1), trialDataUntil: iso(13) }), NOW)).toMatchObject({ phase: "ended", dataUntil: iso(13) })
    expect(trialInfo(instance({ trialEndsAt: new Date(NOW).toISOString() }), NOW)?.phase).toBe("ended")
  })
})

describe("trialUrgent", () => {
  it("starts three days before the end and stays on after it", () => {
    const urgent = (days: number) => trialUrgent(trialInfo(instance({ trialEndsAt: iso(days) }), NOW)!)
    expect([3.1, 3, 0.2, -1].map(urgent)).toEqual([false, true, true, true])
  })
})

describe("cheapestPlan", () => {
  it("is the cheapest priced plan that is available", () => {
    expect(cheapestPlan([FREE, KREDIT, HOSTING])?.id).toBe(HOSTING.id)
    expect(cheapestPlan([FREE, KREDIT, { ...HOSTING, available: false }])?.id).toBe(KREDIT.id)
    expect(cheapestPlan([FREE])).toBeNull()
    expect(cheapestPlan(undefined)).toBeNull()
  })
})

describe("TrialBanner", () => {
  it("shows the days left and the offer during the trial", () => {
    const html = render("en", instance(), [FREE, KREDIT, HOSTING])
    expect(html).toContain("Free trial ends on")
    expect(html).toContain("(11 days left)")
    expect(html).toContain("Hosting costs")
    expect(html).toContain("25.000")
    expect(html).toContain("Keep it running")
    expect(html).toContain('href="/instances/inst-1/billing"')
  })

  it("names the first month price while this account still gets it, before and after the end", () => {
    const promo = { ...HOSTING, firstMonthPriceIdr: 10_000 }
    for (const i of [instance(), instance({ status: "STOPPED", trialEndsAt: iso(-1), trialDataUntil: iso(13) })]) {
      const html = render("id", i, [FREE, KREDIT, promo]).replace(/\u00a0/g, " ")
      expect(html).toContain("Hosting · Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan")
    }
  })

  it("still names the days when the offer is not known yet", () => {
    const html = render("en", instance(), undefined)
    expect(html).toContain("(11 days left)")
    expect(html).toContain("Keep it running")
    expect(html).not.toContain("costs")
  })

  it("says less than a day in the last day", () => {
    expect(render("en", instance({ trialEndsAt: iso(0.2) }), [FREE, HOSTING])).toContain("less than a day left")
  })

  it("shows the stopped text and the Continue link after the end", () => {
    const html = render("en", instance({ status: "STOPPED", trialEndsAt: iso(-1), trialDataUntil: iso(13) }), [FREE, KREDIT, HOSTING])
    expect(html).toContain("Your free trial has ended. The agent is stopped and your data is kept until")
    expect(html).toContain("Continue with Hosting")
    expect(html).toContain('href="/instances/inst-1/billing?plan=plan-hosting"')
    expect(html).not.toContain("days left")
  })

  it("withdraws restoration at the retention deadline without claiming deletion", () => {
    const html = render("en", instance({ status: "STOPPED", trialEndsAt: iso(-14), trialDataUntil: iso(0) }), [FREE, HOSTING])
    expect(html).toContain("retention period has ended")
    expect(html).not.toMatch(/href=|deleted|Continue with/)
  })

  it("falls back to a plain link when no plan can be offered", () => {
    const html = render("en", instance({ status: "STOPPED", trialEndsAt: iso(-1), trialDataUntil: iso(13) }), [FREE])
    expect(html).toContain("See paid plans")
  })

  it("renders nothing when trialEndsAt is null", () => {
    expect(render("en", instance({ trialEndsAt: null, trialDataUntil: null }), [FREE, HOSTING])).toBe("")
  })

  it("reads right in Indonesian", () => {
    const running = render("id", instance(), [FREE, HOSTING])
    expect(running).toContain("Uji coba gratis berakhir pada")
    expect(running).toContain("sisa 11 hari")
    expect(running).toContain("Tetap jalankan")
    const ended = render("id", instance({ status: "STOPPED", trialEndsAt: iso(-1), trialDataUntil: iso(13) }), [FREE, HOSTING])
    expect(ended).toContain("Uji coba gratis kamu sudah berakhir")
    expect(ended).toContain("Lanjutkan dengan Hosting")
    expect(`${running}${ended}`).not.toMatch(/[–—]/)
  })
})

describe("trial error codes", () => {
  it("maps free_trial_ended and free_trial_used to plain text", () => {
    expect(errorMessage(new ApiError(409, "free_trial_ended", "x"), (s) => s)).toBe("Your free trial has ended. Choose a paid plan to keep this instance running.")
    expect(errorMessage(new ApiError(409, "free_trial_used", "x"), (s) => s)).toBe("This account has already used its free trial. Choose a paid plan to continue.")
  })
})
