"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CreditValueLine, RecommendedBadge } from "@/components/app/plan-offer"
import type { Plan } from "@/lib/api"
import { firstMonthText } from "@/lib/billing"
import { formatCpu, formatMb, formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"
import { cn } from "@/lib/utils"

/** One plan a free instance can upgrade to. The page owns the pay flow; this card only shows the plan and its button. */
export function UpgradeCard({
  plan,
  recommended,
  selected = false,
  pendingPayment = false,
  creditIdr,
  disabled,
  label,
  onUpgrade,
}: {
  plan: Plan
  recommended: boolean
  selected?: boolean
  pendingPayment?: boolean
  /** The plan's monthly credit in Rupiah at the AI credit rate; null when the rate is unknown. */
  creditIdr: number | null
  disabled: boolean
  label: string
  onUpgrade: () => void
}) {
  const t = useT()
  const lang = useLang()
  const emphasized = selected || pendingPayment
  return (
    <li className={cn("grid gap-3 rounded-md border bg-card p-4", emphasized && "border-foreground bg-elevated")}>
      <span className="flex flex-wrap items-start justify-between gap-2">
        <span className="type-label">{plan.name}</span>
        {pendingPayment ? (
          <Badge variant="outline">{t("Awaiting payment")}</Badge>
        ) : selected ? (
          <Badge variant="outline">{t("Selected plan")}</Badge>
        ) : recommended ? (
          <RecommendedBadge />
        ) : null}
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
      {!plan.includedCreditUsd ? (
        <p className="text-muted-foreground">
          {t("Hosting only. AI usage is billed separately by NibieRouter or your own provider.")}
        </p>
      ) : null}
      <CreditValueLine plan={plan} creditIdr={creditIdr} />
      <Button variant={emphasized ? "default" : "outline"} className="mt-auto" disabled={disabled} onClick={onUpgrade}>
        {label}
      </Button>
    </li>
  )
}
