import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Pricing } from "@/components/site/pricing"
import { StarterFreeStatus } from "@/components/site/free-tier-cta"
import { FREE_TRIAL_DEADLINE } from "@/lib/site"

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe("pricing journey (#222)", () => {
  it("places the first-month promo inside the Hosting card and separates hosting from AI costs", () => {
    const html = renderToStaticMarkup(createElement(Pricing, { headingLevel: "page" }))
    const cards = html.split('data-slot="card"').slice(1)
    expect(cards.length).toBeGreaterThanOrEqual(3)

    const hostingCard = cards.find((c) => c.includes(">Hosting<"))
    const kreditCard = cards.find((c) => c.includes(">Hosting + Kredit AI<"))
    expect(hostingCard).toBeDefined()
    expect(kreditCard).toBeDefined()

    expect(hostingCard!).toContain("Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan")
    expect(hostingCard!).toContain("Harga ini untuk hosting saja. Model gratis Rp 0; model berbayar pakai saldo AI atau API key sendiri.")
    expect(hostingCard!).toContain(`href="/dashboard/register?package=${encodeURIComponent("Hosting")}"`)

    expect(kreditCard!).toContain("Harga mencakup hosting dan kredit AI bulanan di NibieRouter. Sisa kredit tetap di saldo AI.")
    expect(kreditCard!).toContain(`href="/dashboard/register?package=${encodeURIComponent("Hosting + Kredit AI")}"`)
    expect(kreditCard!).not.toContain("Bulan pertama Rp 10.000")

    expect(html).toContain(FREE_TRIAL_DEADLINE)
    expect(html).not.toMatch(/[–—]/)
  })

  it("hides Pro plans when NEXT_PUBLIC_HIDE_PRO_PLANS=true while preserving promo and AI separation", () => {
    vi.stubEnv("NEXT_PUBLIC_HIDE_PRO_PLANS", "true")
    const html = renderToStaticMarkup(createElement(Pricing, { headingLevel: "page" }))
    expect(html).toContain("Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan")
    expect(html).not.toContain(">Pro<")
    expect(html).not.toContain(">Pro + Kredit AI<")
  })

  it("renders no premature closed badge during SSR of StarterFreeStatus", () => {
    const html = renderToStaticMarkup(createElement(StarterFreeStatus))
    expect(html).toBe("")
  })
})
