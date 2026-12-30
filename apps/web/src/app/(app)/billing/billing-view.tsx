"use client"

import Link from "next/link"
import { CreditCard } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/app/empty-state"
import { PayButton } from "@/components/app/pay-button"
import { PageHeader } from "@/components/app/page-header"
import { PreviewNote } from "@/components/app/preview-note"
import { QueryFallback } from "@/components/app/query-fallback"
import { useApiMode, useInstances, useSubscriptions } from "@/hooks/use-hermes"
import type { BillingSubscription } from "@/lib/api/types"
import { billingStatusLabel, deployAgainHref, isPendingPurchase, payableUrl, paymentText, pendingUpgradeOf, subscriptionOfInstance } from "@/lib/billing"
import { formatDate } from "@/lib/format"
import { useT, type T } from "@/lib/i18n"
import { useLang, type Lang } from "@/lib/prefs"
import { trialInfo, trialText } from "@/lib/trial"
import { InvoicesCard } from "./invoices-card"
import { WalletCard } from "./wallet-card"
import { AiCreditCard } from "./ai-credit-card"

function periodText(sub: BillingSubscription, t: T, lang: Lang): string {
  if (!sub.currentPeriodEnd) return "—"
  const date = formatDate(sub.currentPeriodEnd, lang)
  if (sub.status === "ACTIVE") return sub.cancelAtPeriodEnd ? t("Ends {date}", { date }) : t("Renews {date}", { date })
  return t("Paid until {date}", { date })
}

/** An open invoice is paid here; everything else (renew, cancel) lives on the instance's Billing tab. */
function RowAction({ sub }: { sub: BillingSubscription }) {
  const t = useT()
  const url = payableUrl(sub.latestPayment)
  if (url && sub.latestPayment) return <PayButton payment={sub.latestPayment} label={t("Pay")} purpose={sub.name} />
  // An ended order may still point at its deleted instance.
  if (sub.instanceId && sub.status !== "ENDED") {
    return (
      <Button asChild size="sm" variant="outline">
        <Link href={`/instances/${sub.instanceId}/billing`}>{t("Manage")}</Link>
      </Button>
    )
  }
  if (isPendingPurchase(sub)) {
    return (
      <Button asChild size="sm" variant="outline">
        <Link href={deployAgainHref(sub)}>{t("Order again")}</Link>
      </Button>
    )
  }
  return null
}

export function BillingView() {
  const t = useT()
  const lang = useLang()
  const subs = useSubscriptions()
  const instances = useInstances()
  const mock = useApiMode() === "mock"
  const list = [...(subs.data ?? [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const freeInstances = (instances.data ?? []).filter(
    (inst) => inst.status !== "DELETED" && inst.status !== "DELETING" && !subscriptionOfInstance(list, inst.id)
  )
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <PageHeader
        title={t("Billing")}
        description={t("Every subscription on your account. AI usage is paid separately, from your AI balance or your own provider.")}
        actions={mock ? <PreviewNote what="Subscriptions" reason="mock" /> : null}
      />
      <WalletCard />
      <AiCreditCard />
      <InvoicesCard />
      {freeInstances.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("Agents without a paid plan")}</CardTitle>
            <CardDescription>{t("Upgrade an existing agent to keep its data and settings.")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <ul className="grid divide-y">
              {freeInstances.map((inst) => {
                const trial = trialInfo(inst)
                const pending = pendingUpgradeOf(list, inst.id)
                const pendingOpen = !!pending && payableUrl(pending.latestPayment) !== null
                return (
                  <li key={inst.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="grid min-w-0 gap-1">
                      <span className="type-section break-words text-foreground">{inst.name}</span>
                      {pendingOpen && pending ? (
                        <span className="text-foreground">
                          {t("Upgrade to {plan} is waiting for payment", { plan: pending.planName })}
                        </span>
                      ) : trial ? (
                        <span className="text-muted-foreground">{trialText(trial, t, lang)}</span>
                      ) : (
                        <span className="text-muted-foreground">{t("Starter Free instance")}</span>
                      )}
                    </div>
                    <Button asChild size="sm">
                      <Link href={`/instances/${inst.id}/billing`}>
                        {pendingOpen ? t("Continue payment") : t("Upgrade this agent")}
                      </Link>
                    </Button>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {!subs.data ? (
        <QueryFallback what="your subscriptions" queries={[subs]} className="h-48" />
      ) : list.length === 0 ? (
        freeInstances.length > 0 ? null : (
          <EmptyState
            icon={<CreditCard aria-hidden="true" />}
            title={t("No subscriptions yet")}
            description={t("Free instances have nothing to pay. A paid plan shows up here after you order it.")}
            action={
              <Button asChild>
                <Link href="/deploy">{t("Deploy")}</Link>
              </Button>
            }
          />
        )
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("Instance")}</TableHead>
              <TableHead>{t("Plan")}</TableHead>
              <TableHead>{t("Status")}</TableHead>
              <TableHead>{t("Period")}</TableHead>
              <TableHead>{t("Latest payment")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("Actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell>{s.planName}</TableCell>
                <TableCell>{t(billingStatusLabel(s.status, s.cancelAtPeriodEnd))}</TableCell>
                <TableCell>{periodText(s, t, lang)}</TableCell>
                <TableCell>{s.latestPayment ? paymentText(s.latestPayment, t, lang) : "—"}</TableCell>
                <TableCell className="text-right">
                  <RowAction sub={s} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="max-w-[66ch] text-muted-foreground">
        {t("A missed payment starts a 3-day grace period. After that the instance is suspended and its data is kept for 30 days, then deleted.")}
      </p>
    </div>
  )
}
