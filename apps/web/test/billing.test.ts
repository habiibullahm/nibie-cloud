import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ usePathname: () => "/instances/i1/billing" }))

import { ActionConfirmation } from "../src/components/app/action-confirmation"
import { PlanChangeSection } from "../src/app/(app)/instances/[id]/billing/plan-change-section"
import { errorMessage } from "../src/hooks/use-hermes"
import { ApiError } from "../src/lib/api/client"
import { FixedLang, translate } from "../src/lib/i18n"
import { invoiceItem } from "../src/lib/invoice"
import type { BillingPayment, BillingSubscription, Plan } from "../src/lib/api/types"
import {
  billingNotice,
  billingStatusLabel,
  canCancelRenewal,
  canRenew,
  canSwitchToPlan,
  deployAgainHref,
  evaluateReturn,
  isPendingPurchase,
  isRenewal,
  retryHref,
  payableUrl,
  paymentText,
  pendingUpgradeOf,
  subscriptionOfInstance,
} from "../src/lib/billing"

const NOW = Date.parse("2026-11-15T00:00:00Z")
const HOUR = 3_600_000

function payment(over: Partial<BillingPayment> = {}): BillingPayment {
  return {
    id: "p1",
    subscriptionId: "s1",
    status: "PENDING",
    purpose: "NEW",
    method: "QRIS",
    amountIdr: 25000,
    paymentUrl: "https://pay.example.test/x",
    expiresAt: new Date(NOW + HOUR).toISOString(),
    paidAt: null,
    ...over,
  }
}
function sub(over: Partial<BillingSubscription> = {}): BillingSubscription {
  return {
    id: "s1",
    planId: "plan",
    planName: "Hosting",
    instanceId: "i1",
    name: "agent",
    status: "ACTIVE",
    currentPeriodEnd: new Date(NOW + 10 * 24 * HOUR).toISOString(),
    cancelAtPeriodEnd: false,
    autoRenew: true,
    graceEndsAt: null,
    retentionEndsAt: null,
    createdAt: new Date(NOW - 20 * 24 * HOUR).toISOString(),
    latestPayment: null,
    ...over,
  }
}

describe("billingStatusLabel", () => {
  it("says every status in words", () => {
    expect(billingStatusLabel("PENDING_PAYMENT", false)).toBe("Awaiting payment")
    expect(billingStatusLabel("ACTIVE", false)).toBe("Active")
    expect(billingStatusLabel("ACTIVE", true)).toBe("Active, renewal cancelled")
    expect(billingStatusLabel("GRACE", false)).toBe("Payment overdue (grace period)")
    expect(billingStatusLabel("SUSPENDED", false)).toBe("Suspended")
    expect(billingStatusLabel("ENDED", false)).toBe("Ended")
  })
})

describe("payableUrl", () => {
  it("returns the URL only for a pending, unexpired invoice", () => {
    expect(payableUrl(payment(), NOW)).toBe("https://pay.example.test/x")
    expect(payableUrl(payment({ status: "PAID" }), NOW)).toBeNull()
    expect(payableUrl(payment({ status: "FAILED" }), NOW)).toBeNull()
    expect(payableUrl(payment({ expiresAt: new Date(NOW - 1).toISOString() }), NOW)).toBeNull()
    expect(payableUrl(payment({ paymentUrl: null }), NOW)).toBeNull()
    expect(payableUrl(null, NOW)).toBeNull()
  })
})

describe("renewal rules", () => {
  it("offers renew while running, late or suspended, and not otherwise", () => {
    expect(canRenew(sub())).toBe(true)
    expect(canRenew(sub({ status: "GRACE" }))).toBe(true)
    expect(canRenew(sub({ status: "SUSPENDED" }))).toBe(true)
    expect(canRenew(sub({ status: "ENDED" }))).toBe(false)
    expect(canRenew(sub({ status: "PENDING_PAYMENT", instanceId: null }))).toBe(false)
  })
  it("offers cancel only when renewal is still scheduled", () => {
    expect(canCancelRenewal(sub())).toBe(true)
    expect(canCancelRenewal(sub({ cancelAtPeriodEnd: true }))).toBe(false)
    expect(canCancelRenewal(sub({ status: "ENDED" }))).toBe(false)
  })
})

