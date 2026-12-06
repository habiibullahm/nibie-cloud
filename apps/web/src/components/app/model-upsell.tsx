"use client"

import Link from "next/link"
import { Lock } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { Plan } from "@/lib/api"
import { formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"
import { upsellPlan } from "@/lib/upsell-plan"

/**
 * Shown next to the locked paid models of a free plan: offers the Kredit plan and, when the wallet is on, AI credit.
 * The server still refuses paid models; this card only points at what unlocks them.
 */
export function ModelUpsell({
  lockedCount,
  plans,
  walletOn,
  planAction,
  className,
}: {
  lockedCount: number
  plans?: Plan[]
  walletOn: boolean
  /** `href`: link to the plan page. `onChoose`: pick the plan in place (Deploy form). */
  planAction?: { href: string } | { onChoose: (planId: string) => void }
  className?: string
}) {
  const t = useT()
  const lang = useLang()
  if (lockedCount <= 0) return null

  const found = upsellPlan(plans)
  // Without a planAction (the AI models page) the card offers credit only: there is nowhere to send a plan choice.
  const plan = found && planAction ? found : null

  return (
    <Alert className={className} aria-labelledby="model-upsell-title">
      <Lock aria-hidden="true" />
      <AlertTitle id="model-upsell-title">{t("{count} paid models are locked on the free plan", { count: lockedCount })}</AlertTitle>
      <AlertDescription>
        {plan ? (
          <p>
            {t("{plan} costs {price} per month and includes US${credit} AI credit every month.", {
              plan: plan.name,
              price: formatPriceIdr(plan.monthlyPriceIdr, lang),
              credit: formatUsdAmount(plan.includedCreditUsd!, lang),
            })}
          </p>
        ) : null}
        {walletOn ? <p>{t("Or buy AI credit from your wallet; paid models unlock while you have AI balance.")}</p> : null}
        {!plan && !walletOn ? <p>{t("Your plan includes the free models. Paid models unlock with a paid plan or AI balance.")}</p> : null}
        {plan || walletOn ? (
          <div className="flex flex-wrap gap-2 pt-2">
            {plan && planAction && "href" in planAction ? (
              <Button asChild variant="outline" size="sm">
                <Link href={planAction.href}>{t("See paid plans")}</Link>
              </Button>
            ) : null}
            {plan && planAction && "onChoose" in planAction ? (
              <Button type="button" variant="outline" size="sm" onClick={() => planAction.onChoose(plan.id)}>
                {t("Switch to {plan}", { plan: plan.name })}
              </Button>
            ) : null}
            {walletOn ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/billing#ai-credit">{t("Buy AI credit")}</Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
