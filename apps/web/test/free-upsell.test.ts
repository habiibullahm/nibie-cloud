import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { FreeUpsell } from "@/components/app/free-upsell"
import { PLANS as MOCK_PLANS } from "@/lib/api/mock"
import type { Plan } from "@/lib/api/types"
import { FixedLang } from "@/lib/i18n"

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
  id: "plan-kredit",
  slug: "hosting-kredit",
  name: "Hosting + Kredit AI",
  cpuMillis: 1000,
  memoryMb: 1024,
  storageMb: 10240,
  pids: 256,
  backupRetentionDays: 7,
  customDomain: null,
  monthlyPriceIdr: 50_000,
  firstMonthPriceIdr: null,
  includedCreditUsd: 1.5,
  available: true,
}

const PAID_PLAN: Plan = {
  id: "plan-hosting",
  slug: "hosting",
  name: "Hosting",
  cpuMillis: 1000,
  memoryMb: 1024,
  storageMb: 5120,
  pids: 256,
  backupRetentionDays: 7,
  customDomain: null,
  monthlyPriceIdr: 25_000,
  firstMonthPriceIdr: null,
  includedCreditUsd: null,
  available: true,
}

describe("FreeUpsell", () => {
  it("FreeUpsell shows the Kredit plan price for a free instance", () => {
    const html = renderToStaticMarkup(
      createElement(
        FixedLang,
        { value: "en" },
        createElement(FreeUpsell, {
          instanceId: "inst-1",
          planId: FREE_PLAN.id,
          plans: [FREE_PLAN, KREDIT_PLAN],
        })
      )
    )
    expect(html).toContain("Free plan uses free AI models")
    expect(html).toContain("Hosting + Kredit AI")
    expect(html).toContain("50.000")
    expect(html).toContain("includes US$1.5 AI credit every month for faster models.")
    expect(html).toContain("See paid plans")
    expect(html).toContain('href="/instances/inst-1/billing"')
  })

  it("FreeUpsell renders nothing on a paid instance", () => {
    const html = renderToStaticMarkup(
      createElement(FreeUpsell, {
        instanceId: "inst-1",
        planId: PAID_PLAN.id,
        plans: [FREE_PLAN, PAID_PLAN, KREDIT_PLAN],
      })
    )
    expect(html).toBe("")
  })

  it("FreeUpsell renders nothing when hosting-kredit is sold out", () => {
    const soldOut: Plan = { ...KREDIT_PLAN, available: false }
    const html = renderToStaticMarkup(
      createElement(FreeUpsell, {
        instanceId: "inst-1",
        planId: FREE_PLAN.id,
        plans: [FREE_PLAN, soldOut],
        credit: null,
      })
    )
    expect(html).toBe("")
  })

  it("shows the AI credit offer with the server minimum", () => {
    const html = renderToStaticMarkup(
      createElement(
        FixedLang,
        { value: "en" },
        createElement(FreeUpsell, {
          instanceId: "inst-1",
          planId: FREE_PLAN.id,
          plans: [FREE_PLAN, KREDIT_PLAN],
          credit: { minIdr: 10_000 },
        })
      )
    )
    expect(html).toContain("10.000")
    expect(html).toContain('href="/billing#ai-credit"')
    expect(html).toContain("Buy AI credit")
    expect(html).toContain("See paid plans")
  })

  it("shows only the AI credit offer when Kredit is sold out", () => {
    const html = renderToStaticMarkup(
      createElement(
        FixedLang,
        { value: "en" },
        createElement(FreeUpsell, {
          instanceId: "inst-1",
          planId: FREE_PLAN.id,
          plans: [FREE_PLAN, { ...KREDIT_PLAN, available: false }],
          credit: { minIdr: 10_000 },
        })
      )
    )
    expect(html).toContain("Buy AI credit")
    expect(html).not.toContain("See paid plans")
  })

  it("shows only the plan offer without a credit offer", () => {
    const html = renderToStaticMarkup(
      createElement(
        FixedLang,
        { value: "en" },
        createElement(FreeUpsell, { instanceId: "inst-1", planId: FREE_PLAN.id, plans: [FREE_PLAN, KREDIT_PLAN], credit: null })
      )
    )
    expect(html).toContain("See paid plans")
    expect(html).not.toContain("Buy AI credit")
  })

  it("renders nothing on a paid instance even with a credit offer", () => {
    const html = renderToStaticMarkup(
      createElement(FreeUpsell, {
        instanceId: "inst-1",
        planId: PAID_PLAN.id,
        plans: [FREE_PLAN, PAID_PLAN, KREDIT_PLAN],
        credit: { minIdr: 10_000 },
      })
    )
    expect(html).toBe("")
  })

  it("renders nothing when neither offer exists", () => {
    const html = renderToStaticMarkup(
      createElement(FreeUpsell, {
        instanceId: "inst-1",
        planId: FREE_PLAN.id,
        plans: [FREE_PLAN, { ...KREDIT_PLAN, available: false }],
        credit: null,
      })
    )
    expect(html).toBe("")
  })

  it("renders nothing in mock mode when hosting-kredit is absent", () => {
    const html = renderToStaticMarkup(
      createElement(FreeUpsell, {
        instanceId: "inst-1",
        planId: MOCK_PLANS[0]!.id,
        plans: MOCK_PLANS,
      })
    )
    expect(html).toBe("")
  })

  it("shows the first-month promo offer on a free instance", () => {
    const promoPlan: Plan = { ...PAID_PLAN, firstMonthPriceIdr: 10_000 }
    const html = renderToStaticMarkup(
      createElement(
        FixedLang,
        { value: "id" },
        createElement(FreeUpsell, {
          instanceId: "inst-1",
          planId: FREE_PLAN.id,
          plans: [FREE_PLAN, promoPlan],
        })
      )
    )
    expect(html).toContain("10.000")
    expect(html).toContain("25.000")
    expect(html).toContain("Lihat paket berbayar")
    expect(html).toContain('href="/instances/inst-1/billing"')
  })

  it("renders Indonesian copy when language is id", () => {
    const html = renderToStaticMarkup(
      createElement(
        FixedLang,
        { value: "id" },
        createElement(FreeUpsell, {
          instanceId: "inst-1",
          planId: FREE_PLAN.id,
          plans: [FREE_PLAN, KREDIT_PLAN],
          credit: { minIdr: 10_000 },
        })
      )
    )
    expect(html).toContain("Paket gratis memakai model AI gratis")
    expect(html).toContain("US$1,5 setiap bulan")
    expect(html).toContain("Lihat paket berbayar")
    expect(html).toContain("Beli kredit AI")
  })
})
