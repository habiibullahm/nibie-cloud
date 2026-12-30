import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { UpgradeCard } from "@/app/(app)/instances/[id]/billing/upgrade-card"
import type { Plan } from "@/lib/api/types"
import { FixedLang } from "@/lib/i18n"

const FREE: Plan = {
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
const KREDIT: Plan = {
  ...FREE,
  id: "plan-kredit",
  slug: "hosting-kredit",
  name: "Hosting + Kredit AI",
  monthlyPriceIdr: 50_000,
  includedCreditUsd: 2,
  backupRetentionDays: 7,
}
const HOSTING: Plan = { ...FREE, id: "plan-hosting", slug: "hosting", name: "Hosting", monthlyPriceIdr: 25_000 }

type Props = Parameters<typeof UpgradeCard>[0]
const render = (props: Partial<Props> & { plan: Plan }, lang: "en" | "id" = "en") =>
  renderToStaticMarkup(
    createElement(
      FixedLang,
      { value: lang },
      createElement(UpgradeCard, { recommended: false, creditIdr: null, disabled: false, label: "Upgrade", onUpgrade: () => {}, ...props })
    )
  )

describe("UpgradeCard", () => {
  it("recommends the Kredit plan and shows what its credit is worth", () => {
    const html = render({ plan: KREDIT, recommended: true, creditIdr: 37_200 })
    expect(html).toContain("Recommended to start")
    expect(html).toContain("US$2 AI credit is worth about")
    expect(html).toContain("37.200")
    expect(html).toContain("so hosting costs about")
    expect(html).toContain("12.800")
  })

  it("shows neither the badge nor the math on a plan without credit and clarifies hosting-only billing", () => {
    const html = render({ plan: HOSTING })
    expect(html).not.toContain("Recommended to start")
    expect(html).not.toContain("is worth about")
    expect(html).toContain("25.000")
    expect(html).toContain("Hosting only. AI usage is billed separately by NibieRouter or your own provider.")
  })

  it("highlights selected and pending-payment cards clearly", () => {
    const selectedHtml = render({ plan: HOSTING, selected: true })
    expect(selectedHtml).toContain("Selected plan")
    const pendingHtml = render({ plan: KREDIT, pendingPayment: true, label: "Continue payment" })
    expect(pendingHtml).toContain("Awaiting payment")
    expect(pendingHtml).toContain("Continue payment")
  })

  it("keeps the badge but drops the math line when the rate is unknown", () => {
    const html = render({ plan: KREDIT, recommended: true, creditIdr: null })
    expect(html).toContain("Recommended to start")
    expect(html).not.toContain("is worth about")
    expect(html).not.toContain("NaN")
  })

  it("shows only the credit value when it is worth more than the price", () => {
    const html = render({ plan: { ...KREDIT, monthlyPriceIdr: 30_000 }, recommended: true, creditIdr: 37_200 })
    expect(html).toContain("is worth about")
    expect(html).toContain("37.200")
    expect(html).not.toContain("so hosting costs")
  })

  it("keeps the button label and disabled state", () => {
    expect(render({ plan: KREDIT, label: "Upgrade to Hosting + Kredit AI" })).toContain("Upgrade to Hosting + Kredit AI")
    expect(render({ plan: KREDIT, disabled: true })).toContain("disabled")
  })

  it("reads in Indonesian", () => {
    const html = render({ plan: KREDIT, recommended: true, creditIdr: 37_200 }, "id")
    expect(html).toContain("Disarankan untuk mulai")
    expect(html).toContain("senilai sekitar")
  })
})
