/**
 * Public price list. All amounts are whole rupiah. These are the current monthly prices
 * (Hosting stays at Rp25.000/month).
 */

import { FREE_TRIAL_LAST_DAY, hideProPlans } from "./site"

export type PlanId = "hosting" | "hosting-kredit" | "pro" | "pro-kredit"

export type Plan = {
  id: PlanId
  name: string
  /** Current monthly price in Rupiah. */
  priceIdr: number
  /** Price of an account's first paid month; must match `Plan.firstMonthPriceIdr` in the production database. Absent: no promo. */
  firstMonthPriceIdr?: number
  /** NibieRouter credit granted with every paid period, in US dollars (may be fractional). 0 means none. */
  creditUsd: number
  /** CPU cores, RAM and disk of the instance; must match `Plan.cpuMillis`, `memoryMb` and `storageMb` in the production database. */
  cpu: number
  ramGb: number
  storageGb: number
  /** Who this plan fits best (Pricing Ladder Option C). */
  audience: "byok" | "kredit"
}

export const PLAN_SPECS = {
  app: "Hermes Agent",
  region: "Jakarta",
} as const

// Hosting 5 GB since 2026-11-17 (Hermes warns about low disk below 2 GiB free), 10 GB since 2026-12-05 (owner); Kredit 10 GB since 2026-11-20 (owner).
// Pro plans since 2026-11-23 (owner, deploy/sql/2026-11-23-pro-plans.sql).
export const PLANS: readonly Plan[] = [
  { id: "hosting", name: "Hosting", priceIdr: 25_000, firstMonthPriceIdr: 10_000, creditUsd: 0, cpu: 1, ramGb: 1, storageGb: 10, audience: "byok" },
  { id: "hosting-kredit", name: "Hosting + Kredit AI", priceIdr: 50_000, creditUsd: 1.5, cpu: 1, ramGb: 1, storageGb: 10, audience: "kredit" },
  { id: "pro", name: "Pro", priceIdr: 49_000, creditUsd: 0, cpu: 2, ramGb: 2, storageGb: 20, audience: "byok" },
  { id: "pro-kredit", name: "Pro + Kredit AI", priceIdr: 79_000, creditUsd: 2, cpu: 2, ramGb: 2, storageGb: 20, audience: "kredit" },
]

/** Limited pilot offer built on top of existing Hosting + Kredit AI plus a one-time setup fee (not a new recurring plan). */
export const ASSISTED_SETUP_PILOT = {
  planId: "hosting-kredit" as const,
  planName: "Hosting + Kredit AI",
  monthlyPriceIdr: 50_000,
  setupFeeIdr: 100_000,
  creditUsd: 1.5,
} as const

export const PRO_PLAN_IDS: readonly PlanId[] = ["pro", "pro-kredit"]

/** Plans shown on the public pricing pages. Pro plans are hidden while NEXT_PUBLIC_HIDE_PRO_PLANS=true. */
export function visiblePlans(hidePro: boolean = hideProPlans()): readonly Plan[] {
  return hidePro ? PLANS.filter((p) => !PRO_PLAN_IDS.includes(p.id)) : PLANS
}

/** Plans that have a first month price, for the terms page. */
export const FIRST_MONTH_PLANS = PLANS.filter((p) => p.firstMonthPriceIdr !== undefined)

/** "Bulan pertama Rp 10.000, lalu Rp 25.000 per bulan", or null when the plan has no first month price. */
export function firstMonthLine(plan: Pick<Plan, "priceIdr" | "firstMonthPriceIdr">): string | null {
  if (plan.firstMonthPriceIdr === undefined) return null
  return `Bulan pertama ${formatIdr(plan.firstMonthPriceIdr)}, lalu ${formatIdr(plan.priceIdr)} per bulan`
}

/** Smallest plan on sale, for the "from X" line in the intros. */
export const MIN_CPU = Math.min(...PLANS.map((p) => p.cpu))
export const MIN_RAM_GB = Math.min(...PLANS.map((p) => p.ramGb))
export const MIN_STORAGE_GB = Math.min(...PLANS.map((p) => p.storageGb))

/** Shared intro sentence of the pricing section and the /harga page. */
export const PRICING_INTRO = `Uji coba Starter Free 14 hari bisa dimulai sampai ${FREE_TRIAL_LAST_DAY}, selama kapasitas server tersedia. Paket berbayar mulai ${MIN_CPU} CPU, ${MIN_RAM_GB} GB RAM, dan penyimpanan ${MIN_STORAGE_GB} GB di region ${PLAN_SPECS.region}.`

const idr = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 })

/** 25000 -> "Rp 25.000" (always dot-grouped, independent of the runtime locale data). */
export function formatIdr(amount: number): string {
  return `Rp ${idr.format(amount).replace(/[,\s ]/g, ".")}`
}

const usd = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 })

/** 1.5 -> "1,5", 2 -> "2" (decimal comma, no trailing zeros, no currency sign). */
export function formatUsd(amount: number): string {
  return usd.format(amount)
}

/** Credit of one plan as shown in copy, from the plan data: "$1,5". */
export function creditText(id: Plan["id"]): string {
  return `$${formatUsd(PLANS.find((p) => p.id === id)!.creditUsd)}`
}

/** Credit amounts of the Kredit plans in plan order, from the plan data: "$1,5 atau $2". */
export function creditAmountsText(plans: readonly Pick<Plan, "creditUsd">[]): string {
  return plans
    .filter((p) => p.creditUsd > 0)
    .map((p) => `$${formatUsd(p.creditUsd)}`)
    .join(" atau ")
}

export const CREDIT_AMOUNTS_TEXT = creditAmountsText(PLANS)
