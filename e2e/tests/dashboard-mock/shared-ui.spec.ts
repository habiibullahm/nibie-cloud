import { expect, test, type Locator } from "@playwright/test"
import { LANDING_URL } from "../../support/env"
import { BASE } from "./helpers"

function appearance(locator: Locator) {
  return locator.evaluate(el => {
    const s = getComputedStyle(el)
    return {
      fill: s.backgroundColor, text: s.color, radius: s.borderRadius, height: s.height,
      font: s.fontFamily.split(",")[0], size: s.fontSize, weight: s.fontWeight, line: s.lineHeight,
    }
  })
}

for (const theme of ["light", "dark"] as const) {
  test(`landing demo matches the dashboard in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" })
    await page.goto(LANDING_URL)
    const demo = page.getByRole("img", { name: /Demo dasbor/ })
    const action = demo.locator('[data-slot="button"]')
    const compact = await appearance(action)
    const title = await appearance(demo.locator("h2"))
    const large = await appearance(page.getByRole("link", { name: "Buat AI Agent" }).first())
    const foreground = await page.locator("body").evaluate(el => getComputedStyle(el).color)
    const background = await page.locator("body").evaluate(el => getComputedStyle(el).backgroundColor)
    expect(compact).toMatchObject({ fill: foreground, text: background, height: "32px", radius: "6px", font: "Onest" })
    expect(large).toMatchObject({ fill: foreground, text: background, height: "40px", radius: compact.radius })
    expect(title).toMatchObject({ font: "Onest", size: "22px", weight: "600" })

    await page.goto(`${BASE}/instances`)
    const deploy = page.getByRole("link", { name: "Deploy instance", exact: true }).and(page.locator('[data-variant="default"]'))
    await expect(deploy).toBeVisible()
    expect(await appearance(deploy)).toEqual(compact)
    expect(await appearance(page.getByRole("heading", { level: 1 }))).toEqual(title)
    await page.locator('[data-mode="dark"]:visible').first().click()
    await page.reload()
    await expect(page.locator("html")).toHaveAttribute("data-preference", "dark")
    await page.locator('[data-mode="system"]:visible').first().click()
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme)
  })
}
