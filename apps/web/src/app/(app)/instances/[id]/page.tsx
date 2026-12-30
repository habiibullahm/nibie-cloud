"use client"

import { FirstChatCard } from "./first-chat-card"
import { MobileAccessCard } from "./mobile-access-card"
import { ImageVersionCard } from "./image-version-card"
import Link from "next/link"
import { Check, CircleX, Copy, Minus, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { PreviewNote } from "@/components/app/preview-note"
import { QueryFallback } from "@/components/app/query-fallback"
import { ProvisionProgress } from "@/components/app/provision-progress"
import { FreeUpsell } from "@/components/app/free-upsell"
import { retentionPassed, trialEnded, trialInfo, trialText } from "@/lib/trial"
import { TrialBanner } from "@/components/app/trial-banner"
import { useAiAccount, useApiMode, useEvents, useInstance, usePlans, useProvider, useSubscriptions, useTelegram, useWallet } from "@/hooks/use-hermes"
import { isTransitional, presentStatus, provisionStepIndex } from "@/lib/api/status"
import { billingNotice, subscriptionOfInstance } from "@/lib/billing"
import type { Instance } from "@/lib/api/types"
import { copyWithToast } from "@/lib/copy"
import { creditOffer } from "@/lib/credit-offer"
import { formatDateTime, formatPriceIdr, formatRelative, formatUsdAmount } from "@/lib/format"
import { useT } from "@/lib/i18n"
import { useLang } from "@/lib/prefs"
import { useInstanceId } from "./instance-frame"

export default function OverviewPage() {
  const t = useT()
  const id = useInstanceId()
  const { data: instance } = useInstance(id)
  const plans = usePlans(id)
  const subs = useSubscriptions()
  const credit = creditOffer(useWallet().data, useAiAccount().data)
  if (!instance) return <Skeleton className="h-64 bg-card" />

  // Right after an upgrade is paid the trial end is still set until the instance restarted.
  const paid = subscriptionOfInstance(subs.data, id) !== null
  const needsHelp = instance.status === "FAILED" || instance.status === "DEGRADED"
  const provisioning = provisionStepIndex(instance.status) >= 0 && instance.status !== "ACTIVE" && instance.status !== "DEGRADED"

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {provisioning ? (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("Preparing your agent")}</CardTitle>
            <CardDescription>{t("You can close this page. Setup continues and NibieRouter is configured automatically.")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ProvisionProgress status={instance.status} />
          </CardContent>
        </Card>
      ) : null}
      {paid ? null : <TrialBanner instance={instance} plans={plans.data} className="lg:col-span-2" />}
      {needsHelp && <StatusCard instance={instance} paid={paid} />}
      <MobileAccessCard id={id} running={instance.status === "ACTIVE" && !trialEnded(instance)} />
      <FirstChatCard instance={instance} />
      {!trialEnded(instance) && instance.status !== "DELETED" && instance.status !== "DELETING" ? <FreeUpsell instanceId={instance.id} planId={instance.planId} plans={plans.data} credit={credit} className="lg:col-span-2" /> : null}
      <ImageVersionCard info={instance.imageInfo} />
      {!needsHelp && <StatusCard instance={instance} paid={paid} />}
      <HealthCard instance={instance} />
      <EventsCard instance={instance} />
    </div>
  )
}

