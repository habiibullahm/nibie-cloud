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
import { quickstartInstance } from "@/lib/quickstart"

export function QuickstartView() {
  const t = useT()
  const name = useDisplayName()
  const instances = useInstances()
  return (
    <div className="mx-auto grid w-full max-w-[720px] gap-6">
      <PageHeader
        title={name.data ? t("Welcome, {name}", { name: name.data }) : t("Welcome")}
        description={t("Get your Hermes agent running on Web and Mobile in a few minutes.")}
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
  const running = instance?.status === "ACTIVE" && !ended
  const ai = running && provider?.configured && !provider.restartRequired && provider.status !== "error"
  const connected = ai && mobile?.status === "READY" && mobile.instanceRunning && !mobile.unavailableReason && !!mobile.url
  const pending = mobile?.statusReason === "owner_unverified"
  const steps = [
    {
      id: "deploy", done: running, title: "Agen aktif",
      body: !instance ? "Coba Starter Free selama 14 hari jika tersedia. Hanya paket berbayar yang memerlukan pembayaran."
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
      id: "channel", done: connected, title: "Hubungkan akun Nous",
      body: connected ? "Akses Web & Mobile terverifikasi." : mobile?.unavailableReason || !mobile && instance
        ? "Akses web belum tersedia. Periksa bantuan atau gunakan Telegram."
        : "Gunakan akun Nous pribadi yang sama untuk pendaftaran dan verifikasi.",
      action: overview ? { href: mobile && !mobile.unavailableReason ? `${overview}#web-mobile` : "/support", label: pending ? "Verifikasi Nous" : "Lanjutkan setup" } : null,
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

      {connected && mobile?.url && (
        <div className="grid gap-3">
          <p>Kirim “Halo” dan pastikan kamu menerima balasan dari model.</p>
          <Button asChild className="justify-self-start"><a href={mobile.url} target="_blank" rel="noreferrer">Buka Hermes Webapp</a></Button>
        </div>
      )}
      {config ? (
        <p className="text-sm text-muted-foreground">
          {telegram?.verified ? "Telegram terhubung." : t("Prefer Telegram?")}{" "}
          <Link className="underline underline-offset-4" href={`${config}?tab=telegram`}>
            {telegram?.verified ? "Kelola Telegram" : t("Connect Telegram (optional)")}
          </Link>
        </p>
      ) : null}
    </>
  )
}
