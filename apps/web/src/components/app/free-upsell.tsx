"use client"

import Link from "next/link"
import { Info } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { Plan } from "@/lib/api"
import { formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { useLocale, useT } from "@/lib/i18n"
import { upsellPlan } from "@/lib/upsell-plan"

/**
 * Shown on the overview of a free instance, explaining why free models can feel slow. It offers the Kredit plan, when
 * it is for sale, and a small first purchase of AI credit from the wallet, when the caller passes `credit`.
 */
export function FreeUpsell({
  instanceId,
  planId,
  plans,
  credit,
  className,
}: {
  instanceId: string
  planId: string
  plans?: Plan[]
  /** The wallet can buy AI credit and the customer has none yet: `minIdr` is the server's smallest purchase. */
  credit?: { minIdr: number } | null
  className?: string
}) {
  const t = useT()
  const lang = useLocale()

  if (!plans) return null
  const current = plans.find((p) => p.id === planId)
  if (!current || current.monthlyPriceIdr !== null) return null

  const found = upsellPlan(plans)
  const kredit = found && found.monthlyPriceIdr !== null && found.includedCreditUsd ? found : null
  const promo =
    plans.find(
      (p) => p.available && p.monthlyPriceIdr !== null && p.firstMonthPriceIdr !== null && p.firstMonthPriceIdr < p.monthlyPriceIdr
    ) ?? null
  if (!kredit && !promo && !credit) return null

  return (
    <Alert className={className} aria-labelledby="free-upsell-title">
      <Info aria-hidden="true" />
      <AlertTitle id="free-upsell-title">{t("Free plan uses free AI models")}</AlertTitle>
      <AlertDescription>
        {promo ? (
          <p>
            {t("Upgrade to {plan} for {promo} in the first month (then {price} per month), keeping your agent and data.", {
              plan: promo.name,
              promo: formatPriceIdr(promo.firstMonthPriceIdr, lang),
              price: formatPriceIdr(promo.monthlyPriceIdr, lang),
            })}
          </p>
        ) : null}
        {kredit ? (
          <p>
            {t(
              "Free models can be slow or limited when busy. {plan} costs {price} per month and includes US${credit} AI credit every month for faster models.",
              {
                plan: kredit.name,
                price: formatPriceIdr(kredit.monthlyPriceIdr, lang),
                credit: formatUsdAmount(kredit.includedCreditUsd!, lang),
              }
            )}
          </p>
        ) : null}
        {credit ? (
          <p>
            {t(
              "Or start small: buy AI credit from {min} with your wallet. That covers hundreds of messages on fast models, and paid models unlock while you have AI balance.",
              { min: formatPriceIdr(credit.minIdr, lang) }
            )}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-2">
          {kredit || promo ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/instances/${instanceId}/billing`}>{t("See paid plans")}</Link>
            </Button>
          ) : null}
          {credit ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/billing#ai-credit">{t("Buy AI credit")}</Link>
            </Button>
          ) : null}
        </div>
      </AlertDescription>
    </Alert>
  )
}
