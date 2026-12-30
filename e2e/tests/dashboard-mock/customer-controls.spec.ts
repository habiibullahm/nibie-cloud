import { expect, test } from "@playwright/test"
import { expectNoSeriousViolations } from "../../support/a11y"
import { BASE } from "./helpers"

test("change a mock model and move between integration tabs by keyboard", async ({ page }) => {
  await page.goto(`${BASE}/quickstart`)
  await page.locator("summary").filter({ hasText: "Try a message" }).click()
  await page.getByRole("link", { name: "Check AI settings" }).click()
  await page.getByRole("radio", { name: /Qwen4 Max/ }).click()
  await page.getByRole("button", { name: "Save model" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Model saved. Restart your instance to apply it.")).toBeVisible()

  await page.getByRole("tab", { name: "AI provider" }).press("ArrowRight")
  await expect(page.getByRole("tab", { name: "Telegram" })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("button", { name: "Send test message" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Send test message" }).click()
  await expect(page.getByText("Test message delivered")).toBeVisible()
  await page.getByRole("tab", { name: "Telegram" }).press("ArrowRight")
  await expect(page.getByRole("tab", { name: "Runtime" })).toHaveAttribute("aria-selected", "true")
})

test("navigate from billing to account and persist light mode", async ({ page }) => {
  await page.goto(`${BASE}/billing`)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Billing")
  await page.getByRole("link", { name: "Account settings" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Account")
  await page.getByRole("main").getByRole("button", { name: "Light", exact: true }).click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
  await page.reload()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
})

test("preview sign-in opens the instance list and the phone menu reaches deploy", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/sign-in`)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page).toHaveURL(/\/instances$/)
  await page.getByRole("button", { name: "Open navigation" }).click()
  await page.getByRole("dialog").getByRole("link", { name: "Deploy", exact: true }).click()
  await expect(page.getByLabel("Instance name")).toBeVisible()
})

test("billing tables are keyboard accessible on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/billing`)
  await expect(page.getByRole("table", { name: "Balance" })).toBeVisible()
  await expectNoSeriousViolations(page)
})

test("system follows OS changes until an explicit theme is saved", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await page.goto(`${BASE}/account`)
  const html = page.locator("html")
  const controls = page.getByRole("main")
  await expect(html).toHaveAttribute("data-preference", "system")
  await expect(html).toHaveAttribute("data-theme", "dark")
  await page.emulateMedia({ colorScheme: "light" })
  await expect(html).toHaveAttribute("data-theme", "light")
  await controls.getByRole("button", { name: "Dark", exact: true }).click()
  await page.reload()
  await expect(html).toHaveAttribute("data-theme", "dark")
  await controls.getByRole("button", { name: "System", exact: true }).click()
  await expect(html).toHaveAttribute("data-theme", "light")
})
