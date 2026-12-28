import { test } from "@playwright/test"
import { expectNoSeriousViolations } from "../../support/a11y"

for (const path of ["/", "/harga", "/kontak", "/kebijakan-privasi"]) {
  test(`${path} has no new serious accessibility violations`, async ({ page }) => {
    await page.goto(path)
    await expectNoSeriousViolations(page)
  })
}
