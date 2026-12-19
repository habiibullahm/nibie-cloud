/** Pro plan slugs hidden from new-customer selection while NEXT_PUBLIC_HIDE_PRO_PLANS=true. */
export const PRO_PLAN_SLUGS = ["pro", "pro-kredit"] as const

/** Build-time switch matching the backend's HIDE_PRO_PLANS. Default: off (show all plans). */
export function hideProPlans(raw: string | undefined = process.env.NEXT_PUBLIC_HIDE_PRO_PLANS): boolean {
  return raw?.trim().toLowerCase() === "true"
}

/** Package pre-selection names used by the register and OAuth callback routes. */
export const PACKAGE_NAMES = ["Hosting", "Hosting + Kredit AI", "Pro", "Pro + Kredit AI"] as const
const PRO_PACKAGES = new Set<string>(["Pro", "Pro + Kredit AI"])

/** Filters hidden Pro plans out of a plan list, keeping the input order. */
export function visiblePlans<T extends { slug: string }>(plans: readonly T[], hidePro: boolean = hideProPlans()): T[] {
  return hidePro ? plans.filter((p) => !(PRO_PLAN_SLUGS as readonly string[]).includes(p.slug)) : [...plans]
}

/** Package names accepted from the landing `?package=` parameter while Pro plans are hidden. */
export function visiblePackages(hidePro: boolean = hideProPlans()): string[] {
  return hidePro ? PACKAGE_NAMES.filter((name) => !PRO_PACKAGES.has(name)) : [...PACKAGE_NAMES]
}
