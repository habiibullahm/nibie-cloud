"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { KeyValue } from "@/components/app/key-value"
import { PreviewNote } from "@/components/app/preview-note"
import { QueryFallback } from "@/components/app/query-fallback"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { PayButton, usePay } from "@/components/app/pay-button"
import { useActionConfirmation } from "@/components/app/action-confirmation"
import { PlanChangeSection } from "./plan-change-section"
import {
  useAiAccount,
  useApiMode,
  useInstance,
  usePlans,
  useCancelRenewal,
  useRenew,
  useSetAutoRenew,
  useSubscriptions,
  useUpgrade,
  useWallet,
} from "@/hooks/use-hermes"
import { useReturnedFromPayment } from "@/hooks/use-returned-from-payment"
import type { BillingSubscription, Instance, Plan } from "@/lib/api"
import {
  billingNotice,
  billingStatusLabel,
  canCancelRenewal,
  canRenew,
  firstChargeIdr,
  payableUrl,
  paymentText,
  pendingUpgradeOf,
  subscriptionOfInstance,
} from "@/lib/billing"
import { formatDate, formatDateTime, formatPriceIdr, formatUsdAmount } from "@/lib/format"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"
import { alternativePaidPlan, matchPlan } from "@/lib/plan-choice"
import { creditValueIdr } from "@/lib/credit-value"
import { retentionPassed, trialInfo, trialText } from "@/lib/trial"
import { upsellPlan } from "@/lib/upsell-plan"
import { useInstanceId } from "../instance-frame"
import { UpgradeCard } from "./upgrade-card"

export default function BillingPage() {
  return <Suspense><BillingContent /></Suspense>
}

