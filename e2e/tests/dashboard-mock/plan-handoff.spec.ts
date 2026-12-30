import { expect, test } from "@playwright/test"
import { BASE } from "./helpers"

test("existing customers keep the selected package through sign-in", async ({ page }) => {
  const choice = "Hosting + Kredit AI"
  await page.goto(`${BASE}/register?package=${encodeURIComponent(choice)}`)
  await expect(page.getByText(choice, { exact: false })).toBeVisible()
  await page.getByRole("link", { name: "Sign in", exact: true }).press("Enter")
  await expect(page).toHaveURL(url => url.pathname === `${BASE}/sign-in` && url.searchParams.get("package") === choice)

  // The mock catalogue has no paid Hosting plan. Check the handoff without starting a checkout.
  await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter")
  await expect(page).toHaveURL(url => url.pathname === `${BASE}/deploy` && url.searchParams.get("package") === choice)
})

test("an unknown package leaves the normal sign-in destination unchanged", async ({ page }) => {
  await page.goto(`${BASE}/sign-in?package=Unknown`)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page).toHaveURL(`${BASE}/instances`)
})
