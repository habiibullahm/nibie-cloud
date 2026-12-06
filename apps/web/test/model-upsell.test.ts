import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { ModelUpsell } from "@/components/app/model-upsell"
import type { Plan } from "@/lib/api/types"
import { FixedLang } from "@/lib/i18n"
import { upsellPlan } from "@/lib/upsell-plan"

const FREE_PLAN: Plan = {
  id: "plan-free",
  slug: "free",
  name: "Free",
  cpuMillis: 500,
  memoryMb: 1024,
  storageMb: 5120,
  pids: 256,
  backupRetentionDays: null,
  customDomain: null,
  monthlyPriceIdr: null,
  firstMonthPriceIdr: null,
  includedCreditUsd: null,
  available: true,
}
const KREDIT_PLAN: Plan = {
  ...FREE_PLAN,
  id: "plan-kredit",
  slug: "hosting-kredit",
  name: "Hosting + Kredit AI",
  monthlyPriceIdr: 50_000,
  includedCreditUsd: 2,
  backupRetentionDays: 7,
}
const PAID_PLAN: Plan = { ...FREE_PLAN, id: "plan-hosting", slug: "hosting", name: "Hosting", monthlyPriceIdr: 25_000 }

type Props = Parameters<typeof ModelUpsell>[0]
const render = (props: Partial<Props>, lang: "en" | "id" = "en") =>
  renderToStaticMarkup(
    createElement(FixedLang, { value: lang }, createElement(ModelUpsell, { lockedCount: 2, walletOn: false, ...props }))
  )

describe("ModelUpsell", () => {
  it("renders nothing when nothing is locked", () => {
    expect(render({ lockedCount: 0, plans: [FREE_PLAN, KREDIT_PLAN], walletOn: true })).toBe("")
  })

  it("offers the Kredit plan with its price and credit", () => {
    const html = render({ plans: [FREE_PLAN, KREDIT_PLAN], planAction: { href: "/instances/inst-1/billing" } })
    expect(html).toContain("2 paid models are locked")
    expect(html).toContain("Hosting + Kredit AI")
    expect(html).toContain("50.000")
    expect(html).toContain("US$2")
    expect(html).toContain('href="/instances/inst-1/billing"')
    expect(html).not.toContain('href="/billing"')
  })

  it("adds the AI credit link only when the wallet is on", () => {
    const html = render({ plans: [FREE_PLAN, KREDIT_PLAN], walletOn: true, planAction: { href: "/instances/inst-1/billing" } })
    expect(html).toContain('href="/billing#ai-credit"')
    expect(html).toContain("Buy AI credit")
    expect(render({ plans: [FREE_PLAN], walletOn: true })).toContain('href="/billing#ai-credit"')
  })

  it("falls back to the plain sentence when Kredit is sold out and the wallet is off", () => {
    const html = render({ plans: [FREE_PLAN, { ...KREDIT_PLAN, available: false }], planAction: { href: "/instances/inst-1/billing" } })
    expect(html).toContain("Paid models unlock with a paid plan or AI balance.")
    expect(html).not.toContain("<a")
    expect(html).not.toContain("<button")
  })

  it("onChoose renders a button, not a link", () => {
    const html = render({ plans: [FREE_PLAN, KREDIT_PLAN], planAction: { onChoose: () => {} } })
    expect(html).toContain("Switch to Hosting + Kredit AI")
    expect(html).toContain("<button")
    expect(html).not.toContain('href="/instances')
  })

  it("renders Indonesian copy", () => {
    const html = render({ plans: [FREE_PLAN, KREDIT_PLAN], walletOn: true, planAction: { href: "/instances/inst-1/billing" } }, "id")
    expect(html).toContain("2 model berbayar terkunci di paket gratis")
    expect(html).toContain("Lihat paket berbayar")
    expect(html).toContain("Beli kredit AI")
  })
})

describe("upsellPlan", () => {
  it("prefers hosting-kredit", () => {
    const cheaper: Plan = { ...KREDIT_PLAN, id: "plan-x", slug: "other", monthlyPriceIdr: 10_000 }
    expect(upsellPlan([FREE_PLAN, cheaper, KREDIT_PLAN])?.id).toBe("plan-kredit")
  })

  it("skips hosting-kredit when it is sold out", () => {
    const other: Plan = { ...KREDIT_PLAN, id: "plan-x", slug: "other", monthlyPriceIdr: 70_000, includedCreditUsd: 5 }
    expect(upsellPlan([FREE_PLAN, { ...KREDIT_PLAN, available: false }, other])?.id).toBe("plan-x")
  })

  it("falls back to the cheapest available plan with credit", () => {
    const a: Plan = { ...KREDIT_PLAN, id: "plan-a", slug: "a", monthlyPriceIdr: 90_000 }
    const b: Plan = { ...KREDIT_PLAN, id: "plan-b", slug: "b", monthlyPriceIdr: 60_000 }
    expect(upsellPlan([FREE_PLAN, a, b])?.id).toBe("plan-b")
  })

  it("returns null without a credited plan", () => {
    expect(upsellPlan([FREE_PLAN, PAID_PLAN])).toBeNull()
    expect(upsellPlan(undefined)).toBeNull()
  })
})
