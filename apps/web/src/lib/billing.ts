import type { BillingPayment, BillingStatus, BillingSubscription, Plan } from "./api/types"
import { formatDate, formatPriceIdr } from "./format"
import { translate, type T } from "./i18n"
import type { Lang } from "./prefs"

/** Plain-language status for a subscription. Always text, never only a color (DESIGN.md). */
export function billingStatusLabel(status: BillingStatus, cancelAtPeriodEnd: boolean): string {
  if (status === "ACTIVE" && cancelAtPeriodEnd) return "Active, renewal cancelled"
  switch (status) {
    case "PENDING_PAYMENT":
      return "Awaiting payment"
    case "ACTIVE":
      return "Active"
    case "GRACE":
      return "Payment overdue (grace period)"
    case "SUSPENDED":
      return "Suspended"
    case "ENDED":
      return "Ended"
  }
}

/** The SumoPod payment page, only while the invoice can still be paid. */
export function payableUrl(payment: BillingPayment | null, now = Date.now()): string | null {
  if (!payment || payment.status !== "PENDING" || !payment.paymentUrl) return null
  return new Date(payment.expiresAt).getTime() > now ? payment.paymentUrl : null
}

/** The latest payment in one line (Account and Billing pages). An unpaid invoice past its expiry reads as expired. */
export function paymentText(p: BillingPayment, t: T, lang: Lang, now = Date.now()): string {
  const amount = formatPriceIdr(p.amountIdr, lang)
  if (p.status === "PAID") return p.paidAt ? t("{amount}, paid {date}", { amount, date: formatDate(p.paidAt, lang) }) : amount
  if (p.status === "PENDING" && payableUrl(p, now)) return t("{amount}, waiting for payment", { amount })
  return p.status === "FAILED" ? t("{amount}, failed", { amount }) : t("{amount}, expired", { amount })
}

/** Whether the plan's first month price applies to this account (the API sends it only then, and only when it is lower). */
function hasFirstMonth(p: Pick<Plan, "monthlyPriceIdr" | "firstMonthPriceIdr">): boolean {
  return p.monthlyPriceIdr !== null && p.firstMonthPriceIdr !== null && p.firstMonthPriceIdr < p.monthlyPriceIdr
}

/** What the first payment of a plan costs this account: the first month price when it applies, else the monthly price. */
export function firstChargeIdr(p: Pick<Plan, "monthlyPriceIdr" | "firstMonthPriceIdr">): number | null {
  return hasFirstMonth(p) ? p.firstMonthPriceIdr : p.monthlyPriceIdr
}

/** "First month Rp 10.000, then Rp 25.000 per month", or null when the plan has no first month price for this account. */
export function firstMonthText(p: Pick<Plan, "monthlyPriceIdr" | "firstMonthPriceIdr">, t: T, lang: Lang): string | null {
  if (!hasFirstMonth(p)) return null
  return t("First month {promo}, then {price} per month", {
    promo: formatPriceIdr(p.firstMonthPriceIdr, lang),
    price: formatPriceIdr(p.monthlyPriceIdr, lang),
  })
}

/** A purchase the customer started but has not paid: there is no instance yet. */
export function isPendingPurchase(sub: BillingSubscription): boolean {
  return sub.status === "PENDING_PAYMENT" && sub.instanceId === null
}

/** The subscription that bills an instance. An unpaid upgrade (see `pendingUpgradeOf`) does not count until it is paid. */
export function subscriptionOfInstance(subs: BillingSubscription[] | undefined, instanceId: string) {
  return subs?.find((s) => s.instanceId === instanceId && s.status !== "PENDING_PAYMENT") ?? null
}

/** An upgrade of a free instance that waits for its first payment. */
export function pendingUpgradeOf(subs: BillingSubscription[] | undefined, instanceId: string) {
  return subs?.find((s) => s.instanceId === instanceId && s.status === "PENDING_PAYMENT") ?? null
}

/** Renewal is offered while the subscription is running, late, or suspended (backend `renew` rules). */
export function canRenew(sub: BillingSubscription): boolean {
  return sub.status === "ACTIVE" || sub.status === "GRACE" || sub.status === "SUSPENDED"
}

export function canCancelRenewal(sub: BillingSubscription): boolean {
  return (sub.status === "ACTIVE" || sub.status === "GRACE" || sub.status === "SUSPENDED") && !sub.cancelAtPeriodEnd
}

