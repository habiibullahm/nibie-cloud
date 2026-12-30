import { expect, test } from "@playwright/test"
import { BASE } from "./helpers"

const INST = "4f2a91c8-6b1e-4c1a-9d3e-0a7c5e2b1f01"

test("new user sees structured order summary and hosting vs AI separation on deploy", async ({ page }) => {
  await page.goto(`${BASE}/deploy?scenario=new-user&package=${encodeURIComponent("Hosting + Kredit AI")}`)
  await expect(page.getByRole("heading", { name: "Order summary" })).toBeVisible()
  const summary = page.locator("aside[aria-labelledby=sum-title]")
  await expect(summary).toContainText("Hosting + Kredit AI")
  await expect(summary).toContainText("US$1.5 per month (NibieRouter)")
  await expect(summary).toContainText("Due now")
  await expect(summary).toContainText(/Rp\s*50\.000/)
  await expect(page.getByRole("button", { name: /Pay Rp\s*50\.000 and deploy/ })).toBeVisible()

  await page.goto(`${BASE}/deploy?scenario=new-user&package=Hosting`)
  await expect(summary).toContainText("First month")
  await expect(summary).toContainText("Not included (billed separately)")
  await expect(summary).toContainText(/Rp\s*10\.000/)
})

test("sold-out picked plan explains unavailability and offers a valid paid alternative", async ({ page }) => {
  await page.goto(`${BASE}/deploy?scenario=sold-out-hosting&package=Hosting`)
  await expect(page.getByText("Hosting is not available right now")).toBeVisible()
  await expect(page.getByText("Free trial registration is closed")).toBeVisible()
  await page.getByRole("button", { name: "Choose Hosting + Kredit AI" }).click()
  await expect(page.locator("aside[aria-labelledby=sum-title]")).toContainText("Hosting + Kredit AI")
})

test("deploy failure offers availability check, alternative plan, and support link", async ({ page }) => {
  await page.goto(`${BASE}/deploy?scenario=deploy-error`)
  await page.getByLabel("Instance name").fill("retry-agent")
  await page.getByRole("button", { name: "Get Started for Free" }).click()
  await page.getByRole("alertdialog", { name: "Deploy instance?" }).getByRole("button", { name: "Deploy instance" }).click()
  await expect(page.getByText("Deployment failed")).toBeVisible()
  await expect(page.getByText("New free trials are closed.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Contact support" })).toHaveAttribute("href", "/dashboard/support/tickets/new")
  await page.getByRole("button", { name: "Choose Hosting + Kredit AI" }).click()
  await expect(page.getByText("Deployment failed")).toHaveCount(0)
  await expect(page.locator("aside[aria-labelledby=sum-title]")).toContainText("Hosting + Kredit AI")
})

test("existing expiring trial carries picked plan from deploy and billing directly to upgrade", async ({ page }) => {
  await page.goto(`${BASE}/deploy?scenario=trial-expiring&package=${encodeURIComponent("Hosting + Kredit AI")}`)
  await expect(page.getByText("You already have an agent")).toBeVisible()
  await expect(page.getByText("Your chosen plan (Hosting + Kredit AI) is carried to your agent's billing page.")).toBeVisible()
  await page.getByRole("link", { name: "Upgrade this agent" }).click()
  await expect(page).toHaveURL(new RegExp(`/instances/${INST}/billing\\?package=Hosting`))
  const selectedCard = page.locator("li").filter({ hasText: "Hosting + Kredit AI" })
  await expect(selectedCard.getByText("Selected plan")).toBeVisible()

  await page.goto(`${BASE}/billing?scenario=trial-expiring`)
  await expect(page.getByText("Agents without a paid plan")).toBeVisible()
  await expect(page.getByRole("link", { name: "Upgrade this agent" })).toHaveAttribute("href", `/dashboard/instances/${INST}/billing`)
})

test("ended trial preserves offered plan and pending/failed/paid/unknown returns stay unambiguous", async ({ page }) => {
  await page.goto(`${BASE}/instances/${INST}?scenario=trial-ended`)
  await expect(page.getByRole("link", { name: "Continue with Hosting" }).first()).toHaveAttribute("href", `/dashboard/instances/${INST}/billing?plan=5b0c6a2e-1f1d-4c55-9a7e-0d1f3a000102`)

  await page.goto(`${BASE}/instances?scenario=trial-pending-upgrade`)
  await expect(page.getByText("Upgrade to Hosting + Kredit AI is waiting for payment")).toBeVisible()
  await expect(page.getByRole("link", { name: "Continue payment" })).toHaveAttribute("href", `/dashboard/instances/${INST}/billing`)

  await page.goto(`${BASE}/instances/${INST}/billing?scenario=trial-pending-upgrade&payment=nc-00000000000000000000000000000001`)
  await expect(page.getByText("Already paid? You do not need to pay again.")).toBeVisible()
  const pendingCard = page.locator("li").filter({ hasText: "Hosting + Kredit AI" })
  await expect(pendingCard.getByText("Awaiting payment")).toBeVisible()
  await expect(pendingCard.getByRole("button", { name: "Continue payment" })).toBeVisible()

  await page.goto(`${BASE}/instances/${INST}/billing?scenario=trial-failed-upgrade&payment=nc-00000000000000000000000000000002`)
  await expect(page.getByRole("alert").filter({ hasText: "Payment not confirmed" })).toContainText(
    "Payment was not confirmed. If you already paid, check billing or contact support before trying again.",
  )

  await page.goto(`${BASE}/instances/${INST}/billing?scenario=trial-pending-upgrade&payment=nc-00000000000000000000000000000099`)
  await expect(page.getByRole("status").filter({ hasText: "Payment not confirmed" })).toContainText(
    "Check billing before paying again.",
  )

  await page.goto(`${BASE}/instances/${INST}/billing?scenario=paid-active&payment=nc-00000000000000000000000000000003&package=Pro`)
  await expect(page.getByText("Payment received")).toBeVisible()
  await expect(page.getByRole("link", { name: "Open atlas-assistant" })).toHaveAttribute("href", `/dashboard/instances/${INST}`)
  const proCard = page.locator("li").filter({ has: page.getByText("Pro", { exact: true }) }).first()
  await expect(proCard.getByText("Selected plan")).toBeVisible()
})

test("failed agent overview links directly to logs and support ticket without destructive copy", async ({ page }) => {
  await page.goto(`${BASE}/instances/${INST}?scenario=deploy-failed`)
  await expect(page.getByRole("link", { name: "Open a ticket" })).toHaveAttribute("href", `/dashboard/support/tickets/new?agent=${INST}`)
  await expect(page.getByRole("link", { name: "View logs" })).toHaveAttribute("href", `/dashboard/instances/${INST}/logs`)

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0)
  }
})

test("closed trial is absent from the new deployment catalog", async ({ page }) => {
  await page.goto(`${BASE}/deploy?scenario=post-cutoff`)
  await expect(page.getByText("Free trial registration is closed")).toBeVisible()
  await expect(page.getByText("Starter Free", { exact: true })).toHaveCount(0)
  await expect(page.locator("aside[aria-labelledby=sum-title]")).toContainText("Hosting")
})
