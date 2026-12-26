"use client"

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
import { quickstartDone, quickstartInstance, telegramStep } from "@/lib/quickstart"

export function QuickstartView() {
  const t = useT()
  const name = useDisplayName()
  const instances = useInstances()
  return (
    <div className="mx-auto grid w-full max-w-[720px] gap-6">
      <PageHeader
        title={name.data ? t("Welcome, {name}", { name: name.data }) : t("Welcome")}
        description={t("Get your Hermes agent answering on Telegram in a few minutes.")}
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
  const mobileEnabled = process.env.NEXT_PUBLIC_MOBILE_ACCESS_ENABLED === "true"
  // Unknown is not "not done": wait (or offer a retry) rather than ask for a setup that may already be finished.
  if (!provider.data || !telegram.data || (mobileEnabled && !mobile.data)) {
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
  const webReady = mobile?.status === "READY" && !!mobile.url
  const steps = [
    {
      id: "deploy", done: running, title: "Agen aktif",
      body: !instance ? "Pilih paket untuk membuat agen. Starter Free 14 hari bisa dimulai sampai 31 Desember 2026, jika tersedia."
        : ended ? "Uji coba berakhir. Pilih paket sebelum data dihapus."
        : running ? instance.name : instance.status === "STOPPED" ? "Agen berhenti. Periksa paket dan jalankan kembali."
        : ["FAILED", "DEGRADED"].includes(instance.status) ? "Periksa status agen dan langkah pemulihan." : "Agen sedang disiapkan. Kamu bisa kembali nanti.",
      action: !instance ? { href: "/deploy", label: "Buat agen" } : { href: ended ? `${overview}/billing` : overview!, label: ended ? "Lihat paket" : "Periksa agen" },
    },
    {
      id: "provider", done: ai, title: "AI terpasang",
      body: provider?.status === "error" ? "Koneksi AI gagal. Periksa model, saldo atau kunci penyedia."
        : provider?.restartRequired ? "Mulai ulang agen untuk menerapkan perubahan."
        : ai ? (provider?.kind === "nibierouter" ? "NibieRouter terpasang. Biaya model berbayar terpisah dari hosting." : "Agen menggunakan kunci penyedia milikmu.")
        : "NibieRouter dipasang otomatis setelah agen aktif. Jika belum terpasang, periksa konfigurasi AI.",
      action: config ? { href: provider?.restartRequired ? overview! : `${config}?tab=provider`, label: provider?.restartRequired ? "Kelola agen" : "Periksa AI" } : null,
    },
    {
      id: "channel", done: connected, title: "Hubungkan Telegram",
      body: onTelegram ? `Bot @${telegram?.botUsername} terhubung.` : connected ? "Akses Web & Mobile terverifikasi."
        : tgStep === "restart" ? "Bot tersimpan. Mulai ulang agen supaya bot mulai menjawab."
        : tgStep === "open" ? "Bot tersimpan. Kirim pesan uji untuk memastikan bot menjawab."
        : "Buat bot di Telegram, tempel token-nya, lalu kirim pesan pertamamu.",
      action: config ? { href: `${config}?tab=telegram`, label: tgStep === "connect" ? "Hubungkan Telegram" : tgStep === "restart" ? "Mulai ulang" : "Kirim pesan uji" } : null,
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
              {connected ? "Akses siap · coba kirim pesan" : t("{done} of {total} steps done", { done: count, total: 3 })}
            </p>
            {sample && instance ? <PreviewNote what="Provider, Web & Mobile and Telegram status" /> : null}
          </div>
          <Progress value={(count / 3) * 100} aria-label={t("Setup progress")} />
        </CardContent>
      </Card>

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
                <p className="text-muted-foreground">{s.body}</p>
              </div>
              {s.action && s.id === next ? (
                <Button asChild size="sm" variant={next === s.id ? "default" : "outline"} className="shrink-0 self-start">
                  <Link href={s.action.href}>{s.action.label}</Link>
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      {connected ? (
        <div className="grid gap-3">
          <p>Kirim “Halo” dan pastikan kamu menerima balasan dari model.</p>
          <Button asChild className="justify-self-start">
            {onTelegram ? (
              <a href={`https://t.me/${telegram?.botUsername}`} target="_blank" rel="noreferrer">{t("Open the bot in Telegram")}</a>
            ) : (
              <a href={mobile?.url ?? undefined} target="_blank" rel="noreferrer">Buka Hermes Webapp</a>
            )}
          </Button>
        </div>
      ) : null}
      {overview && mobile && !mobile.unavailableReason ? (
        <p className="text-sm text-muted-foreground">
          {webReady ? "Web & Mobile terhubung." : "Lebih suka browser atau aplikasi?"}{" "}
          <Link className="underline underline-offset-4" href={`${overview}#web-mobile`}>
            {webReady ? "Kelola Web & Mobile" : "Siapkan Web & Mobile"}
          </Link>
        </p>
      ) : null}
    </>
  )
}
