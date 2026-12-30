import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FreeTierCta, StarterFreeStatus, TrialOffer } from "@/components/site/free-tier-cta"
import { FIRST_MONTH_PLANS, PLAN_SPECS, PRICING_INTRO, creditAmountsText, firstMonthLine, formatIdr, formatUsd, visiblePlans, type Plan } from "@/lib/plans"
import { ctaHref, FREE_TRIAL_DEADLINE, signupOpen } from "@/lib/site"
import { UseCases } from "./use-cases"
import { Section } from "./section"

export function Pricing({ headingLevel = "section" }: { headingLevel?: "section" | "page" }) {
  const open = signupOpen()
  const plans = visiblePlans()
  const credits = creditAmountsText(plans)
  const body = (
    <>
      <TrialOffer className="mb-8">
        <Card className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="type-section">Starter Free · Gratis 14 hari</h3>
              <StarterFreeStatus />
            </div>
            <p className="text-muted-foreground">
              Tanpa pembayaran, satu kali per akun selama kapasitas server tersedia. Agen harus dibuat paling lambat{" "}
              {FREE_TRIAL_DEADLINE}. Setelah itu tidak ada pendaftaran uji coba baru.
            </p>
            <p className="text-muted-foreground">
              Uji coba yang sudah dimulai tetap berjalan penuh 14 hari, lalu agen berhenti. Data disimpan 14 hari lagi lalu dihapus permanen jika tidak upgrade.
            </p>
          </div>
          <div className="grid gap-2 md:w-56 md:justify-items-end md:text-right">
            {open ? (
              <FreeTierCta availableLabel="Mulai gratis" />
            ) : (
              <Button asChild size="lg">
                <a href={ctaHref("Starter Free")}>Mulai gratis</a>
              </Button>
            )}
          </div>
        </Card>
      </TrialOffer>
      <div id="paket-berbayar" className="grid scroll-mt-6 gap-4">
        <div className="grid gap-1">
          <h3 className="type-section">Paket berbayar</h3>
          <p className="text-muted-foreground">
            Biaya hosting bulanan (30 hari) tanpa kontrak tahunan. Bayar lewat saldo atau QRIS. Ketersediaan paket mengikuti kapasitas server.
          </p>
        </div>
        <div className={plans.length > 2 ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4" : "grid gap-3 sm:grid-cols-2"}>
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} />
          ))}
        </div>
      </div>
      <p role="note" className="mt-4 max-w-4xl text-sm text-muted-foreground">
        Harga per bulan dalam IDR tanpa kontrak tahunan.{" "}
        {credits ? "Pemakaian AI di luar kredit paket ditagih terpisah, tidak tanpa batas; sisa kredit tetap di saldo. " : "Pemakaian AI ditagih terpisah, tidak tanpa batas. "}
        {FIRST_MONTH_PLANS.length > 0 ? "Promo bulan pertama berlaku satu kali per akun. " : ""}
        Lihat <a href="/kebijakan-refund" className="ui-link">Kebijakan Refund</a> dan{" "}
        <a href="/syarat-layanan" className="ui-link">Syarat Layanan</a>.
      </p>
      <UseCases />
    </>
  )
  if (headingLevel === "page") return <div>{body}</div>
  return (
    <Section id="harga" label="Harga" title="Pilih paket untuk agen Hermes-mu" intro={PRICING_INTRO}>
      {body}
    </Section>
  )
}

function PlanCard({ plan }: { plan: Plan }) {
  const href = ctaHref(`Pilih paket ${plan.name}`)
  const promo = firstMonthLine(plan)
  const specs: [string, string][] = [
    ["Aplikasi", PLAN_SPECS.app],
    ["CPU", `${plan.cpu} core`],
    ["RAM", `${plan.ramGb} GB`],
    ["Penyimpanan", `${plan.storageGb} GB`],
    ["Region", PLAN_SPECS.region],
    ["Kredit AI", plan.creditUsd > 0 ? `$${formatUsd(plan.creditUsd)} setiap bulan` : "tidak termasuk"],
  ]
  return (
    <Card className="min-w-0 gap-4 p-4">
      <div className="grid gap-1">
        <h3 className="type-section">{plan.name}</h3>
        <p className="text-muted-foreground">{plan.audience === "byok" ? "Untuk kunci API sendiri" : "Termasuk kredit AI"}</p>
      </div>
      <div className="grid gap-2">
        <p className="type-h2 tabular-nums">
          {formatIdr(plan.priceIdr)}{" "}
          <small className="font-sans text-sm font-normal tracking-normal text-muted-foreground">/ bulan</small>
        </p>
        {promo ? (
          <div className="rounded-sm border bg-elevated px-3 py-2 text-sm tabular-nums">
            <span className="font-medium text-foreground">{promo}</span>
            <span className="block text-xs text-muted-foreground">Untuk akun yang memenuhi syarat.</span>
          </div>
        ) : null}
      </div>
      <dl className="grid gap-2 border-t pt-3">
        {specs.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {plan.creditUsd > 0
          ? "Harga mencakup hosting dan kredit AI bulanan di NibieRouter. Sisa kredit tetap di saldo AI."
          : "Harga ini untuk hosting saja. Model gratis Rp 0; model berbayar pakai saldo AI atau API key sendiri."}
      </p>
      <Button asChild size="lg" className="mt-auto">
        <a href={href.endsWith("/register") ? `${href}?package=${encodeURIComponent(plan.name)}` : href}>Pilih {plan.name}</a>
      </Button>
    </Card>
  )
}
