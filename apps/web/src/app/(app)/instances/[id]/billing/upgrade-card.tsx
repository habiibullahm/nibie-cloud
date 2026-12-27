"use client"

import { Button } from "@/components/ui/button"
import { CreditValueLine, RecommendedBadge } from "@/components/app/plan-offer"
import type { Plan } from "@/lib/api"
import { firstMonthText } from "@/lib/billing"
import { formatCpu, formatMb, formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"

/** One plan a free instance can upgrade to. The page owns the pay flow; this card only shows the plan and its button. */
export function UpgradeCard({
  plan,
  recommended,
  creditIdr,
  disabled,
  label,
  onUpgrade,
}: {
  plan: Plan
  recommended: boolean
  /** The plan's monthly credit in Rupiah at the AI credit rate; null when the rate is unknown. */
  creditIdr: number | null
  disabled: boolean
  label: string
  onUpgrade: () => void
}) {
  const t = useT()
  const lang = useLang()
  return (
    <li className="grid gap-3 rounded-md border bg-card p-4">
      <span className="flex items-start justify-between gap-2">
        <span className="type-label">{plan.name}</span>
        {recommended ? <RecommendedBadge /> : null}
      </span>
      <p className="type-mono text-muted-foreground">
        {formatCpu(plan.cpuMillis)} · {formatMb(plan.memoryMb)} · {formatMb(plan.storageMb)}
      </p>
      <p className="text-muted-foreground">
        {firstMonthText(plan, t, lang) ?? t("{price} per 30 days", { price: formatPriceIdr(plan.monthlyPriceIdr, lang) })}
        {plan.includedCreditUsd
          ? ` · ${t("includes US${amount} AI credit every month", { amount: formatUsdAmount(plan.includedCreditUsd, lang) })}`
          : ""}
      </p>
      <CreditValueLine plan={plan} creditIdr={creditIdr} />
      {plan.monthlyPriceIdr !== null && plan.includedCreditUsd === null ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t("Best when you use your own AI provider key.")}</p>
      ) : null}
      <Button variant="outline" className="mt-auto" disabled={disabled} onClick={onUpgrade}>
        {label}
      </Button>
    </li>
  )
}