describe("billingNotice", () => {
  it("is empty for a healthy or missing subscription", () => {
    expect(billingNotice(null)).toBeNull()
    expect(billingNotice(sub())).toBeNull()
    expect(billingNotice(sub({ cancelAtPeriodEnd: true }))).toBeNull()
  })
  it("warns during grace with the end date", () => {
    const n = billingNotice(sub({ status: "GRACE", graceEndsAt: "2026-11-18T00:00:00Z" }))
    expect(n?.kind).toBe("grace")
    expect(n?.body).toContain("18 November 2026")
  })
  it("states the deletion date when suspended", () => {
    const n = billingNotice(sub({ status: "SUSPENDED", retentionEndsAt: "2026-12-10T00:00:00Z" }))
    expect(n?.kind).toBe("suspended")
    expect(n?.title).toContain("scheduled for deletion")
    expect(n?.body).toContain("10 December 2026")
    expect(n?.renewLabel).toBe("Renew now to prevent deletion")
  })
  it("does not invent a date when the backend sent none", () => {
    expect(billingNotice(sub({ status: "SUSPENDED" }))?.body).toContain("limited time")
  })
})

describe("purchases and lookup", () => {
  it("recognises a purchase without an instance", () => {
    expect(isPendingPurchase(sub({ status: "PENDING_PAYMENT", instanceId: null }))).toBe(true)
    expect(isPendingPurchase(sub())).toBe(false)
  })
  it("finds the subscription of an instance", () => {
    const subs = [sub({ id: "a", instanceId: "i1" }), sub({ id: "b", instanceId: "i2" })]
    expect(subscriptionOfInstance(subs, "i2")?.id).toBe("b")
    expect(subscriptionOfInstance(subs, "zz")).toBeNull()
    expect(subscriptionOfInstance(undefined, "i1")).toBeNull()
  })
})

describe("evaluateReturn", () => {
  const other = payment({ id: "p2", subscriptionId: "s2", expiresAt: new Date(NOW + 2 * HOUR).toISOString() })
  const rows = [sub({ latestPayment: payment() }), sub({ id: "s2", instanceId: "i2", latestPayment: other })]
  it("matches the returned invoice regardless of expiry order or unrelated payments", () => {
    for (const status of ["PAID", "PENDING"] as const) {
      const list = [sub({ ...rows[1], latestPayment: { ...other, status } }), rows[0]!]
      expect(evaluateReturn(list, payment(), undefined, NOW)?.state).toBe("waiting")
      expect(evaluateReturn(list, payment({ status: "PAID" }))?.order.id).toBe("s1")
    }
  })
  it("does not confirm missing, stale, ambiguous or wrong-instance returns", () => {
    expect(evaluateReturn([], payment())).toBeNull()
    expect(evaluateReturn(rows, undefined)).toBeNull()
    expect(evaluateReturn(rows, payment({ id: "old" }))).toBeNull()
    expect(evaluateReturn(rows, payment(), "i2")).toBeNull()
    expect(evaluateReturn([...rows, ...rows], payment())).toBeNull()
  })
  it("tracks delayed confirmation and terminal failures", () => {
    for (const status of ["FAILED", "EXPIRED"] as const)
      expect(evaluateReturn(rows, payment({ status }), undefined, NOW)?.state).toBe("failed")
    expect(evaluateReturn(rows, payment(), undefined, NOW + HOUR)?.state).toBe("failed")
    expect(evaluateReturn(rows, payment({ status: "PAID" }))?.state).toBe("paid")
  })
})

describe("deployAgainHref", () => {
  it("prefills the deploy form with the order's name and plan, encoded", () => {
    expect(deployAgainHref({ name: "my bot & co", planId: "p1" })).toBe("/deploy?name=my+bot+%26+co&plan=p1")
  })
})

