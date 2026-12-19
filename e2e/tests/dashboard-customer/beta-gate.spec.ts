import { expect, test } from "@playwright/test"
import { listInstances } from "../../support/backend"
import { authFile, emailOf, required, USER_PASSWORD_VAR } from "../../support/env"
import { signInToken } from "../../support/supabase-admin"

test.use({ storageState: authFile("outsider") })

test("a signed-in user without an invitation can open onboarding and choose Starter Free", async ({ page }) => {
  await page.goto("/dashboard/deploy")
  await expect(page.getByText("Demo small", { exact: true })).toBeVisible()
  await expect(page.getByText(/No plan is open for your account/)).toHaveCount(0)
  await page.getByLabel("Instance name").fill("e2e-outsider")
  await expect(page.getByRole("button", { name: /Get Started for Free|Mulai gratis/ })).toBeEnabled()
  const token = await signInToken(emailOf("outsider"), required(USER_PASSWORD_VAR))
  expect(await listInstances(token)).toEqual([])
})
