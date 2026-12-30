import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { AccountLimit } from "@/app/(app)/deploy/account-limit"
import type { BillingSubscription, Instance } from "@/lib/api"
import { FixedLang } from "@/lib/i18n"

const instance = (id: string, status: Instance["status"], over: Partial<Instance> = {}): Instance => ({
  id, tenantId: "t", name: id, planId: "p", status, statusReason: null, accessUrl: null,
  createdAt: "2026-12-28T00:00:00.000Z", trialEndsAt: null, trialDataUntil: null, ...over,
})
const render = (instances: Instance[] | undefined, pickedPlan?: string, subscriptions?: BillingSubscription[]) =>
  renderToStaticMarkup(createElement(FixedLang, { value: "id" }, createElement(AccountLimit, { instances, pickedPlan, subscriptions })))

it("sends the account to the upgrade page of its agent, also after the trial stopped it", () => {
  const html = render([instance("inst-1", "STOPPED")])
  expect(html).toContain("Kamu sudah punya agen")
  expect(html).toContain('href="/instances/inst-1/billing"')
  expect(html).toContain("Upgrade agen ini")
  expect(html).toContain('href="/instances/inst-1"')
})

it("carries the picked plan and trial date to the existing agent billing page", () => {
  const html = render(
    [instance("inst-1", "ACTIVE", { trialEndsAt: "2027-01-10T00:00:00.000Z", trialDataUntil: "2027-01-24T00:00:00.000Z" })],
    "Hosting + Kredit AI"
  )
  expect(html).toContain('href="/instances/inst-1/billing?package=Hosting%20%2B%20Kredit%20AI"')
  expect(html).toContain("Pilihan paketmu (Hosting + Kredit AI) dibawa ke halaman tagihan agenmu.")
  expect(html).toContain("Uji coba gratis berakhir pada")
})

it("offers plan management when the existing agent already has an active paid subscription", () => {
  const sub: BillingSubscription = {
    id: "sub-1", planId: "p-host", planName: "Hosting", instanceId: "inst-1", name: "inst-1",
    status: "ACTIVE", currentPeriodEnd: "2027-01-28T00:00:00.000Z", cancelAtPeriodEnd: false, autoRenew: true,
    graceEndsAt: null, retentionEndsAt: null, createdAt: "2026-12-28T00:00:00.000Z", latestPayment: null,
  }
  const html = render([instance("inst-1", "ACTIVE")], "Pro", [sub])
  expect(html).toContain("Kelola paket agen ini")
  expect(html).toContain('href="/instances/inst-1/billing?package=Pro"')
})

it("offers no upgrade of an agent that is being deleted or not loaded yet", () => {
  for (const rows of [[instance("inst-1", "DELETING")], undefined]) {
    const html = render(rows)
    expect(html).toContain('href="/instances"')
    expect(html).not.toContain("/billing")
  }
})
