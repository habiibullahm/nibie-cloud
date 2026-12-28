import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { AccountLimit } from "@/app/(app)/deploy/account-limit"
import type { Instance } from "@/lib/api"
import { FixedLang } from "@/lib/i18n"

const instance = (id: string, status: Instance["status"]): Instance => ({
  id, tenantId: "t", name: id, planId: "p", status, statusReason: null, accessUrl: null,
  createdAt: "2026-12-28T00:00:00.000Z", trialEndsAt: null, trialDataUntil: null,
})
const render = (instances: Instance[] | undefined) =>
  renderToStaticMarkup(createElement(FixedLang, { value: "id" }, createElement(AccountLimit, { instances })))

it("sends the account to the upgrade page of its agent, also after the trial stopped it", () => {
  const html = render([instance("inst-1", "STOPPED")])
  expect(html).toContain("Kamu sudah punya agen")
  expect(html).toContain('href="/instances/inst-1/billing"')
  expect(html).toContain("Upgrade agen ini")
})

it("offers no upgrade of an agent that is being deleted or not loaded yet", () => {
  for (const rows of [[instance("inst-1", "DELETING")], undefined]) {
    const html = render(rows)
    expect(html).toContain('href="/instances"')
    expect(html).not.toContain("/billing")
  }
})
