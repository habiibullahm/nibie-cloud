import { expect, test } from "@playwright/test"
import { BASE } from "./helpers"

test("a connected agent offers a keyboard-accessible draft and a recovery path", async ({ page }) => {
  await page.goto(`${BASE}/quickstart`)
  await expect(page.getByText("Access configured. Test a reply in chat.")).toBeVisible()
  const example = page.locator("summary").filter({ hasText: "Try a message" })
  await example.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("blockquote")).toContainText("tracking number")
  await expect(page.getByRole("button", { name: "Copy message" })).toBeVisible()
  await page.getByRole("link", { name: "Check AI settings" }).click()
  await expect(page).toHaveURL(/configuration\?tab=provider$/)
  await expect(page.getByRole("tab", { name: "AI provider" })).toHaveAttribute("aria-selected", "true")
})

test("a degraded agent opens the right ticket form without submitting it", async ({ page }) => {
  await page.goto(`${BASE}/instances`)
  await page.getByRole("link", { name: "research-bot" }).click()
  await page.getByRole("link", { name: "Open a ticket" }).click()
  await expect(page.locator("#ticket-instance")).toContainText("research-bot")
  await expect(page.locator("#ticket-message")).toBeEmpty()
  await page.goto(`${BASE}/support/tickets/new?agent=unknown`)
  await expect(page.locator("#ticket-instance")).toContainText("Not about one instance")
})
