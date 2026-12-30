import { expect, test } from "@playwright/test"

test("Hosting card contains its first-month promo and every card separates hosting from AI", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-31T23:00:00+07:00"))
  await page.goto("/harga")

  const hostingCard = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading", { name: "Hosting", exact: true }) })
  await expect(hostingCard).toContainText("Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan")
  await expect(hostingCard).toContainText("Harga ini untuk hosting saja.")

  const kreditCard = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading", { name: "Hosting + Kredit AI", exact: true }) })
  await expect(kreditCard).toContainText("Harga mencakup hosting dan kredit AI bulanan di NibieRouter.")
  await expect(kreditCard).not.toContainText("Bulan pertama Rp 10.000")

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0)
  }
})

test("Starter Free card displays its closed badge after the cutoff deadline", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-01T00:05:00+07:00"))
  await page.goto("/harga")

  const starterCard = page.locator('[data-slot="card"]').filter({ hasText: "Starter Free · Gratis 14 hari" })
  await expect(starterCard.getByText("Ditutup untuk agen baru")).toBeVisible()
  await expect(starterCard.getByRole("link", { name: "Lihat paket berbayar" })).toHaveAttribute("href", "/harga#paket-berbayar")
})
