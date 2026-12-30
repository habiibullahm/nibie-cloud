import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { Pricing } from "@/components/site/pricing"
import { TrialNotice } from "@/components/site/trial-notice"
import { FREE_TRIAL_DEADLINE, freeTierBadgeText, freeTrialClosed } from "@/lib/site"

describe("end of new free trials", () => {
  it("closes at midnight WIB after 31 December 2026", () => {
    expect(freeTrialClosed(Date.parse("2026-12-31T23:59:59+07:00"))).toBe(false)
    expect(freeTrialClosed(Date.parse("2027-01-01T00:00:00+07:00"))).toBe(true)
  })

  it("names the deadline, the running trials and the paid price in the static page", () => {
    const notice = renderToStaticMarkup(createElement(TrialNotice))
    expect(notice).toContain(FREE_TRIAL_DEADLINE)
    expect(notice).toContain("tetap penuh 14 hari")
    expect(notice).toContain("bulan pertama Rp 10.000, lalu Rp 25.000 per bulan")
    const pricing = renderToStaticMarkup(createElement(Pricing, { headingLevel: "page" }))
    expect(pricing).toContain(FREE_TRIAL_DEADLINE)
    expect(pricing).toContain('id="paket-berbayar"')
    expect(pricing).toMatch(/<div[^>]*hidden=""[^>]*>[\s\S]*Starter Free/)
    expect(pricing).not.toMatch(/id="paket-berbayar" class="[^"]*mt-8/)
  })

  it("drops the trial from the hero badge once closed", () => {
    expect(freeTierBadgeText("Coba gratis 14 hari", { total: 0, remaining: 0 }, true)).toBe("Webapp + Hermes Mobile")
  })
})