/** Paid-to-paid plan changes require a priced, non-current plan with no smaller CPU, memory, or storage. */
export function canSwitchToPlan(
  current: Pick<Plan, "id" | "cpuMillis" | "memoryMb" | "storageMb"> | undefined,
  target: Pick<Plan, "id" | "cpuMillis" | "memoryMb" | "storageMb" | "monthlyPriceIdr">
): boolean {
  if (!current || target.id === current.id || target.monthlyPriceIdr === null) return false
  return target.storageMb >= current.storageMb && target.memoryMb >= current.memoryMb && target.cpuMillis >= current.cpuMillis
}

export interface BillingNotice {
  kind: "grace" | "suspended"
  title: string
  body: string
  renewLabel: string
}

/**
 * The banner shown on every instance page when payment is late. Only grace and suspension need one;
 * a healthy subscription shows nothing. Dates come from the backend (PRD 10.1: 3 days grace, 30 days retention).
 */
export function billingNotice(
  sub: BillingSubscription | null,
  t: T = (s, v) => translate("en", s, v),
  lang: Lang = "en"
): BillingNotice | null {
  if (!sub) return null
  if (sub.status === "GRACE") {
    return {
      kind: "grace",
      title: t("Payment overdue"),
      body: sub.graceEndsAt
        ? t("Your instance keeps running until {date}. Renew before then, or it will be stopped.", { date: formatDate(sub.graceEndsAt, lang) })
        : t("Your instance keeps running for now. Renew soon, or it will be stopped."),
      renewLabel: t("Renew now"),
    }
  }
  if (sub.status === "SUSPENDED") {
    return {
      kind: "suspended",
      title: t("Instance suspended, scheduled for deletion"),
      body: sub.retentionEndsAt
        ? t("Your instance is stopped. Its data is kept until {date}, then permanently deleted. Renew to reactivate it.", {
            date: formatDate(sub.retentionEndsAt, lang),
          })
        : t("Your instance is stopped. Its data is kept for a limited time, then permanently deleted. Renew to reactivate it."),
      renewLabel: t("Renew now to prevent deletion"),
    }
  }
  return null
}

export type ReturnState = "waiting" | "paid" | "failed"

/** The subscription with the most recently issued invoice (latest expiresAt); see evaluateReturn. */
export function newestOrder(subs: BillingSubscription[]): (BillingSubscription & { latestPayment: BillingPayment }) | null {
  let best: (BillingSubscription & { latestPayment: BillingPayment }) | null = null
  for (const s of subs) {
    const p = s.latestPayment
    if (p && (!best || Date.parse(p.expiresAt) > Date.parse(best.latestPayment.expiresAt))) best = { ...s, latestPayment: p }
  }
  return best
}

/** The Deploy form prefilled with an unpaid order's name and plan, so a retry does not start from an empty form. */
export function deployAgainHref(sub: Pick<BillingSubscription, "name" | "planId">): string {
  return `/deploy?${new URLSearchParams({ name: sub.name, plan: sub.planId })}`
}

/** A renewal pays for an existing instance; the gateway returns to the same page for new orders and renewals. */
export function isRenewal(order: BillingSubscription | null): boolean {
  return order?.latestPayment?.purpose === "RENEWAL" && order.instanceId !== null
}

/**
 * Where to try again after a payment that did not go through: a renewal or an upgrade on its instance's billing page, a
 * new order on Deploy.
 */
export function retryHref(order: BillingSubscription): string {
  return order.instanceId !== null ? `/instances/${order.instanceId}/billing` : deployAgainHref(order)
}

/**
 * After the gateway sends the customer back, the backend callback may still be on its way. Judge only
 * the most recently issued invoice (the one the customer just returned from), so older abandoned
 * purchases with expired invoices do not turn a successful payment into "failed".
 * shortcut: "most recent" is the latest expiresAt (issue time + fixed expiry) because the customer API
 * does not expose the merchant order id from `?payment=`; match on that id if it is ever exposed.
 */
export function evaluateReturn(subs: BillingSubscription[], now = Date.now()): ReturnState {
  const latest = newestOrder(subs)?.latestPayment
  if (!latest) return subs.some(isPendingPurchase) ? "failed" : "paid"
  if (latest.status === "PAID") return "paid"
  if (latest.status === "PENDING" && Date.parse(latest.expiresAt) > now) return "waiting"
  return "failed"
}
