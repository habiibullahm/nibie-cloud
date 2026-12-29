"use client"

import { ReplyExample } from "@/components/app/reply-example"
import Link from "next/link"
import { Circle, CircleCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { PageHeader } from "@/components/app/page-header"
import { PreviewNote } from "@/components/app/preview-note"
import { QueryFallback } from "@/components/app/query-fallback"
import { useApiMode, useDisplayName, useInstances, useMobileAccess, useProvider, useTelegram } from "@/hooks/use-hermes"
import type { MobileAccess } from "@/lib/api"
import type { Instance, ProviderConfig, TelegramConfig } from "@/lib/api/types"
import { useT } from "@/lib/i18n"
import { trialEnded } from "@/lib/trial"
import { quickstartDone, quickstartInstance, telegramStep, webAccessReady } from "@/lib/quickstart"

export function QuickstartView() {
  const t = useT()
  const name = useDisplayName()
  const instances = useInstances()
  return (
    <div className="mx-auto grid w-full max-w-[720px] gap-6">
      <PageHeader
        title={name.data ? t("Welcome, {name}", { name: name.data }) : t("Welcome")}
        description={t("Set up your agent, open a chat and check its first reply.")}
      />
      <InstanceChecklist instances={instances} />
    </div>
  )
}

function InstanceChecklist({ instances }: { instances: ReturnType<typeof useInstances> }) {
  if (!instances.data) return <QueryFallback what="your instances" queries={[instances]} className="h-64" />
  const instance = quickstartInstance(instances.data)
  // Provider, Web & Mobile and Telegram are per instance, so their queries run only once there is one.
  return instance ? <WithIntegrations instance={instance} /> : <Checklist instance={null} />
}

function WithIntegrations({ instance }: { instance: Instance }) {
  const provider = useProvider(instance.id)
  const telegram = useTelegram(instance.id)
  const mobile = useMobileAccess(instance.id)
  const workingChannel = webAccessReady(mobile.data) || (telegram.data?.verified && telegramStep(telegram.data) === "open")
  // Unknown is not "not done": wait (or offer a retry) rather than ask for a setup that may already be finished.
  const missingChannel = !telegram.data || (mobile.isEnabled && !mobile.data)
  if (!provider.data || (missingChannel && !workingChannel) || telegram.isLoading || mobile.isLoading) {
    return <QueryFallback what="setup status" queries={[provider, telegram, mobile]} className="h-64" />
  }
  return <Checklist instance={instance} provider={provider.data} telegram={telegram.data} mobile={mobile.data} />
}

function Checklist({
  instance,
  provider,
  telegram,
  mobile,
}: {
  instance: Instance | null
  provider?: ProviderConfig
  telegram?: TelegramConfig
  mobile?: MobileAccess
}) {
  const t = useT()
  // Provider, Telegram and Mobile Access are real in customer mode; mock/dev serve sample status.
  const sample = useApiMode() !== "customer"
  const overview = instance ? `/instances/${instance.id}` : null
  const config = overview ? `${overview}/configuration` : null
  const ended = instance && trialEnded(instance)
  const { deploy: running, provider: ai, channel: connected, telegram: onTelegram } = quickstartDone(instance, provider, telegram, mobile)
  const tgStep = telegram ? telegramStep(telegram) : "connect"
  const webReady = webAccessReady(mobile)
  const offerWeb = !!mobile && !mobile.unavailableReason && !telegram?.configured
  const preferWeb = webReady || offerWeb
  const steps = [
    {
      id: "deploy", done: running, title: t("Agent running"),
      body: !instance ? t("Choose an available plan and name your agent.")
        : ended ? t("Your trial ended. Check your plan and data retention date.")
        : running ? instance.name : instance.status === "STOPPED" ? t("Your agent is stopped. Check your plan before starting it again.")
        : ["FAILED", "DEGRADED", "SUSPENDED"].includes(instance.status) ? t("Check agent status and recovery options.") : t("Setup is in progress. You can come back later."),
      action: !instance ? { href: "/deploy", label: t("Create agent") } : { href: ended ? `${overview}/billing` : overview!, label: ended ? t("View plans") : t("Check agent") },
    },
    {
      id: "provider", done: ai, title: t("AI setup"),
      body: provider?.restartRequired ? t("Restart the agent to apply your changes.")
        : provider?.status === "error" ? t("AI connection failed. Check the model, balance or provider key.")
        : ai ? (provider?.kind === "nibierouter" ? t("NibieRouter is configured. Paid model usage is separate from hosting.") : t("Your provider bills your own key directly."))
        : t("NibieRouter is configured automatically once the agent is running."),
      action: config ? { href: provider?.restartRequired ? overview! : `${config}?tab=provider`, label: provider?.restartRequired ? t("Manage agent") : t("Check AI settings") } : null,
    },
    {
      id: "channel", done: connected, title: t("Chat access"),
      body: webReady ? t("Web and mobile access is verified.")
        : onTelegram ? t("Telegram bot @{bot} is connected.", { bot: telegram?.botUsername ?? "" })
        : offerWeb ? t("Connect your personal Nous account for web and mobile access.")
        : tgStep === "restart" ? t("Restart the agent to apply your changes.")
        : tgStep === "open" ? t("Send a test message from Telegram settings.")
        : t("Create a Telegram bot and enter its token in settings."),
      action: config ? preferWeb ? { href: `${overview}#web-mobile`, label: t("Set up web access") }
        : { href: `${config}?tab=telegram`, label: tgStep === "connect" ? t("Connect Telegram") : t("Telegram settings") } : null,
    },
  ]
  const next = steps.find(step => !step.done)?.id
  const count = steps.filter((s) => s.done).length

  return (
    <>
      <Card>
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {connected ? t("Access configured. Test a reply in chat.") : t("{done} of {total} steps done", { done: count, total: 3 })}
            </p>
            {sample && instance ? <PreviewNote what="Provider, Web & Mobile and Telegram status" /> : null}
          </div>
          {!connected && <Progress value={(count / 3) * 100} aria-label={t("Setup progress")} />}
        </CardContent>
      </Card>

      {connected && instance ? (
        <div className="grid min-w-0 gap-3">
          <Button asChild className="justify-self-start">
            {webReady ? (
              <a href={mobile?.url ?? undefined} target="_blank" rel="noreferrer">{t("Open Hermes Webapp")}</a>
            ) : (
              <a href={`https://t.me/${telegram?.botUsername}`} target="_blank" rel="noreferrer">{t("Open the bot in Telegram")}</a>
            )}
          </Button>
          <ReplyExample id={instance.id} />
        </div>
      ) : null}

      <ol className="grid">
        {steps.map((s, i) => (
          <li key={s.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 border-t py-5 first:border-t-0 first:pt-0">
            <span className="pt-0.5">
              {s.done ? <CircleCheck className="size-5" aria-hidden="true" /> : <Circle className="size-5 text-muted-foreground" aria-hidden="true" />}
              <span className="sr-only">{s.done ? t("Done") : t("Not done yet")}</span>
            </span>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="grid min-w-0 gap-1">
                <h2 className="font-medium text-foreground">
                  {i + 1}. {s.title}
                </h2>
                <p className="text-muted-foreground [overflow-wrap:anywhere]">{s.body}</p>
              </div>
              {s.action && s.id === next ? (
                <Button asChild size="sm" className="h-auto max-w-full self-start whitespace-normal py-2">
                  <Link href={s.action.href}>{s.action.label}</Link>
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      {overview && ai ? (
        <div className="flex flex-wrap gap-4 text-sm">
          {webReady || (!offerWeb && mobile && !mobile.unavailableReason) ? (
            <Link className="underline underline-offset-4" href={`${overview}#web-mobile`}>{t("Web and mobile access")}</Link>
          ) : null}
          {webReady && onTelegram ? (
            <a className="underline underline-offset-4" href={`https://t.me/${telegram?.botUsername}`} target="_blank" rel="noreferrer">{t("Open the bot in Telegram")}</a>
          ) : preferWeb ? (
            <Link className="underline underline-offset-4" href={`${config}?tab=telegram`}>{t("Telegram settings")}</Link>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