function BillingContent() {
  const t = useT()
  const lang = useLang()
  const id = useInstanceId()
  const search = useSearchParams()
  const picked = search.get("package") ?? search.get("plan")
  const subs = useSubscriptions()
  // Poll while an upgrade or plan change invoice can still be paid, so the page updates once the payment lands.
  const pending = pendingUpgradeOf(subs.data, id)
  const sub = subscriptionOfInstance(subs.data, id)
  const pendingPlanChange = sub?.latestPayment?.purpose === "PLAN_CHANGE" && payableUrl(sub.latestPayment) !== null
  useSubscriptions((pending !== null && payableUrl(pending.latestPayment) !== null) || pendingPlanChange)
  const plans = usePlans(id)
  const instance = useInstance(id)
  const renew = useRenew()
  const cancel = useCancelRenewal()
  const wallet = useWallet().data
  const { pay, covers, paying, confirm } = usePay()
  const confirmAction = useActionConfirmation()
  const setAutoRenew = useSetAutoRenew()
  const mock = useApiMode() === "mock"
  const returned = useReturnedFromPayment(subs.data, id)
  const [confirmCancel, setConfirmCancel] = useState(false)

  if (!subs.data || !plans.data || !instance.data) {
    return <QueryFallback what={t("your subscription")} queries={[subs, plans, instance]} className="h-64" />
  }
  if (!sub) {
    const own = plans.data.find((p) => p.id === instance.data.planId)
    if (own && own.monthlyPriceIdr !== null) {
      return (
        <Alert>
          <AlertTitle>{t("No subscription")}</AlertTitle>
          <AlertDescription>{t("This instance is not billed through the dashboard. Contact support with billing questions.")}</AlertDescription>
        </Alert>
      )
    }
    const returnWaiting = !!pending && returned?.order?.id === pending.id && returned.state === "waiting"
    const returnFailed = !!returned && returned.state === "failed"
    const returnUnknown = !!returned && !returnWaiting && !returnFailed && (!pending || returned.order?.id !== pending.id)
    return <>
      {returnFailed ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("Payment not confirmed")}</AlertTitle>
          <AlertDescription>{t("Payment was not confirmed. If you already paid, check billing or contact support before trying again.")}</AlertDescription>
        </Alert>
      ) : returnUnknown ? (
        <Alert role="status"><AlertTitle>{t("Payment not confirmed")}</AlertTitle>
          <AlertDescription>{t("Check billing before paying again.")}</AlertDescription></Alert>
      ) : null}
      <FreeUpgrade instance={instance.data} plans={plans.data} pending={pending} picked={picked}
        checkingPlans={plans.isFetching} onRefreshPlans={() => void plans.refetch()} returned={returnWaiting} />
    </>
  }
  const current = plans.data.find((p) => p.id === sub.planId)
  const late = billingNotice(sub) !== null
  const date = (iso: string | null) => (iso ? formatDate(iso, lang) : t("Not set"))
  const payment = sub.latestPayment
  const renewAmount = payment?.purpose === "RENEWAL" && payableUrl(payment) ? payment.amountIdr : current?.monthlyPriceIdr
  const renewFromBalance = covers(renewAmount)

  const periodRow =
    sub.status === "ACTIVE" && !sub.cancelAtPeriodEnd
      ? { k: t("Renews on"), v: date(sub.currentPeriodEnd) }
      : sub.status === "ACTIVE"
        ? { k: t("Ends on"), v: date(sub.currentPeriodEnd) }
        : { k: t("Paid until"), v: date(sub.currentPeriodEnd) }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      {returned && returned.state === "waiting" ? (
        <Alert role="status">
          <AlertTitle>{t("Waiting for your payment")}</AlertTitle>
          <AlertDescription>{t("Already paid? You do not need to pay again. The confirmation can take a minute.")}</AlertDescription>
        </Alert>
      ) : returned && returned.state === "failed" ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("Payment not confirmed")}</AlertTitle>
          <AlertDescription>{t("Payment was not confirmed. If you already paid, check billing or contact support before trying again.")}</AlertDescription>
        </Alert>
      ) : returned && returned.state !== "paid" ? (
        <Alert role="status">
          <AlertTitle>{t("Payment not confirmed")}</AlertTitle>
          <AlertDescription>{t("Check billing before paying again.")}</AlertDescription>
        </Alert>
      ) : null}
      {returned?.state === "paid" && returned.order?.id === sub.id ? (
        <Alert role="status">
          <AlertTitle>{t("Payment received")}</AlertTitle>
          <AlertDescription className="grid gap-2">
            <p>{t("Thank you. {name} is on {plan}.", { name: sub.name, plan: sub.planName })}</p>
            {sub.instanceId ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/instances/${sub.instanceId}`}>{t("Open {name}", { name: sub.name })}</Link>
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>{t("Subscription")}</CardTitle>
          <CardDescription>
            {current?.includedCreditUsd
              ? t("Includes US${amount} AI credit with every paid period. More AI usage is paid from your AI balance or your own provider.", { amount: formatUsdAmount(current.includedCreditUsd, lang) })
              : t("Hosting only. AI usage is billed separately by NibieRouter or your own provider.")}
          </CardDescription>
          {mock ? <PreviewNote what="Subscription" /> : null}
        </CardHeader>
        <CardContent className="grid min-w-0 grid-cols-1 gap-6">
          <KeyValue
            items={[
              { k: t("Plan"), v: sub.planName },
              { k: t("Status"), v: t(billingStatusLabel(sub.status, sub.cancelAtPeriodEnd)) },
              { k: t("Billing cycle"), v: t("Monthly (30 days)") },
              periodRow,
              ...(sub.status === "GRACE" && sub.graceEndsAt ? [{ k: t("Grace ends"), v: date(sub.graceEndsAt) }] : []),
              ...(sub.status === "SUSPENDED" && sub.retentionEndsAt
                ? [{ k: t("Data deleted on"), v: date(sub.retentionEndsAt) }]
                : []),
              { k: t("Price"), v: current ? formatPriceIdr(current.monthlyPriceIdr, lang) : t("Not available") },
              ...(payment ? [{ k: t("Latest payment"), v: paymentText(payment, t, lang) }] : []),
            ]}
          />
          <div className="grid gap-2 border-t pt-4 text-muted-foreground">
            <p>
              {t("If a payment is missed, your instance keeps running for a 3-day grace period. After that it is suspended and your data is kept for 30 days, then deleted. Renewing within that window restores it.")}
            </p>
            <p>{t("Cancelling stops renewal; the instance stays active until the end of the paid period.")}</p>
          </div>
        </CardContent>
        {wallet?.autoRenew && current?.monthlyPriceIdr != null && (sub.status === "ACTIVE" || sub.status === "GRACE") ? (
          <CardContent className="flex items-start justify-between gap-4 border-t pt-4">
            <div className="grid gap-1">
              <Label htmlFor="auto-renew">{t("Renew automatically from balance")}</Label>
              <p className="text-muted-foreground">
                {t("During the last day of the period, {price} is taken from your Nibie Cloud balance (now {balance}). If the balance is short, you get the usual reminders instead.", {
                  price: formatPriceIdr(current.monthlyPriceIdr, lang),
                  balance: formatPriceIdr(wallet.balanceIdr, lang),
                })}
              </p>
            </div>
            <Switch
              id="auto-renew"
              checked={sub.autoRenew}
              disabled={setAutoRenew.isPending || sub.cancelAtPeriodEnd}
              onCheckedChange={(enabled) => confirmAction({
                title: enabled ? t("Turn on auto-renewal?") : t("Turn off auto-renewal?"),
                description: enabled
                  ? t("We’ll try to take {price} from your balance on the last day of each period.", { price: formatPriceIdr(current.monthlyPriceIdr, lang) })
                  : t("You’ll need to renew this subscription manually to keep the instance running."),
                label: enabled ? t("Turn on auto-renewal") : t("Turn off auto-renewal"),
                run: () => setAutoRenew.mutate({ subscriptionId: sub.id, enabled }),
              })}
            />
          </CardContent>
        ) : null}
        <CardFooter className="flex-wrap items-center gap-3 border-t">
          {/* One button: the balance pays when it covers the price, otherwise QRIS. */}
          <Button
            variant={late ? "outline" : "default"}
            disabled={!canRenew(sub) || renew.isPending || paying}
            onClick={() => pay({
              amountIdr: renewAmount,
              purpose: t("Renew {name}", { name: sub.name }),
              create: async () => (await renew.mutateAsync(sub.id)).payment,
            })}
          >
            {paying ? t("Paying…") : renew.isPending ? t("Preparing payment…") : renewFromBalance ? t("Renew from balance") : t("Renew now")}
          </Button>
          <Button variant="ghost" disabled={!canCancelRenewal(sub) || cancel.isPending} onClick={() => setConfirmCancel(true)}>
            {t("Cancel renewal")}
          </Button>
        </CardFooter>
      </Card>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Cancel renewal?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {sub.currentPeriodEnd
                ? t("Your instance keeps running until {date}. After that it is suspended and its data is deleted after 30 days. You can renew again at any time before then.", { date: formatDate(sub.currentPeriodEnd, lang) })
                : t("Your instance keeps running until the end of the paid period. After that it is suspended and its data is deleted after 30 days. You can renew again at any time before then.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Keep renewing")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => cancel.mutate(sub.id)}>
              {t("Cancel renewal")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PlanChangeSection sub={sub} current={current} plans={plans.data} picked={picked} />
      {confirm}
    </div>
  )
}

/**
 * A free instance moves to a paid plan with one payment and keeps everything it has (agent, memory, Telegram). The
 * backend changes the plan once the payment is verified; until then this page polls and shows the open invoice.
 */
function FreeUpgrade({
  instance,
  plans,
  pending,
  picked,
  checkingPlans,
  onRefreshPlans,
  returned,
}: {
  instance: Instance
  plans: Plan[]
  pending: BillingSubscription | null
  picked: string | null
  checkingPlans: boolean
  onRefreshPlans: () => void
  /** The payment page sent the customer back; the confirmation can still be on its way. */
  returned: boolean
}) {
  const t = useT()
  const lang = useLang()
  const instanceId = instance.id
  const trial = trialInfo(instance)
  const upgrade = useUpgrade()
  const { pay, covers, paying, confirm } = usePay()
  // One key per plan for this visit: a double click replays the same invoice, another plan is a new request.
  const [visit] = useState(() => crypto.randomUUID())
  const idrPerUsd = useAiAccount().data?.rate.idrPerUsd ?? null
  if (instance.status === "DELETED" || instance.status === "DELETING" || (retentionPassed(trial) && !pending)) {
    return <Alert><AlertTitle>{t("Starter Free instance")}</AlertTitle>
      <AlertDescription>{trial ? trialText(trial, t, lang) : t(instance.status === "DELETED" ? "This agent has been permanently deleted." : "This agent is being deleted.")}</AlertDescription>
    </Alert>
  }
  const forSale = plans.filter((p) => p.monthlyPriceIdr !== null)
  const recommended = upsellPlan(plans)
  const pendingUrl = pending ? payableUrl(pending.latestPayment) : null
  const pendingPlan = pending ? forSale.find((p) => p.id === pending.planId && p.available) ?? null : null
  const pickedPlan = matchPlan(forSale, picked)
  const unavailablePicked = pickedPlan && !pickedPlan.available ? pickedPlan : null
  const pickedAlt = unavailablePicked ? alternativePaidPlan(forSale, unavailablePicked.id) : null
  const allSoldOut = forSale.length > 0 && forSale.every((p) => !p.available)
  const startUpgrade = (p: Plan) =>
    pay({
      amountIdr: firstChargeIdr(p),
      purpose: t("Upgrade to {plan}", { plan: p.name }),
      warning: pendingUrl && pending && pending.planId !== p.id
        ? t("This replaces the open invoice for {name}.", { name: pending.planName })
        : undefined,
      create: async () => (await upgrade.mutateAsync({ instanceId, planId: p.id, idempotencyKey: `${visit}:${p.id}` })).payment,
    })

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <Alert>
        <AlertTitle>{t("Starter Free instance")}</AlertTitle>
        <AlertDescription>
          {trial ? <p className="text-foreground">{trialText(trial, t, lang)}</p> : null}
          {trial?.phase === "ended"
            ? (!retentionPassed(trial) && forSale.some(p => p.available) ? t("Choose an available paid plan to restart the agent with its retained data.") : null)
            : t("This instance is on Starter Free. Upgrade to a paid plan to keep it running after the free trial, with everything it already has: your agent, its memory and your connections.")}
        </AlertDescription>
      </Alert>

      {unavailablePicked ? (
        <Alert role="status">
          <AlertTitle>{t("{plan} is not available right now", { plan: unavailablePicked.name })}</AlertTitle>
          <AlertDescription className="grid gap-2">
            <p>
              {t(unavailablePicked.availability === "infrastructure_full" ? "Server full right now" : unavailablePicked.availability === "sold_out" ? "Sold out right now" : "Not available yet")}.
            </p>
            {pickedAlt ? (
              <Button type="button" size="sm" variant="outline" disabled={upgrade.isPending || paying} onClick={() => startUpgrade(pickedAlt)}>
                {t("Choose {plan}", { plan: pickedAlt.name })}
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {allSoldOut ? (
        <Alert role="status">
          <AlertTitle>{t("No plan is open for your account")}</AlertTitle>
          <AlertDescription className="grid gap-2">
            <p>{t("Every plan is out of stock for your account right now. Try again later or contact support.")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" disabled={checkingPlans} onClick={onRefreshPlans}>
                {checkingPlans ? t("Checking…") : t("Check availability")}
              </Button>
              <Button asChild size="sm" variant="ghost">
                <Link href={`/support/tickets/new?agent=${encodeURIComponent(instanceId)}`}>{t("Contact support")}</Link>
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {pending ? (
        <Alert>
          <AlertTitle>{t("Upgrade to {plan} is waiting for payment", { plan: pending.planName })}</AlertTitle>
          <AlertDescription>
            {returned && pendingUrl ? (
              <p role="status">{t("Already paid? You do not need to pay again. The confirmation can take a minute.")}</p>
            ) : null}
            <p>
              {pendingUrl && pending.latestPayment
                ? t("Finish the payment before {until} to apply the new plan. This page updates by itself once it is paid.", {
                    until: formatDateTime(pending.latestPayment.expiresAt),
                  })
                : t("The invoice expired. Choose a plan below to get a new one.")}
            </p>
            {pendingUrl && pending?.latestPayment ? (
              <div className="mt-2">
                <PayButton payment={pending.latestPayment} label={t("Continue payment")} purpose={t("Upgrade to {plan}", { plan: pending.planName })} />
              </div>
            ) : pendingPlan ? (
              <div className="mt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={upgrade.isPending || paying}
                  onClick={() =>
                    pay({
                      amountIdr: firstChargeIdr(pendingPlan),
                      purpose: t("Upgrade to {plan}", { plan: pendingPlan.name }),
                      create: async () =>
                        (await upgrade.mutateAsync({ instanceId, planId: pendingPlan.id, idempotencyKey: `${visit}:retry:${crypto.randomUUID()}` })).payment,
                    })
                  }
                >
                  {t("Create new invoice")}
                </Button>
              </div>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {!retentionPassed(trial) ? <section className="grid gap-3" aria-labelledby="upgrade-title">
        <h2 id="upgrade-title" className="type-label">
          {t("Upgrade to a paid plan")}
        </h2>
        {forSale.length === 0 ? (
          <p className="text-muted-foreground">{t("No paid plan is for sale right now.")}</p>
        ) : (
          <ul className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {forSale.map((p) => {
              const isPendingCard = Boolean(pending && pendingUrl && pending.latestPayment && pending.planId === p.id)
              const isSelectedCard = !isPendingCard && !pendingUrl && pickedPlan?.available === true && pickedPlan.id === p.id
              return (
                <UpgradeCard
                  key={p.id}
                  plan={p}
                  recommended={p.id === recommended?.id}
                  selected={isSelectedCard}
                  pendingPayment={isPendingCard}
                  creditIdr={creditValueIdr(p.includedCreditUsd, idrPerUsd)}
                  disabled={(!isPendingCard && !p.available) || upgrade.isPending || paying}
                  label={
                    isPendingCard
                      ? t("Continue payment")
                      : !p.available
                        ? t(p.availability === "infrastructure_full" ? "Server full right now" : p.availability === "sold_out" ? "Sold out right now" : "Not available yet")
                        : (upgrade.isPending || paying) && upgrade.variables?.planId === p.id
                          ? t("Preparing payment…")
                          : covers(firstChargeIdr(p))
                            ? t("Upgrade to {plan} from balance", { plan: p.name })
                            : t("Upgrade to {plan}", { plan: p.name })
                  }
                  onUpgrade={() => {
                    if (isPendingCard && pending?.latestPayment) {
                      pay({
                        amountIdr: pending.latestPayment.amountIdr,
                        purpose: t("Upgrade to {plan}", { plan: pending.planName }),
                        expiresAt: pending.latestPayment.expiresAt,
                        create: async () => pending.latestPayment!,
                      })
                      return
                    }
                    startUpgrade(p)
                  }}
                />
              )
            })}
          </ul>
        )}
        {forSale.some((p) => p.availability === "infrastructure_full") ? (
          <p>
            {t("The server has no room for some plans right now. Room opens when other trials end, so check again later or contact support.")}
          </p>
        ) : null}
        <p className="text-muted-foreground">
          {t("The 30 days start when your payment is confirmed. Free trial days you have left are not added.")}
        </p>
        <p className="text-muted-foreground">
          {t("The price is taken from your Nibie Cloud balance when it covers it, otherwise you pay by QRIS on the SumoPod page. After the payment, the instance restarts once to apply the new plan.")}
        </p>
      </section> : null}
      {confirm}
    </div>
  )
}
