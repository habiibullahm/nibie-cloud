"use client"

import { useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/app/action-confirmation"
import { PayButton } from "@/components/app/pay-button"
import { useChangePlan } from "@/hooks/use-hermes"
import type { BillingPayment, BillingSubscription, Plan } from "@/lib/api"
import { canSwitchToPlan, payableUrl } from "@/lib/billing"
import { formatCpu, formatMb, formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { useT } from "@/lib/i18n"
import { matchPlan } from "@/lib/plan-choice"
import { useLang } from "@/lib/prefs"
import { cn } from "@/lib/utils"

/** Paid-to-paid plan switching for an active subscription. Period end stays unchanged; downgrades stay disabled. */
export function PlanChangeSection({
  sub,
  current,
  plans,
  picked,
}: {
  sub: BillingSubscription
  current: Plan | undefined
  plans: Plan[]
  picked?: string | null
}) {
  const t = useT()
  const lang = useLang()
  const changePlan = useChangePlan()
  const confirmAction = useActionConfirmation()
  const [visit] = useState(() => crypto.randomUUID())
  const [createdPayment, setCreatedPayment] = useState<BillingPayment | null>(null)

  const targetPicked = matchPlan(plans, picked)
  const pickedCurrent = targetPicked !== undefined && targetPicked.id === current?.id
  const pickedBlocked = targetPicked !== undefined && !pickedCurrent && (!canSwitchToPlan(current, targetPicked) || !targetPicked.available)

  const subOpenPayment =
    sub.latestPayment?.purpose === "PLAN_CHANGE" && payableUrl(sub.latestPayment) ? sub.latestPayment : null
  const openPayment =
    subOpenPayment ??
    (createdPayment && sub.latestPayment?.id !== createdPayment.id && payableUrl(createdPayment) ? createdPayment : null)

  return (
    <section className="grid gap-3" aria-labelledby="change-plan-title">
      <h2 id="change-plan-title" className="type-label">
        {t("Change plan")}
      </h2>

      {pickedCurrent && targetPicked ? (
        <Alert role="status">
          <AlertTitle>{t("{plan} is already your current plan.", { plan: targetPicked.name })}</AlertTitle>
        </Alert>
      ) : null}

      {pickedBlocked && targetPicked ? (
        <Alert role="status">
          <AlertTitle>{t("{plan} is not available as a switch", { plan: targetPicked.name })}</AlertTitle>
          <AlertDescription>
            {t("Choose an eligible available plan below. Moving to a smaller plan is not possible yet.")}
          </AlertDescription>
        </Alert>
      ) : null}

      {openPayment ? (
        <Alert>
          <AlertTitle>{t("Plan change is waiting for payment")}</AlertTitle>
          <AlertDescription>
            <p>{t("Finish the payment to apply the new plan. This page updates by itself once it is paid.")}</p>
            <div className="mt-2">
              <PayButton
                payment={openPayment}
                label={t("Continue payment")}
                purpose={t("Plan change for {name}", { name: sub.name })}
                onPaid={() => setCreatedPayment(null)}
              />
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      <ul className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.filter((p) => p.monthlyPriceIdr !== null || p.id === current?.id).map((p) => {
          const isCurrent = p.id === current?.id
          const eligible = canSwitchToPlan(current, p)
          const isPicked = targetPicked?.id === p.id && !isCurrent && eligible && p.available
          return (
            <li key={p.id} className={cn("grid min-w-0 grid-cols-1 gap-3 rounded-md border bg-card p-4", (isCurrent || isPicked) && "border-foreground", isPicked && "bg-elevated")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="type-label">{p.name}</span>
                {isCurrent ? (
                  <span className="type-label rounded-sm border px-2 py-1 text-muted-foreground">{t("Current")}</span>
                ) : isPicked ? (
                  <Badge variant="outline">{t("Selected plan")}</Badge>
                ) : null}
              </div>
              <p className="type-mono text-muted-foreground">
                {formatCpu(p.cpuMillis)} · {formatMb(p.memoryMb)} · {formatMb(p.storageMb)}
              </p>
              <p className="text-muted-foreground">{t("Price {price}", { price: formatPriceIdr(p.monthlyPriceIdr, lang) })}</p>
              {p.monthlyPriceIdr !== null ? (
                <p className="text-muted-foreground">
                  {p.includedCreditUsd
                    ? t("Includes US${amount} AI credit every month, in NibieRouter", { amount: formatUsdAmount(p.includedCreditUsd, lang) })
                    : t("Hosting only. AI usage is billed separately.")}
                </p>
              ) : null}
              {isCurrent ? (
                <Button variant="outline" disabled size="lg" className="mt-auto">
                  {t("Current plan")}
                </Button>
              ) : !eligible ? (
                <Button variant="outline" disabled size="lg" className="mt-auto">
                  {t("Not available as a switch")}
                </Button>
              ) : (
                <Button
                  variant={isPicked ? "default" : "outline"}
                  size="lg" className="mt-auto"
                  disabled={!p.available || sub.status !== "ACTIVE" || changePlan.isPending}
                  onClick={() =>
                    confirmAction({
                      title: t("Switch to {plan}?", { plan: p.name }),
                      description: t("The difference for the remaining days is charged now."),
                      label: t("Switch to {plan}", { plan: p.name }),
                      run: () => {
                        void changePlan
                          .mutateAsync({ subscriptionId: sub.id, planId: p.id, idempotencyKey: `${visit}:${p.id}` })
                          .then((res) => {
                            setCreatedPayment(res.payment)
                          })
                          .catch(() => undefined)
                      },
                    })
                  }
                >
                  {!p.available
                    ? t("Not available yet")
                    : changePlan.isPending && changePlan.variables?.planId === p.id
                      ? t("Preparing payment…")
                      : t("Switch to {plan}", { plan: p.name })}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-muted-foreground">
        {t("You pay the price difference for the days left in this period. The period end stays the same. Moving to a smaller plan is not possible yet.")}
      </p>
    </section>
  )
}