function StatusCard({ instance, paid }: { instance: Instance; paid: boolean }) {
  // The access URL is the host-internal address of the container, useless to a customer. Customers reach Hermes
  // through a Telegram bot or Web & Mobile Access, so the internal URL is only shown outside customer mode.
  const showUrl = useApiMode() !== "customer"
  const t = useT()
  const lang = useLang()
  const p = presentStatus(instance.status)
  // The server refuses to start an ended trial, so neither "stopped by you" nor "start it" is true for it.
  const trial = paid ? null : trialInfo(instance)
  const ended = trial?.phase === "ended" ? trial : null
  const reason = ended ? trialText(ended, t, lang) : t(instance.statusReason ?? p.defaultReason ?? "Hermes is running and passing health checks.")
  const nextAction = retentionPassed(ended) ? null : ended ? "Choose a paid plan to start the instance again." : p.nextAction
  return (
    <Card className={instance.status === "FAILED" || instance.status === "DEGRADED" ? "lg:col-span-2" : undefined}>
      <CardHeader>
        <CardTitle>{t("Hermes status")}</CardTitle>
        <CardDescription>{t(p.label)}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p>{reason}</p>
        {nextAction ? (
          <div className="grid gap-1 border-t pt-4">
            <span className="type-label text-muted-foreground">{t("Next step")}</span>
            <p>{t(nextAction)}</p>
            {ended && !retentionPassed(ended) ? (
              <Button asChild size="sm" className="mt-2 justify-self-start">
                <Link href={`/instances/${instance.id}/billing`}>{t("See paid plans")}</Link>
              </Button>
            ) : !ended && (instance.status === "FAILED" || instance.status === "DEGRADED") ? (
              <div className="flex flex-wrap gap-2 pt-2">
                <Button asChild variant="outline">
                  <Link href={`/support/tickets/new?agent=${encodeURIComponent(instance.id)}`}>{t("Open a ticket")}</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link href={`/instances/${instance.id}/logs`}>{t("View logs")}</Link>
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
        {showUrl ? (
        <div className="grid gap-2 border-t pt-4">
          <span className="type-label text-muted-foreground">Instance URL</span>
          {instance.accessUrl ? (
            <div className="flex min-w-0 items-center gap-2">
              <a href={instance.accessUrl} target="_blank" rel="noreferrer" className="type-mono min-w-0 truncate text-foreground pointer-coarse:py-3">
                {instance.accessUrl}
              </a>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Copy instance URL"
                onClick={() => void copyWithToast(instance.accessUrl!, "URL")}
              >
                <Copy aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">Available once the instance is active.</p>
          )}
        </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

type Health = "ok" | "warn" | "fail" | "none"

function HealthRow({ label, state, text }: { label: string; state: Health; text: string }) {
  const Icon = state === "ok" ? Check : state === "warn" ? TriangleAlert : state === "fail" ? CircleX : Minus
  return (
    <li className="flex items-center justify-between gap-3 border-t py-2 first:border-t-0 first:pt-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="inline-flex min-w-0 items-center gap-2 text-right [overflow-wrap:anywhere]">
        <Icon className={state === "fail" ? "size-4 text-destructive" : "size-4"} aria-hidden="true" />
        {text}
      </span>
    </li>
  )
}

function HealthCard({ instance }: { instance: Instance }) {
  const t = useT()
  const lang = useLang()
  const provider = useProvider(instance.id)
  const telegram = useTelegram(instance.id)
  const aiAccount = useAiAccount()
  // Provider and Telegram are real in customer mode; only the mock and the dev bridge serve sample health.
  const customer = useApiMode() === "customer"
  // A late-payment notice owns the screen's one primary button ("Renew now"), so secondary actions step back.
  const subs = useSubscriptions()
  const billingLate = billingNotice(subscriptionOfInstance(subs.data, instance.id)) !== null
  const s = instance.status
  const running = s === "ACTIVE" || s === "DEGRADED"
  const runtime: [Health, string] = running
    ? ["ok", "Running"]
    : s === "FAILED"
      ? ["fail", "Not running"]
      : isTransitional(s)
        ? ["none", presentStatus(s).label]
        : ["none", "Stopped"]
  const gateway: [Health, string] =
    s === "ACTIVE"
      ? ["ok", "Ready"]
      : s === "DEGRADED"
        ? ["warn", "Failing checks"]
        : isTransitional(s)
          ? ["none", "Waiting for runtime"]
          : ["none", "Offline"]
  const prov: [Health, string] = provider.error
    ? ["warn", "Could not check"]
    : !provider.data
    ? ["none", "Loading"]
    : !provider.data.configured
      ? ["none", "Not set up yet"]
      : provider.data.restartRequired
        ? ["warn", "Restart required"]
        : provider.data.status === "connected"
          ? ["ok", provider.data.kind === "nibierouter" ? "NibieRouter connected" : "Own key connected"]
          : provider.data.status === "error"
            ? ["fail", "Connection error"]
            : ["warn", "Not tested"]
  const modelRow: [Health, string] = provider.error
    ? ["warn", t("Could not check")]
    : !provider.data
      ? ["none", t("Loading")]
      : !provider.data.configured
        ? ["none", t("Not set up yet")]
        : ["ok", provider.data.model || t("Default model")]
  const creditRow: [Health, string] | null =
    !provider.data?.configured
      ? null
      : provider.data.kind === "byok"
        ? ["none", t("Billed by your provider")]
        : aiAccount.error
          ? ["warn", t("Could not check")]
          : !aiAccount.data
            ? ["none", t("Loading")]
            : !aiAccount.data.hasAccount
              ? ["none", t("Not available")]
              : aiAccount.data.balanceIdr !== null
                ? [aiAccount.data.balanceUsd > 0 ? "ok" : "none", formatPriceIdr(aiAccount.data.balanceIdr, lang)]
                : [aiAccount.data.balanceUsd > 0 ? "ok" : "none", `US$${formatUsdAmount(aiAccount.data.balanceUsd, lang)}`]
  const tg: [Health, string] = telegram.error
    ? ["warn", "Could not check"]
    : !telegram.data
    ? ["none", "Loading"]
    : !telegram.data.configured
      ? ["none", "Not set up"]
      : telegram.data.restartRequired
        ? ["warn", "Restart required"]
        : telegram.data.verified && telegram.data.botUsername
          ? ["ok", `@${telegram.data.botUsername}`]
          : ["warn", "Not verified"]

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("Health")}</CardTitle>
        <CardDescription>{t("Each layer is checked separately.")}</CardDescription>
        {customer ? null : (
          <CardAction>
            <PreviewNote what="Provider, Web & Mobile and Telegram health" />
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <ul className="grid">
          <HealthRow label="Runtime" state={runtime[0]} text={t(runtime[1])} />
          <HealthRow label="Hermes gateway" state={gateway[0]} text={t(gateway[1])} />
          <HealthRow label={t("AI provider")} state={prov[0]} text={t(prov[1])} />
          <HealthRow label={t("AI model")} state={modelRow[0]} text={modelRow[1]} />
          {creditRow ? <HealthRow label={t("AI credit")} state={creditRow[0]} text={creditRow[1]} /> : null}
          <HealthRow label="Telegram" state={tg[0]} text={t(tg[1])} />
        </ul>
        <div className="flex flex-wrap gap-2 pt-4">
          <Button asChild variant={provider.data && !provider.data.configured && !billingLate ? "default" : "outline"} size="sm">
            <Link href={`/instances/${instance.id}/configuration?tab=provider`}>{t("AI provider settings")}</Link>
          </Button>
          {provider.data?.kind === "nibierouter" ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/billing">{t("AI balance")}</Link>
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm">
            <Link href={`/instances/${instance.id}/configuration?tab=telegram`}>
              {telegram.data?.configured ? t("Telegram settings") : t("Connect Telegram")}
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function EventsCard({ instance }: { instance: Instance }) {
  const t = useT()
  const lang = useLang()
  const events = useEvents(instance.id, isTransitional(instance.status))
  const list = [...(events.data ?? [])].reverse()
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{t("Recent activity")}</CardTitle>
        <CardDescription>{t("Deployment and health events for this instance.")}</CardDescription>
      </CardHeader>
      <CardContent>
        {!events.data ? (
          <QueryFallback what={t("activity")} queries={[events]} className="h-24 bg-elevated" />
        ) : list.length === 0 ? (
          <p className="text-muted-foreground">{t("No events yet.")}</p>
        ) : (
          <ol className="grid">
            {list.slice(0, 12).map((e, i) => (
              <li
                key={`${e.createdAt}-${i}`}
                className="grid gap-1 border-t py-2 first:border-t-0 first:pt-0 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-4"
              >
                <time dateTime={e.createdAt} className="type-mono text-muted-foreground" title={formatDateTime(e.createdAt)}>
                  {formatRelative(e.createdAt, undefined, lang)}
                </time>
                <span className="min-w-0 break-words">{e.message}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
