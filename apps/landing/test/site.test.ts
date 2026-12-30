import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { ClosingCta } from "@/components/site/closing-cta"
import { Features } from "@/components/site/features"
import { Hero } from "@/components/site/hero"
import { Pricing } from "@/components/site/pricing"
import { SiteHeader } from "@nibie/ui"
import { UseCases } from "@/components/site/use-cases"
import { CREDIT_AMOUNTS_TEXT, FIRST_MONTH_PLANS, PLANS, PRICING_INTRO, firstMonthLine, formatIdr, formatUsd } from "@/lib/plans"
import { ACCESS_REQUEST_BODY, betaAccessHref, betaSlotsUrl, dashboardBase, freeBetaOpen, freeTierBadgeText, freeTierCtaHref, freeTierCtaLabel, freeTierNote, freeTrialDays, isFreeTierFull, trialLabel, parseBetaSlots, contactEmail, ctaHref, signupOpen, SITE } from "@/lib/site"

describe("dashboardBase", () => {
  it("stays relative by default, as in production", () => {
    expect(dashboardBase(undefined)).toBe("/dashboard")
    expect(SITE.signInUrl).toBe("/dashboard/sign-in")
  })
  it("takes an absolute http(s) URL for local development, without a trailing slash", () => {
    expect(dashboardBase("http://localhost:3500/dashboard/")).toBe("http://localhost:3500/dashboard")
    expect(dashboardBase(" https://cloud.nibie.app/dashboard ")).toBe("https://cloud.nibie.app/dashboard")
  })
  it.each(["", "   ", "/dashboard", "javascript:alert(1)", "ftp://x/dashboard", "http://"])("ignores %j", (raw) => {
    expect(dashboardBase(raw)).toBe("/dashboard")
  })
})

describe("formatIdr", () => {
  it("groups thousands with dots", () => {
    expect(formatIdr(25_000)).toBe("Rp 25.000")
    expect(formatIdr(50_000)).toBe("Rp 50.000")
    expect(formatIdr(75_000)).toBe("Rp 75.000")
    expect(formatIdr(1_250_000)).toBe("Rp 1.250.000")
  })
})

describe("formatUsd", () => {
  it("uses a decimal comma and no trailing zeros", () => {
    expect(formatUsd(1.5)).toBe("1,5")
    expect(formatUsd(2)).toBe("2")
    expect(formatUsd(1.256)).toBe("1,26")
  })
})

describe("plans", () => {
  it("matches the launch prices, with Hosting at Rp 25.000/month", () => {
    const hosting = PLANS.find((p) => p.id === "hosting")
    const bundle = PLANS.find((p) => p.id === "hosting-kredit")
    expect(hosting).toMatchObject({ priceIdr: 25_000, creditUsd: 0, storageGb: 10 })
    expect(bundle).toMatchObject({ priceIdr: 50_000, creditUsd: 1.5 })
  })

  it("matches the Pro plans in deploy/sql/2026-11-23-pro-plans.sql (owner, 2026-11-23)", () => {
    expect(PLANS.find((p) => p.id === "pro")).toMatchObject({ priceIdr: 49_000, creditUsd: 0, cpu: 2, ramGb: 2, storageGb: 20 })
    expect(PLANS.find((p) => p.id === "pro-kredit")).toMatchObject({ priceIdr: 79_000, creditUsd: 2, cpu: 2, ramGb: 2, storageGb: 20 })
    expect(PRICING_INTRO).toBe("Uji coba Starter Free 14 hari bisa dimulai sampai 31 Desember 2026, selama kapasitas server tersedia. Paket berbayar mulai 1 CPU, 1 GB RAM, dan penyimpanan 10 GB di region Jakarta.")
  })

  it("gives only Hosting a first month price, stated from data", () => {
    expect(FIRST_MONTH_PLANS.map((p) => p.id)).toEqual(["hosting"])
    expect(PLANS.find((p) => p.id === "hosting")).toMatchObject({ firstMonthPriceIdr: 10_000 })
    expect(firstMonthLine(PLANS.find((p) => p.id === "hosting")!)).toBe("Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan")
    expect(firstMonthLine(PLANS.find((p) => p.id === "hosting-kredit")!)).toBeNull()
  })

  it("names the credit amounts from the plan data", () => {
    expect(CREDIT_AMOUNTS_TEXT).toBe("$1,5 atau $2")
  })

  it("labels every plan audience honestly for BYOK and included-credit plans", () => {
    expect(PLANS.find((p) => p.id === "hosting")?.audience).toBe("byok")
    expect(PLANS.find((p) => p.id === "pro")?.audience).toBe("byok")
    expect(PLANS.find((p) => p.id === "hosting-kredit")?.audience).toBe("kredit")
    expect(PLANS.find((p) => p.id === "pro-kredit")?.audience).toBe("kredit")
  })
})

