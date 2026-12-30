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

for (const path of ["/", "/harga"]) {
  test(`Starter Free leaves the catalog at midnight WIB on an open ${path} page`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-31T23:58:00+07:00") })
    await page.goto(path)
    const starter = page.getByRole("heading", { name: "Starter Free · Gratis 14 hari" })
    await expect(starter).toBeVisible()
    await page.clock.pauseAt(new Date("2026-12-31T23:59:59+07:00"))
    await expect(starter).toBeVisible()
    await page.clock.runFor(1000)
    await expect(page.getByText("Starter Free · Gratis 14 hari")).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Hosting", exact: true })).toBeVisible()
    await expect(page.getByRole("link", { name: "Pilih Hosting", exact: true })).toHaveAttribute("href", "/dashboard/register?package=Hosting")
  })
}

test("after cutoff only paid offers are visible on arrival", async ({ page }) => {
  for (const stamp of ["2027-01-01T00:00:00+07:00", "2027-01-01T00:05:00+07:00"]) {
    await page.clock.setFixedTime(new Date(stamp))
    await page.goto("/harga")
    await expect(page.getByText("Starter Free · Gratis 14 hari")).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Hosting", exact: true })).toBeVisible()
    await expect(page.getByRole("link", { name: "Pilih Hosting", exact: true })).toHaveAttribute("href", "/dashboard/register?package=Hosting")
  }
})

test("without JavaScript Starter Free stays hidden while paid offers stay usable", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL })
  try {
    const page = await ctx.newPage()
    await page.goto("/harga")
    await expect(page.getByRole("heading", { name: /Starter Free/ })).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Hosting", exact: true })).toBeVisible()
    await expect(page.getByRole("link", { name: "Pilih Hosting", exact: true })).toHaveAttribute("href", "/dashboard/register?package=Hosting")
    await expect(page.getByRole("link", { name: "Pilih Hosting + Kredit AI", exact: true })).toHaveAttribute(
      "href",
      `/dashboard/register?package=${encodeURIComponent("Hosting + Kredit AI")}`
    )
  } finally {
    await ctx.close()
  }
})
