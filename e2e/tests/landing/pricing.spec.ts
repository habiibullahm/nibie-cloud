import { expect, test } from "@playwright/test"

// Prices are written out on purpose: a typo in apps/landing/src/lib/plans.ts must fail here.
// The Pro plans are hidden only when the build sets NEXT_PUBLIC_HIDE_PRO_PLANS=true.
const hidePro = process.env.NEXT_PUBLIC_HIDE_PRO_PLANS === "true"
const planNames = hidePro ? ["Hosting", "Hosting + Kredit AI"] : ["Hosting", "Hosting + Kredit AI", "Pro", "Pro + Kredit AI"]

test("the pricing page shows the current prices without beta badges", async ({ page }) => {
  await page.goto("/harga")
  const prices = hidePro ? ["Rp 25.000", "Rp 50.000"] : ["Rp 25.000", "Rp 50.000", "Rp 49.000", "Rp 79.000"]
  for (const price of prices) {
    await expect(page.getByText(price).first()).toBeVisible()
  }
  await expect(page.getByText(/Beta/i)).toHaveCount(0)
  await expect(page.getByText("$1,5 setiap bulan")).toBeVisible()
  if (hidePro) {
    await expect(page.getByText("$2 setiap bulan")).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Pro", exact: true })).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Pro + Kredit AI", exact: true })).toHaveCount(0)
  } else {
    await expect(page.getByText("$2 setiap bulan")).toBeVisible()
  }
  await expect(page.getByText("Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan", { exact: true })).toBeVisible()
  await expect(page.getByText("tidak termasuk", { exact: true })).toHaveCount(hidePro ? 1 : 2)
})

// Sign-up is open by default (NEXT_PUBLIC_SIGNUP_OPEN unset): self-service buttons still go to registration.
test("the plan buttons and the main call-to-actions go to the dashboard registration", async ({ page }) => {
  // The free trial buttons depend on the date (apps/landing/src/lib/site.ts, FREE_TRIAL_CLOSES_AT).
  await page.clock.setFixedTime(new Date("2026-12-31T23:00:00+07:00"))
  await page.goto("/harga")
  const plans = await page.getByRole("link", { name: /^Pilih / }).evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""))
  expect(plans).toEqual(planNames.map(name => `/dashboard/register?package=${encodeURIComponent(name)}`))
  await expect(page.getByRole("link", { name: "Mulai gratis" })).toHaveAttribute("href", "/dashboard/register")

  await page.goto("/")
  await expect(page.getByRole("link", { name: "Lihat harga", exact: true })).toHaveAttribute("href", "/harga#paket-berbayar")
  for (const section of ["section[aria-labelledby=hero-title]", "#cara-kerja", "section[aria-labelledby=closing-cta-title]"]) {
    await expect(page.locator(section).getByRole("link", { name: "Buat AI Agent" })).toHaveAttribute("href", "/dashboard/register")
  }
  const closingCta = page.getByRole("region", { name: "Siap menjalankan AI agent-mu?" })
  const closingPrimary = closingCta.getByRole("link", { name: "Buat AI Agent" })
  const closingSecondary = closingCta.getByRole("link", { name: "Hubungi kami" })
  await expect(closingSecondary).toHaveAttribute("href", "/kontak")
  await expect(closingPrimary).toHaveCSS("text-decoration-line", "none")
  await expect(closingSecondary).toHaveCSS("text-decoration-line", "none")
  await expect(page.getByRole("link", { name: "Butuh bantuan implementasi?" })).toHaveAttribute("href", "https://console.nibie.app/#mulai")
  await expect(page.getByRole("link", { name: "Mulai gratis" })).toHaveAttribute("href", "/dashboard/register")
  await expect(page.locator('a[href*="subject="]')).toHaveCount(0)
  await expect(page.locator('a[href="https://console.nibie.app/#mulai"]').first()).toBeVisible()
})

test("after the free trial deadline Starter Free leaves the catalog and CTAs lead to paid plans", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-01T00:00:00+07:00"))
  for (const path of ["/", "/harga"]) {
    await page.goto(path)
    const notice = page.getByRole("complementary", { name: "Pengumuman uji coba gratis" })
    await expect(notice).toContainText("Pendaftaran uji coba gratis sudah ditutup.")
    await expect(notice.getByRole("link", { name: "Lihat paket berbayar" })).toHaveAttribute("href", "/harga#paket-berbayar")

    await expect(page.getByRole("heading", { name: /Starter Free/ })).toHaveCount(0)
    await expect(page.getByRole("link", { name: "Mulai gratis" })).toHaveCount(0)

    const paid = page.locator("#paket-berbayar")
    await expect(paid).toBeVisible()
    for (const name of planNames) {
      await expect(paid.getByRole("link", { name: `Pilih ${name}`, exact: true })).toHaveAttribute(
        "href",
        `/dashboard/register?package=${encodeURIComponent(name)}`
      )
    }

    if (path === "/") {
      const hero = page.locator("section[aria-labelledby=hero-title]")
      await expect(hero.getByRole("link", { name: "Buat AI Agent" })).toHaveAttribute("href", "/dashboard/register")
      await expect(hero.getByRole("link", { name: "Lihat harga", exact: true })).toHaveAttribute("href", "/harga#paket-berbayar")
      await expect(hero.getByText(/Coba gratis/i)).toHaveCount(0)
      const howItWorks = page.locator("#cara-kerja")
      await expect(howItWorks.getByRole("link", { name: "Buat AI Agent" })).toHaveAttribute("href", "/dashboard/register")
      await expect(howItWorks).not.toContainText("Starter Free")

      const closingCta = page.getByRole("region", { name: "Siap menjalankan AI agent-mu?" })
      await expect(closingCta.getByRole("link", { name: "Lihat paket berbayar" })).toHaveAttribute("href", "/harga#paket-berbayar")
      await expect(closingCta.getByRole("link", { name: "Hubungi kami" })).toHaveAttribute("href", "/kontak")
      await expect(page.locator("main").getByRole("link", { name: "Lihat paket berbayar" })).toHaveCount(1)
    } else {
      await expect(page.locator("main").getByRole("link", { name: "Lihat paket berbayar" })).toHaveCount(0)
    }
  }
})