describe("contact", () => {
  it("accepts a valid address and trims it", () => {
    expect(contactEmail("  hello@example.com ")).toBe("hello@example.com")
  })

  it.each([undefined, "", "   ", "not-an-email", "a@b", "a b@c.de"])("rejects %j", (raw) => {
    expect(contactEmail(raw)).toBeNull()
  })

  it("falls back to the Kontak page when no email is configured", () => {
    expect(betaAccessHref("Halo", null)).toBe("/kontak")
  })

  it("builds an encoded mailto link when an email is configured", () => {
    expect(betaAccessHref("Minta akses: Hosting + Kredit", "hello@example.com")).toBe(
      `mailto:hello@example.com?subject=Minta%20akses%3A%20Hosting%20%2B%20Kredit&body=${encodeURIComponent(ACCESS_REQUEST_BODY)}`
    )
  })
})

describe("sign-up switch", () => {
  it.each([undefined, "", "true", "1", "yes"])("is open by default and for %j", (raw) => {
    expect(signupOpen(raw)).toBe(true)
  })

  it.each(["false", " FALSE ", "False"])("closes only for %j", (raw) => {
    expect(signupOpen(raw)).toBe(false)
  })

  it("sends the buttons to the dashboard registration when open", () => {
    expect(ctaHref("Halo", true, "hello@example.com")).toBe("/dashboard/register")
    expect(SITE.registerUrl).toBe("/dashboard/register")
  })

  it("keeps the invite request when closed", () => {
    expect(ctaHref("Halo", false, "hello@example.com")).toBe(`mailto:hello@example.com?subject=Halo&body=${encodeURIComponent(ACCESS_REQUEST_BODY)}`)
    expect(ctaHref("Halo", false, null)).toBe("/kontak")
  })
})

describe("free beta mode", () => {
  it("is on only for the exact value true", () => {
    expect(freeBetaOpen("true")).toBe(true)
    expect(freeBetaOpen(" TRUE ")).toBe(true)
    for (const v of [undefined, "", "false", "1", "yes"]) expect(freeBetaOpen(v)).toBe(false)
  })

  it("builds the counter address from the API address, or nothing", () => {
    expect(betaSlotsUrl("https://api.example.test")).toBe("https://api.example.test/api/v1/public/beta-slots")
    expect(betaSlotsUrl("https://api.example.test///")).toBe("https://api.example.test/api/v1/public/beta-slots")
    for (const v of [undefined, "", "api.example.test", "javascript:alert(1)", "https://a b"]) expect(betaSlotsUrl(v)).toBeNull()
  })

  it("accepts only the exact counter shape", () => {
    expect(parseBetaSlots({ total: 10, remaining: 7 })).toEqual({ total: 10, remaining: 7 })
    expect(parseBetaSlots({ total: 10, remaining: 0 })).toEqual({ total: 10, remaining: 0 })
    for (const body of [null, 5, "x", {}, { total: 10 }, { total: "10", remaining: 3 }, { total: 10, remaining: 11 }, { total: 10, remaining: -1 }, { total: 1.5, remaining: 1 }]) {
      expect(parseBetaSlots(body)).toBeNull()
    }
  })
})