describe("isRenewal and retryHref", () => {
  const renewal = sub({ instanceId: "i1", planId: "p1", name: "bot", latestPayment: payment({ purpose: "RENEWAL" }) })
  const fresh = sub({ status: "PENDING_PAYMENT", instanceId: null, planId: "p1", name: "bot", latestPayment: payment({ purpose: "NEW" }) })
  it("tells a renewal of an existing instance from a new order", () => {
    expect(isRenewal(renewal)).toBe(true)
    expect(isRenewal(fresh)).toBe(false)
    expect(isRenewal(null)).toBe(false)
  })
  it("retries a renewal on its billing page and a new order on Deploy", () => {
    expect(retryHref(renewal)).toBe("/instances/i1/billing")
    expect(retryHref(fresh)).toBe("/deploy?name=bot&plan=p1")
  })
})

describe("upgrade of a free instance", () => {
  const upgrade = sub({ id: "u1", status: "PENDING_PAYMENT", instanceId: "i1", latestPayment: payment() })
  it("is not the instance's subscription until it is paid", () => {
    expect(subscriptionOfInstance([upgrade], "i1")).toBeNull()
    expect(pendingUpgradeOf([upgrade], "i1")?.id).toBe("u1")
    const paid = { ...upgrade, status: "ACTIVE" as const }
    expect(subscriptionOfInstance([paid], "i1")?.id).toBe("u1")
    expect(pendingUpgradeOf([paid], "i1")).toBeNull()
  })
  it("retries on the instance's billing page", () => {
    expect(retryHref(upgrade)).toBe("/instances/i1/billing")
  })
})

describe("paymentText", () => {
  const t = (text: string, vars?: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k]))

  it("calls an unpaid invoice past its expiry expired, not waiting", () => {
    expect(paymentText(payment(), t, "en", NOW)).toMatch(/waiting for payment$/)
    expect(paymentText(payment({ expiresAt: new Date(NOW - HOUR).toISOString() }), t, "en", NOW)).toMatch(/expired$/)
  })
})

describe("errorMessage", () => {
  it("maps region_not_for_paid to the Jakarta upgrade message", () => {
    const err = new ApiError(409, "region_not_for_paid", "Paid plans run in Jakarta only")
    expect(errorMessage(err, (s) => translate("en", s))).toBe(
      "This instance runs in Singapore. Paid plans run in Jakarta. Contact support to move it first."
    )
    expect(errorMessage(err)).toBe(
      "Instance ini berjalan di Singapura. Paket berbayar berjalan di Jakarta. Hubungi bantuan untuk memindahkannya dulu."
    )
    expect(errorMessage(err, (s) => translate("id", s))).toBe(
      "Instance ini berjalan di Singapura. Paket berbayar berjalan di Jakarta. Hubungi bantuan untuk memindahkannya dulu."
    )
  })

  it("maps plan change errors to clear English and Indonesian messages", () => {
    const en = (s: string) => translate("en", s)
    const id = (s: string) => translate("id", s)
    const renewalOpen = new ApiError(409, "renewal_open", "open")
    expect(errorMessage(renewalOpen, en)).toBe("Pay or let the open renewal invoice expire first.")
    expect(errorMessage(renewalOpen, id)).toBe("Bayar dulu tagihan perpanjangan yang terbuka atau tunggu sampai kedaluwarsa.")

    const notAllowed = new ApiError(409, "plan_change_not_allowed", "no")
    expect(errorMessage(notAllowed, en)).toBe("You cannot switch to this plan.")
    expect(errorMessage(notAllowed, id)).toBe("Kamu tidak bisa pindah ke paket ini.")

    const notChangeable = new ApiError(409, "subscription_not_changeable", "no")
    expect(errorMessage(notChangeable, en)).toBe("This subscription cannot change plan right now.")
    expect(errorMessage(notChangeable, id)).toBe("Langganan ini tidak bisa ganti paket sekarang.")
  })
})

