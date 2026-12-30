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

test("the floating header keeps section links usable after scrolling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/")
  const header = page.getByRole("banner")
  await page.evaluate(() => window.scrollTo(0, 700))
  await expect(header).toBeInViewport({ ratio: 1 })
  const products = header.locator('[popovertarget="nibie-products"]')
  await products.click()
  await expect(page.locator("#nibie-products")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.locator("#nibie-products")).toBeHidden()

  const menu = header.locator('[popovertarget="nibie-menu"]')
  if (await menu.isVisible()) await menu.click()
  await header.getByRole("link", { name: "Fitur", exact: true }).click()
  await expect(page.locator("#nibie-menu")).toBeHidden()
  await expect(page).toHaveURL(/\/#fitur$/)
  const bar = await header.boundingBox()
  const target = await page.locator("#fitur").boundingBox()
  expect(target!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height)
  await expect(page.locator("#fitur h2")).toBeInViewport()
})

test("feature grid and onboarding reflow without losing links or items", async ({ page }) => {
  await page.goto("/#fitur")
  const features = page.locator("#fitur")
  const cells = features.getByRole("article")
  await expect(cells).toHaveCount(6)
  await expect(features.getByRole("link", { name: "Dokumentasi teknis" })).toHaveAttribute("href", "/docs")
  await expect(page.locator("#cara-kerja li")).toHaveCount(3)
  for (const [width, columns] of [[390, 1], [768, 2], [1280, 3], [1440, 3]] as const) {
    await page.setViewportSize({ width, height: 900 })
    const count = await cells.evaluateAll(els => new Set(els.map(el => el.getBoundingClientRect().x)).size)
    expect(count).toBe(columns)
  }
})

test("closing CTA aligns horizontally on desktop and stacks cleanly on mobile", async ({ page }) => {
  await page.goto("/")
  const section = page.getByRole("region", { name: "Siap menjalankan AI agent-mu?" })
  const heading = section.getByRole("heading", { level: 2 })
  const primary = section.getByRole("link", { name: /^(Buat AI Agent|Lihat paket berbayar)$/ })
  const secondary = section.getByRole("link", { name: "Hubungi kami" })

  await page.setViewportSize({ width: 1440, height: 900 })
  const hDesktop = (await heading.boundingBox())!
  const pDesktop = (await primary.boundingBox())!
  const sDesktop = (await secondary.boundingBox())!
  expect(pDesktop.x).toBeGreaterThan(hDesktop.x + hDesktop.width)
  expect(sDesktop.x).toBeGreaterThan(pDesktop.x)
  expect(Math.abs(pDesktop.y - sDesktop.y)).toBeLessThanOrEqual(2)

  await page.setViewportSize({ width: 390, height: 844 })
  const hMobile = (await heading.boundingBox())!
  const pMobile = (await primary.boundingBox())!
  const sMobile = (await secondary.boundingBox())!
  expect(pMobile.y).toBeGreaterThan(hMobile.y + hMobile.height)
  expect(sMobile.y).toBeGreaterThanOrEqual(pMobile.y + pMobile.height)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})

test("hero backdrop, header scroll state, and section reveals work and respect reduced motion", async ({ page }) => {
  await page.goto("/")
  await expect(page.locator(".hero-contours")).toHaveAttribute("aria-hidden", "true")
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }))
  await expect(page.locator('header[data-product="cloud"]')).toHaveAttribute("data-scrolled", "true")
  await expect(page.locator('[data-cloud-reveal="pending"]')).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/")
  await expect(page.locator('[data-cloud-reveal="pending"]')).toHaveCount(0)
  expect(await page.locator(".hero-contour-a").evaluate((el) => getComputedStyle(el).animationName)).toBe("none")
})
