"use client"

import Link from "next/link"
import { Clock } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { Instance, Plan } from "@/lib/api/types"
import { firstMonthText } from "@/lib/billing"
import { formatDate, formatPriceIdr } from "@/lib/format"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"
import { cheapestPlan, trialInfo } from "@/lib/trial"

/**
 * The free trial of a free instance: how long it runs, and after the end that the agent is stopped and its data kept
 * until a date. The one action is the instance's billing page, where a paid plan brings the same instance back.
 * Renders nothing for an instance without a trial.
 */
export function TrialBanner({
  instance,
  plans,
  className,
  now,
}: {
  instance: Pick<Instance, "id" | "status" | "trialEndsAt" | "trialDataUntil">
  plans?: Plan[]
  className?: string
  /** Fixed clock for tests. */
  now?: number
}) {
  const t = useT()
  const lang = useLang()
  const info = trialInfo(instance, now)
  if (!info) return null
  const offer = cheapestPlan(plans)
  const promo = offer ? firstMonthText(offer, t, lang) : null
  const price = !offer
    ? null
    : promo
      ? `${offer.name} · ${promo}`
      : t("{plan} costs {price} per month.", { plan: offer.name, price: formatPriceIdr(offer.monthlyPriceIdr, lang) })
  const billing = `/instances/${instance.id}/billing`

  if (info.phase === "ended") {
    return (
      <Alert className={className} aria-labelledby="trial-banner-title">
        <Clock aria-hidden="true" />
        <AlertTitle id="trial-banner-title">{t("Free trial ended")}</AlertTitle>
        <AlertDescription>
          <p>
            {t("Your free trial has ended. The agent is stopped and your data is kept until {date}.", {
              date: info.dataUntil ? formatDate(info.dataUntil, lang) : "-",
            })}
          </p>
          {price ? <p>{price}</p> : null}
          <div className="pt-2">
            <Button asChild variant="outline" size="sm">
              <Link href={billing}>{offer ? t("Continue with {plan}", { plan: offer.name }) : t("See paid plans")}</Link>
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    )
  }

  const date = formatDate(info.endsAt, lang)
  return (
    <Alert className={className} aria-labelledby="trial-banner-title">
      <Clock aria-hidden="true" />
      <AlertTitle id="trial-banner-title">{t("Free trial")}</AlertTitle>
      <AlertDescription>
        <p>
          {info.daysLeft <= 1
            ? t("Free trial ends on {date} (less than a day left).", { date })
            : t("Free trial ends on {date} ({days} days left).", { date, days: info.daysLeft })}
        </p>
        {price ? <p>{price}</p> : null}
        <div className="pt-2">
          <Button asChild variant="outline" size="sm">
            <Link href={billing}>{t("Keep it running")}</Link>
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}