describe("plan change UI", () => {
  const mkPlan = (over: Partial<Plan> & Pick<Plan, "id" | "name">): Plan => ({
    slug: over.name.toLowerCase(),
    cpuMillis: 1000,
    memoryMb: 1024,
    storageMb: 5120,
    pids: 128,
    backupRetentionDays: null,
    customDomain: null,
    monthlyPriceIdr: 25_000,
    firstMonthPriceIdr: null,
    includedCreditUsd: null,
    available: true,
    ...over,
  })
  const free = mkPlan({ id: "p-free", name: "Free", cpuMillis: 500, memoryMb: 256, storageMb: 1024, monthlyPriceIdr: null })
  const hosting = mkPlan({ id: "p-host", name: "Hosting", storageMb: 5120, monthlyPriceIdr: 25_000 })
  const hostingKredit = mkPlan({ id: "p-hk", name: "Hosting + Kredit", storageMb: 10240, monthlyPriceIdr: 50_000, includedCreditUsd: 2 })
  const pro = mkPlan({ id: "p-pro", name: "Pro", cpuMillis: 2000, memoryMb: 4096, storageMb: 20480, monthlyPriceIdr: 49_000 })
  const proKredit = mkPlan({ id: "p-pk", name: "Pro + Kredit", cpuMillis: 2000, memoryMb: 4096, storageMb: 20480, monthlyPriceIdr: 79_000, includedCreditUsd: 3 })

  it("canSwitchToPlan allows only priced non-current plans with no smaller resources", () => {
    expect(canSwitchToPlan(hostingKredit, free)).toBe(false)
    expect(canSwitchToPlan(hostingKredit, hosting)).toBe(false)
    expect(canSwitchToPlan(hostingKredit, hostingKredit)).toBe(false)
    expect(canSwitchToPlan(hostingKredit, pro)).toBe(true)
    expect(canSwitchToPlan(pro, proKredit)).toBe(true)
  })

  it("billing page offers a switch only to plans with no smaller resources", () => {
    const html = renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(
          FixedLang,
          { value: "en" },
          createElement(
            ActionConfirmation,
            null,
            createElement(PlanChangeSection, {
              sub: sub({ planId: hostingKredit.id, planName: hostingKredit.name }),
              current: hostingKredit,
              plans: [free, hosting, hostingKredit, pro, proKredit],
            })
          )
        )
      )
    )
    expect(html).toContain("Switch to Pro")
    expect(html).toContain("Switch to Pro + Kredit")
    expect(html).toContain("Current plan")
    expect(html).toContain("Not available as a switch")
    expect(html).not.toContain("Switch to Free")
    expect(html).not.toContain("Switch to Hosting")
    expect(html).not.toContain("coming soon")
    expect(html).toContain("The period end stays the same. Moving to a smaller plan is not possible yet.")
    expect(html).toContain("Hosting only. AI usage is billed separately.")
    expect(html).toContain("Includes US$3 AI credit every month, in NibieRouter")
  })

  it("highlights a picked target plan and explains when the picked plan is current or ineligible", () => {
    const renderSwitch = (picked: string) =>
      renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(
            FixedLang,
            { value: "en" },
            createElement(
              ActionConfirmation,
              null,
              createElement(PlanChangeSection, {
                sub: sub({ planId: hostingKredit.id, planName: hostingKredit.name }),
                current: hostingKredit,
                plans: [free, hosting, hostingKredit, pro, proKredit],
                picked,
              })
            )
          )
        )
      )
    expect(renderSwitch("Pro")).toContain("Selected plan")
    expect(renderSwitch("Hosting + Kredit")).toContain("Hosting + Kredit is already your current plan.")
    expect(renderSwitch("Hosting")).toContain("Hosting is not available as a switch")
  })

  it("renders HOSTING_PLAN_CHANGE invoice items in English and Indonesian", () => {
    expect(
      invoiceItem({ kind: "HOSTING_PLAN_CHANGE", planName: "Pro", instanceName: "my-bot" }, (s, v) => translate("en", s, v))
    ).toBe("Plan change to Pro: my-bot")
    expect(
      invoiceItem({ kind: "HOSTING_PLAN_CHANGE", planName: "Pro", instanceName: "my-bot" }, (s, v) => translate("id", s, v))
    ).toBe("Ganti paket ke Pro: my-bot")
  })
})
