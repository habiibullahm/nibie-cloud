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
  { icon: DatabaseBackup, label: "Pencadangan", english: "Backups" },
]

export function Hero({ trialDays = freeTrialDays(), en = false }: { trialDays?: number; en?: boolean }) {
  return (
    <section aria-labelledby="hero-title" className="home-hero relative overflow-x-clip">
      <div className="cloud-glow" aria-hidden="true" />
      <HeroContours />
      <div className="cloud-container relative pb-4">
        <div className="lead-stage pt-6">
          <div className="lead-copy relative mx-auto max-w-4xl text-center">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:text-sm" lang="en">
              Managed Hermes Hosting
            </p>
            <h1 id="hero-title" className="type-display mt-2">
              {en ? "Your personal AI." : "Asisten AI pribadi."} <span className="block">{en ? "Always on." : "Selalu aktif."}</span>
            </h1>
            <p className="type-lead mx-auto mt-2 max-w-152 text-balance text-muted-foreground leading-relaxed sm:text-lg/relaxed">
              {en ? "Run Hermes without managing a server. Reach your assistant on the web, on your phone or through Telegram." : "Jalankan Hermes tanpa mengurus server. Akses dari web, aplikasi seluler, dan Telegram."}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg">
                <a href={ctaHref("Buat AI Agent")}>{en ? "Create an agent" : "Buat AI Agent"} <ArrowRight aria-hidden /></a>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href={en ? "#pricing" : "/harga#paket-berbayar"}>{en ? "See pricing" : "Lihat harga"}</a>
              </Button>
            </div>
            <div className="type-label mt-2 grid gap-1 font-normal text-balance text-muted-foreground">
              {en ? (
                <>
                  <p>First-month offers apply once per eligible account. Hosting excludes AI usage.</p>
                  <p>Web and mobile access require a Nous account. Telegram is optional.</p>
                </>
              ) : (
                <>
                  <FreeTierBadge trialDays={trialDays} />
                  {/* TrialNotice already shows the introductory and recurring amounts above the hero. */}
                  <p>
                    {FIRST_MONTH_PLANS.map((plan) => (
                      <span key={plan.id}>Promo {plan.name} untuk akun yang memenuhi syarat. </span>
                    ))}
                    Hosting tanpa kredit AI. Pemakaian AI ditagih terpisah.
                  </p>
                  <p>Web dan aplikasi perlu akun Nous. Telegram opsional.</p>
                </>
              )}
            </div>
            <ul className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-2 text-xs text-muted-foreground sm:gap-x-8 sm:text-sm">
              {benefits.map(({ icon: Icon, label, english }) => (
                <li key={label} className="flex items-center gap-1 sm:gap-2">
                  <Icon className="size-4" aria-hidden />{en && english ? english : label}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="showcase">
          <HeroPreview en={en} />
          <div className="type-label mt-2 flex flex-wrap justify-center gap-x-4 font-medium">
            <a className="ui-link hit-area relative inline-flex h-10 items-center" href={SITE.docsUrl}>{en ? "Read the docs (ID)" : "Baca dokumentasi"}</a>
            <a className="ui-link hit-area relative inline-flex h-10 items-center" href={CONSOLE_IMPLEMENTATION_URL}>{en ? "Get setup help" : "Butuh bantuan implementasi?"}</a>
          </div>
        </div>
      </div>
    </section>
  )
}
