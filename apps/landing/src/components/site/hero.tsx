import { ArrowRight, DatabaseBackup, Server, Smartphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FIRST_MONTH_PLANS } from "@/lib/plans"
import { CONSOLE_IMPLEMENTATION_URL, ctaHref, freeTrialDays, SITE } from "@/lib/site"
import { FreeTierBadge } from "./free-tier-cta"
import { HeroContours } from "./hero-contours"
import { HeroPreview } from "./hero-preview"

const benefits = [
  { icon: Server, label: "Managed hosting" },
  { icon: Smartphone, label: "Web & Mobile" },
  { icon: DatabaseBackup, label: "Pencadangan" },
]

export function Hero({ trialDays = freeTrialDays() }: { trialDays?: number }) {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-x-clip">
      <HeroContours />
      <div className="cloud-container relative z-10 pt-10 pb-6">
        <div className="mx-auto max-w-4xl text-center">
          <div className="hero-enter">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:text-sm" lang="en">
              Managed Hermes Hosting
            </p>
            <h1 id="hero-title" className="type-display mt-3">
              Asisten AI pribadi. <span className="block">Selalu aktif.</span>
            </h1>
          </div>
          <p className="hero-enter hero-enter-1 type-lead mx-auto mt-3 max-w-152 text-balance text-muted-foreground leading-relaxed sm:text-lg/relaxed">
            Jalankan Hermes tanpa mengurus server. Akses dari web, aplikasi seluler, dan Telegram.
          </p>
          <div className="hero-enter hero-enter-2 mt-5 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg">
              <a href={ctaHref("Buat AI Agent")}>Buat AI Agent <ArrowRight aria-hidden /></a>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href="/harga#paket-berbayar">Lihat harga</a>
            </Button>
          </div>
          <div className="hero-enter hero-enter-3 type-label mt-3 grid gap-1 font-normal text-balance text-muted-foreground">
            <FreeTierBadge trialDays={trialDays} />
            {/* TrialNotice already shows the introductory and recurring amounts above the hero. */}
            <p>
              {FIRST_MONTH_PLANS.map((plan) => (
                <span key={plan.id}>Promo {plan.name} untuk akun yang memenuhi syarat. </span>
              ))}
              Hosting tanpa kredit AI. Pemakaian AI ditagih terpisah.
            </p>
            <p>Web dan aplikasi perlu akun Nous. Telegram opsional.</p>
          </div>
        </div>
        <HeroPreview />
        <div className="hero-enter hero-enter-5 mx-auto mt-3 flex max-w-248 flex-col items-center gap-2 lg:flex-row lg:justify-between">
          <ul className="flex flex-wrap justify-center gap-x-3 gap-y-2 text-xs text-muted-foreground sm:gap-x-8 sm:text-sm">
            {benefits.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-1 sm:gap-2">
                <Icon className="size-4" aria-hidden />{label}
              </li>
            ))}
          </ul>
          <div className="type-label flex flex-wrap justify-center gap-x-4 font-medium">
            <a className="ui-link hit-area relative inline-flex h-10 items-center" href={SITE.docsUrl}>Baca dokumentasi</a>
            <a className="ui-link hit-area relative inline-flex h-10 items-center" href={CONSOLE_IMPLEMENTATION_URL}>Butuh bantuan implementasi?</a>
          </div>
        </div>
      </div>
    </section>
  )
}
