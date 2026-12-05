"use client"

import { Badge } from "@/components/ui/badge"
import type { Plan } from "@/lib/api"
import { hostingShareIdr } from "@/lib/credit-value"
import { formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"

/** Marks the plan the dashboard recommends to a free customer (`upsellPlan`). */
export function RecommendedBadge() {
  const t = useT()
  return <Badge variant="outline">{t("Recommended to start")}</Badge>
}

/**
 * What a plan's monthly AI credit is worth in Rupiah, and what hosting costs once it is counted. Renders nothing without a
 * known `creditIdr` (no rate, no credit): the plan card then reads as before, never with a guessed rate.
 */
export function CreditValueLine({ plan, creditIdr }: { plan: Plan; creditIdr: number | null }) {
  const t = useT()
  const lang = useLang()
  if (creditIdr === null || !plan.includedCreditUsd) return null

  const credit = formatUsdAmount(plan.includedCreditUsd, lang)
  const hostingIdr = hostingShareIdr(plan.monthlyPriceIdr, creditIdr)
  return (
    <p className="text-muted-foreground">
      {hostingIdr === null
        ? t("US${credit} AI credit is worth about {creditIdr}.", { credit, creditIdr: formatPriceIdr(creditIdr, lang) })
        : t("US${credit} AI credit is worth about {creditIdr}, so hosting costs about {hostingIdr}.", {
            credit,
            creditIdr: formatPriceIdr(creditIdr, lang),
            hostingIdr: formatPriceIdr(hostingIdr, lang),
          })}
    </p>
  )
}
