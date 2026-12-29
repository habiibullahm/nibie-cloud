import { ResourceName, ResourceStatus } from "@hermes-cloud/ui/resource"
import { Card } from "@/components/ui/card"
import { MessageSquareText, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FIRST_MONTH_PLANS, firstMonthLine } from "@/lib/plans"
import { Badge } from "@/components/ui/badge"
import { FreeTierBadge } from "@/components/site/free-tier-cta"
import { CONSOLE_IMPLEMENTATION_URL, ctaHref, freeTrialDays, signupOpen, SITE } from "@/lib/site"

/** `trialDays` is the free trial length from the build variable; 0 keeps the Webapp + Hermes Mobile badge. */
export function Hero({ trialDays = freeTrialDays() }: { trialDays?: number }) {
  const open = signupOpen()
  return (
    <section className="cloud-container py-6 lg:py-8">
      <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-8">
        <div className="grid min-w-0 justify-items-start">
          <Badge>
            <span aria-hidden className="size-1.5 rounded-full bg-foreground" />
            <FreeTierBadge trialDays={trialDays} />
          </Badge>
          <h1 className="type-display mt-3 max-w-[22ch]">Asisten AI pribadi yang aktif 24 jam.</h1>
          <p className="type-lead mt-3 max-w-[52ch] text-pretty text-muted-foreground">
            Minta Hermes merangkum pesanan atau menyiapkan draf balasan pelanggan. Kami mengurus server dan pencadangan agenmu.
          </p>
          <div className="mt-4 grid gap-1 text-sm tabular-nums">
            {FIRST_MONTH_PLANS.map(plan => <p key={plan.id}>{plan.name} untuk akun yang memenuhi syarat. {firstMonthLine(plan)}.</p>)}
            <p className="text-muted-foreground">Hosting tanpa kredit AI.{" "}
              <a href="/harga#paket-berbayar" className="whitespace-nowrap text-foreground underline underline-offset-4">Bandingkan paket</a>
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button asChild>
              <a href={open ? SITE.registerUrl : ctaHref("Buat AI Agent", false)}>Buat AI Agent</a>
            </Button>
            <a className="py-2 text-sm underline underline-offset-4" href={CONSOLE_IMPLEMENTATION_URL}>Butuh bantuan implementasi?</a>
          </div>
          <p className="mt-3 text-[0.8125rem] text-muted-foreground">
            Web dan aplikasi seluler memerlukan akun Nous. Telegram opsional.{" "}
            <a href={SITE.docsUrl} className="text-foreground underline underline-offset-4">
              Baca dokumentasi
            </a>
            .
          </p>
        </div>
        <aside aria-label="Contoh percakapan" className="min-w-0">
          <Card className="gap-0 overflow-hidden py-0">
            <div className="flex items-center justify-between border-b px-4 py-2">
              <h2 className="type-section">Agen saya</h2>
              <Badge variant="outline">Ilustrasi</Badge>
            </div>
            <div className="grid gap-1 border-b px-4 py-2">
              <ResourceName status={<ResourceStatus tone="ok"><span aria-hidden className="size-2 rounded-full bg-current" />Aktif</ResourceStatus>}>
                asisten-pesanan
              </ResourceName>
              <span className="type-mono text-muted-foreground">Hermes · Web &amp; Mobile</span>
            </div>
            <h3 className="type-label px-4 pt-3">Contoh draf balasan pelanggan</h3>
            <dl className="grid md:grid-cols-2 lg:grid-cols-1">
              <div className="grid content-start gap-1 px-4 py-3">
                <dt className="type-label flex items-center gap-2 text-muted-foreground"><UserRound className="size-4" aria-hidden />Kamu</dt>
                <dd>Tulis balasan singkat untuk pelanggan yang menanyakan pesanan. Barang dikirim besok pagi. Nomor resi menyusul.</dd>
              </div>
              <div className="grid content-start gap-1 border-t bg-elevated px-4 py-3 md:border-t-0 md:border-l lg:border-t lg:border-l-0">
                <dt className="type-label flex items-center gap-2"><MessageSquareText className="size-4" aria-hidden />Hermes</dt>
                <dd>Halo, Kak! Pesanan Kakak kami kirim besok pagi. Begitu nomor resi tersedia, kami kabari lewat chat ini, ya.</dd>
              </div>
            </dl>
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">Periksa draf sebelum mengirimnya sendiri.</p>
          </Card>
        </aside>
      </div>
    </section>
  )
}
