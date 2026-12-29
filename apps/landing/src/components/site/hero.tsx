import { Button } from "@/components/ui/button"
import { FIRST_MONTH_PLANS, firstMonthLine } from "@/lib/plans"
import { Badge } from "@/components/ui/badge"
import { FreeTierBadge } from "@/components/site/free-tier-cta"
import { CONSOLE_IMPLEMENTATION_URL, ctaHref, freeTrialDays, signupOpen, SITE } from "@/lib/site"

/** `trialDays` is the free trial length from the build variable; 0 keeps the Webapp + Hermes Mobile badge. */
export function Hero({ trialDays = freeTrialDays() }: { trialDays?: number }) {
  const open = signupOpen()
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="hero-grid-bg pointer-events-none absolute inset-x-0 top-0 h-[760px]" />
      <div className="relative mx-auto grid max-w-[1120px] items-center gap-12 px-4 pt-6 pb-12 lg:pt-12 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:pb-20">
        <div className="min-w-0">
          <Badge>
            <span aria-hidden className="size-1.5 rounded-full bg-foreground" />
            <FreeTierBadge trialDays={trialDays} />
          </Badge>
          <h1 className="type-display mt-4">Asisten AI pribadi yang aktif 24 jam.</h1>
          <p className="type-lead mt-4 max-w-[52ch] text-muted-foreground">
            Minta Hermes merangkum pesanan atau menyiapkan draf balasan pelanggan. Kami mengurus server dan pencadangan agenmu.
          </p>
          <div className="mt-4 grid gap-1 text-sm">
            {FIRST_MONTH_PLANS.map(plan => <p key={plan.id}>{plan.name} untuk akun yang memenuhi syarat. {firstMonthLine(plan)}.</p>)}
            <p className="text-muted-foreground">Hosting tanpa kredit AI.{" "}
              <a href="/harga#paket-berbayar" className="whitespace-nowrap text-foreground underline underline-offset-4">Bandingkan paket</a>
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Button asChild>
              <a href={open ? SITE.registerUrl : ctaHref("Buat AI Agent", false)}>Buat AI Agent</a>
            </Button>
            <a className="py-2 text-sm underline underline-offset-4" href={CONSOLE_IMPLEMENTATION_URL}>Butuh bantuan implementasi?</a>
          </div>
          <p className="mt-4 text-[0.8125rem] text-muted-foreground">
            Web dan aplikasi seluler memerlukan akun Nous. Telegram opsional.{" "}
            <a href={SITE.docsUrl} className="text-foreground underline underline-offset-4">
              Baca dokumentasi
            </a>
            .
          </p>
        </div>
        <aside aria-label="Contoh percakapan" className="min-w-0 rounded-md border bg-card">
          <h2 className="border-b px-6 py-4 font-heading text-lg font-semibold">Contoh draf balasan pelanggan</h2>
          <dl className="grid gap-6 p-6">
            <div className="grid gap-2">
              <dt className="type-label text-muted-foreground">Kamu</dt>
              <dd>Tulis balasan singkat untuk pelanggan yang menanyakan pesanan. Barang dikirim besok pagi. Nomor resi menyusul.</dd>
            </div>
            <div className="grid gap-2 border-t pt-4">
              <dt className="type-label text-muted-foreground">Hermes</dt>
              <dd>Halo, Kak! Pesanan Kakak kami kirim besok pagi. Begitu nomor resi tersedia, kami kabari lewat chat ini, ya.</dd>
            </div>
          </dl>
          <p className="border-t px-6 py-4 text-sm text-muted-foreground">Ilustrasi. Periksa draf sebelum mengirimnya sendiri.</p>
        </aside>
      </div>
    </section>
  )
}