describe("free tier capacity CTA", () => {
  it("uses the normal register CTA while capacity is unknown or available", () => {
    expect(isFreeTierFull(null)).toBe(false)
    expect(isFreeTierFull({ total: 2, remaining: 2 })).toBe(false)
    expect(freeTierCtaLabel(null, "Daftar sekarang")).toBe("Daftar sekarang")
    expect(freeTierCtaLabel({ total: 2, remaining: 2 }, "Coba Starter Free")).toBe("Coba Starter Free")
    expect(freeTierCtaHref(null, "/dashboard/register", "/#daftar-tunggu")).toBe("/dashboard/register")
    expect(freeTierNote(null)).toBeNull()
    expect(freeTierNote({ total: 2, remaining: 2 })).toBe("Sisa 2 slot Starter Free.")
  })

  it("points to the waitlist when the free quote is zero and says manual approval is used", () => {
    const full = { total: 0, remaining: 0 }
    expect(isFreeTierFull(full)).toBe(true)
    expect(freeTierCtaLabel(full, "Daftar sekarang")).toBe("Masuk daftar tunggu")
    expect(freeTierCtaHref(full, "/dashboard/register", "/#daftar-tunggu")).toBe("/#daftar-tunggu")
    expect(freeTierNote(full)).toMatch(/admin akan mengirim undangan/i)
    expect(freeTierNote(full)).toMatch(/ketersediaan paket berbayar juga mengikuti kapasitas server/i)
    expect(freeTierNote(full)).not.toMatch(/paket berbayar tetap bisa dipilih/i)
    expect(freeTierBadgeText("Coba gratis 14 hari", full)).toBe("Starter Free sedang penuh")
    expect(freeTierBadgeText("Coba gratis 14 hari", { total: 3, remaining: 3 })).toBe("Coba gratis 14 hari · sisa 3 slot")
  })
})

describe("free trial label", () => {
  it("reads the length from the build variable, and is off for anything else", () => {
    vi.stubEnv("NEXT_PUBLIC_FREE_TRIAL_DAYS", undefined)
    try {
      expect(freeTrialDays()).toBe(0)
    } finally {
      vi.unstubAllEnvs()
    }
    expect(freeTrialDays("14")).toBe(14)
    expect(freeTrialDays(" 7 ")).toBe(7)
    for (const v of ["", "0", "abc", "-1", "1.5", "14 hari", "1000"]) expect(freeTrialDays(v)).toBe(0)
  })

  it("says Coba gratis 14 hari only when there is a trial", () => {
    expect(trialLabel(14)).toBe("Coba gratis 14 hari")
    expect(trialLabel(0)).toBeNull()
  })
})

