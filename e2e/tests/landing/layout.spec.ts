import { expect, test } from "@playwright/test"

// Runs in the desktop (`landing`) and the 412 px phone (`landing-mobile`) projects.
for (const path of ["/", "/harga", "/kontak", "/syarat-layanan"]) {
  test(`${path} has no horizontal overflow`, async ({ page }) => {
    await page.goto(path)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test("the hero actions are keyboard accessible and the dashboard demo is static", async ({ page }) => {
  await page.goto("/")
  const hero = page.getByRole("region", { name: "Asisten AI pribadi. Selalu aktif." })
  const primary = hero.getByRole("link", { name: "Buat AI Agent" })
  const pricing = hero.getByRole("link", { name: "Lihat harga" })
  const demo = hero.getByRole("img", { name: /Demo dasbor Nibie Cloud/ })
  await expect(page.getByRole("complementary", { name: "Pengumuman uji coba gratis" })).toContainText(
    "Hosting: bulan pertama Rp 10.000, lalu Rp 25.000 per bulan."
  )
  await expect(demo).toBeVisible()
  for (const name of ["Baca dokumentasi", "Butuh bantuan implementasi?"]) {
    const link = hero.getByRole("link", { name })
    await expect(link).toHaveCSS("text-decoration-line", "none")
    const bounds = await demo.boundingBox()
    expect((await link.boundingBox())!.y).toBeGreaterThanOrEqual(bounds!.y + bounds!.height)
  }
  await expect(demo.locator("a, button, [tabindex]")).toHaveCount(0)
  await expect(demo.locator("[data-tone=ok]")).toHaveText(["Aktif", "Aktif"])
  await expect(demo.locator("[data-tone=neutral]")).toHaveText(["Berhenti"])
  await primary.focus()
  await page.keyboard.press("Tab")
  await expect(pricing).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/harga#paket-berbayar$/)
  await expect(page.locator("#paket-berbayar")).toBeInViewport()
})
