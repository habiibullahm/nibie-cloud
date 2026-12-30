import type { Plan } from "@/lib/api/types"
import { visiblePackages } from "@/lib/plan-visibility"
import { cheapestPlan } from "@/lib/trial"
import { upsellPlan } from "@/lib/upsell-plan"

const PACKAGE_SLUGS: Readonly<Record<string, string>> = {
  hosting: "Hosting",
  "hosting-kredit": "Hosting + Kredit AI",
  pro: "Pro",
  "pro-kredit": "Pro + Kredit AI",
}

/**
 * Resolves a `?package=` query value (exact name, case-insensitive name, or slug) against visible packages.
 * Returns the canonical package name, or `""` when absent, unknown, or hidden.
 */
export function normalizePackageParam(raw: string | null | undefined, hidePro?: boolean): string {
  const trimmed = raw?.trim() ?? ""
  if (!trimmed) return ""
  const lower = trimmed.toLowerCase()
  const allowed = visiblePackages(hidePro)
  const byName = allowed.find((name) => name.toLowerCase() === lower)
  if (byName) return byName
  const fromSlug = PACKAGE_SLUGS[lower]
  if (fromSlug && allowed.includes(fromSlug)) return fromSlug
  return ""
}

/** Matches a plan by id, case-insensitive slug, or case-insensitive name. */
export function matchPlan(plans: readonly Plan[], picked: string | null | undefined): Plan | undefined {
  const trimmed = picked?.trim() ?? ""
  if (!trimmed) return undefined
  const lower = trimmed.toLowerCase()
  return (
    plans.find((p) => p.id === trimmed) ??
    plans.find((p) => p.slug.toLowerCase() === lower) ??
    plans.find((p) => p.name.toLowerCase() === lower)
  )
}

/** Best available paid alternative when the chosen plan is unavailable or closed. */
export function alternativePaidPlan(plans: readonly Plan[], excludeId?: string): Plan | null {
  const candidates = plans.filter((p) => p.id !== excludeId)
  return upsellPlan(candidates) ?? cheapestPlan(candidates)
}

/** Appends `?package=<choice>` (encoded) when `choice` is non-empty, leaving `path` untouched otherwise. */
export function withPackageQuery(path: string, choice: string | null | undefined): string {
  const trimmed = choice?.trim() ?? ""
  if (!trimmed) return path
  const sep = path.includes("?") ? "&" : "?"
  return `${path}${sep}package=${encodeURIComponent(trimmed)}`
}

/** Appends `?plan=<planId>` (encoded) when `planId` is non-empty, leaving `path` untouched otherwise. */
export function withPlanQuery(path: string, planId: string | null | undefined): string {
  const trimmed = planId?.trim() ?? ""
  if (!trimmed) return path
  const sep = path.includes("?") ? "&" : "?"
  return `${path}${sep}plan=${encodeURIComponent(trimmed)}`
}
