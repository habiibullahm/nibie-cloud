import { expect, test } from "@playwright/test"

test("FAQ supports keyboard navigation, a single open answer and the refund link", async ({ page }) => {
  await page.goto("/#faq")
  const faq = page.locator("#faq")
  const questions = faq.getByRole("button")
  await expect(questions).toHaveCount(6)
  await expect(questions.first()).toHaveAttribute("aria-expanded", "true")
  await questions.first().focus()
  await page.keyboard.press("ArrowDown")
  await expect(questions.nth(1)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(questions.first()).toHaveAttribute("aria-expanded", "false")
  await expect(questions.nth(1)).toHaveAttribute("aria-expanded", "true")
  await page.keyboard.press("Space")
  await expect(questions.nth(1)).toHaveAttribute("aria-expanded", "false")
  await questions.last().click()
  await expect(faq.getByRole("link", { name: "Baca Kebijakan Refund" })).toHaveAttribute("href", "/kebijakan-refund")
})
