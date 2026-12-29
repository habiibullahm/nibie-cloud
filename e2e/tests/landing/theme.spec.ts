import { expect, test } from "@playwright/test"
import { expectNoSeriousViolations } from "../../support/a11y"

for (const width of [390, 768, 1280, 1440]) {
  test(`theme survives navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
    await page.emulateMedia({ colorScheme: "light" })
    await page.goto("/")
    const html = page.locator("html")
    await expect(html).toHaveAttribute("data-theme", "light")
    const hero = page.getByRole("region", { name: "Asisten AI pribadi. Selalu aktif." })
    for (const theme of ["light", "dark"]) {
      if (theme === "dark") await page.getByRole("button", { name: "Gelap", exact: true }).click()
      await expect(html).toHaveAttribute("data-theme", theme)
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
      expect(await hero.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      const demo = hero.getByRole("img", { name: /Demo dasbor/ })
      await expect(demo).toBeVisible()
      if (width === 1440) await expect(demo).toBeInViewport({ ratio: 1 })
      await expectNoSeriousViolations(page)
    }
    await page.goto("/harga")
    await expect(html).toHaveAttribute("data-theme", "dark")
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    if (width === 768) await expectNoSeriousViolations(page)
    await page.getByRole("button", { name: "Sistem", exact: true }).click()
    await expect(html).toHaveAttribute("data-theme", "light")
    await page.emulateMedia({ colorScheme: "dark" })
    await expect(html).toHaveAttribute("data-theme", "dark")
  })
}