describe("hero", () => {
  const html = (trialDays: number) => renderToStaticMarkup(createElement(Hero, { trialDays }))

  it("says Coba gratis 14 hari when the trial is on", () => {
    expect(html(14)).toContain("Coba gratis 14 hari")
  })

  it("shows Web and Mobile in the benefit strip without a redundant trial badge", () => {
    expect(html(0)).not.toContain("Coba gratis")
    expect(html(0)).toContain("Web &amp; Mobile")
    expect(html(0)).not.toContain("Webapp + Hermes Mobile")
    expect(html(0)).not.toMatch(/beta/i)
  })

  it("uses the existing access request when self-service sign-up is closed", () => {
    vi.stubEnv("NEXT_PUBLIC_SIGNUP_OPEN", "false")
    vi.stubEnv("NEXT_PUBLIC_CONTACT_EMAIL", undefined)
    try {
      expect(html(0)).toContain('href="/kontak"')
      expect(html(0)).not.toContain(SITE.registerUrl)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it("has no outdated beta badge with or without a trial", () => {
    expect(html(14)).not.toMatch(/beta/i)
    expect(html(0)).not.toMatch(/beta/i)
  })

  it("describes Console as an AI implementation partner in the product menu", () => {
    const html = renderToStaticMarkup(createElement(SiteHeader, { locale: "id", product: "cloud" }))
    expect(html).toContain("Partner implementasi AI untuk bisnis.")
    expect(html).not.toContain("Layanan API AI dengan merek sendiri")
  })

  it("uses the final Cloud positioning and links assisted implementation to Nibie Console", () => {
    const heroHtml = html(14)
    const useCasesHtml = renderToStaticMarkup(createElement(UseCases))
    const featuresHtml = renderToStaticMarkup(createElement(Features))
    const pricingHtml = renderToStaticMarkup(createElement(Pricing))
    expect(heroHtml).toContain("Managed Hermes Hosting")
    expect(heroHtml.replace(/<[^>]*>/g, "")).toContain("Asisten AI pribadi. Selalu aktif.")
    expect(heroHtml).toContain("Jalankan Hermes tanpa mengurus server. Akses dari web, aplikasi seluler, dan Telegram.")
    expect(heroHtml).toContain("Hosting untuk akun yang memenuhi syarat")
    expect(heroHtml).toContain("Pemakaian AI ditagih terpisah")
    expect(heroHtml).toContain("Telegram opsional")
    expect(heroHtml).toContain('href="/docs"')
    expect(heroHtml).toContain("Hosting tanpa kredit AI")
    expect(heroHtml).not.toMatch(/Rp 10\.000|Rp 25\.000/)
    expect(heroHtml).toContain("Web dan aplikasi perlu akun Nous")
    expect(heroHtml).not.toContain("hermes status")
    expect(heroHtml).toContain("Buat AI Agent")
    expect(heroHtml).toContain("Butuh bantuan implementasi?")
    expect(heroHtml).toContain('href="https://console.nibie.app/#mulai"')
    expect(heroHtml).not.toMatch(/mailto:.*subject=|Rp 100\.000|Rp 150\.000|[–—]/)
    expect(featuresHtml).toContain("Pilih model lewat NibieRouter atau gunakan API key sendiri. Pemakaian AI ditagih terpisah.")
    expect(pricingHtml).toContain("Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan")
    expect(pricingHtml).toContain("mulai 1 CPU, 1 GB RAM, dan penyimpanan 10 GB di region Jakarta")
    expect(pricingHtml).toContain("Untuk kunci API sendiri")
    expect(pricingHtml).toContain("Termasuk kredit AI")
    expect(pricingHtml).toContain("Pemakaian AI di luar kredit paket ditagih terpisah")
    expect(pricingHtml).toContain("Butuh bantuan implementasi?")
    expect(pricingHtml).toContain('href="https://console.nibie.app/#mulai"')
    expect(pricingHtml).not.toMatch(/mailto:.*subject=|Rp 100\.000|Rp 150\.000|[–—]/)
    expect(useCasesHtml).not.toContain("Hosting AI Agent Mandiri")
    expect(useCasesHtml).toContain("Butuh bantuan implementasi?")
    expect(useCasesHtml).toContain('href="https://console.nibie.app/#mulai"')
    expect(useCasesHtml).not.toMatch(/mailto:.*subject=|Rp 100\.000|Rp 150\.000|[–—]/)
    expect(featuresHtml).not.toMatch(/[–—]/)
  })
})

describe("product features", () => {
  const html = renderToStaticMarkup(createElement(Features))

  it("keeps access limits and assisted recovery visible", () => {
    expect(html).toContain("akun Nous pribadimu. Telegram opsional")
    expect(html).toContain("container dan volume penyimpanan sendiri")
    expect(html).toContain("Jaringan antarpelanggan terpisah")
    expect(html).toContain("tanpa akses ke server host")
    expect(html).toContain("Web Console belum tersedia")
    expect(html).toContain("buat tiket Bantuan dengan nama agen dan tanggal backup")
  })

  it("keeps the unavailable domain outside the six capabilities", () => {
    expect(html.match(/<article/g)).toHaveLength(6)
    expect(html.indexOf("Domain sendiri belum tersedia")).toBeGreaterThan(html.lastIndexOf("</article>"))
    expect(html).toContain(`href="${SITE.docsUrl}"`)
  })
})

describe("closing cta", () => {
  it("renders the bordered CTA copy, actions, and destinations without hardcoding free availability", () => {
    const html = renderToStaticMarkup(createElement(ClosingCta))
    expect(html).toContain("Siap menjalankan AI agent-mu?")
    expect(html).toContain("Fokus pada pekerjaanmu. Kami yang mengurus server Hermes.")
    expect(html).toContain('data-slot="card"')
    expect(html).toContain("Buat AI Agent")
    expect(html).toContain(`href="${SITE.registerUrl}"`)
    expect(html).toContain("Hubungi kami")
    expect(html).toContain('href="/kontak"')
    expect(html).not.toMatch(/Mulai gratis|[–—]/)
  })

  it("keeps the closed sign-up contact destination when self-service sign-up is off", () => {
    vi.stubEnv("NEXT_PUBLIC_SIGNUP_OPEN", "false")
    vi.stubEnv("NEXT_PUBLIC_CONTACT_EMAIL", undefined)
    try {
      const html = renderToStaticMarkup(createElement(ClosingCta))
      expect(html).toContain("Hubungi kami")
      expect(html).toContain('href="/kontak"')
      expect(html).not.toContain(SITE.registerUrl)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
