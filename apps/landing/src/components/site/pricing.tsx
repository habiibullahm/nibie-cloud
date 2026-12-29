import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FreeTierCta } from "@/components/site/free-tier-cta"
import { FIRST_MONTH_PLANS, PLAN_SPECS, PRICING_INTRO, creditAmountsText, firstMonthLine, formatIdr, formatUsd, visiblePlans, type Plan } from "@/lib/plans"
import { CONSOLE_IMPLEMENTATION_URL, ctaHref, FREE_TRIAL_DEADLINE, signupOpen } from "@/lib/site"
import { Section } from "./section"

export function Pricing({ headingLevel = "section" }: { headingLevel?: "section" | "page" }) {
  const open = signupOpen()
  const plans = visiblePlans()
  const credits = creditAmountsText(plans)
  const body = (
    <>
      <Card className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="grid gap-2">
          <h3 className="type-section">Starter Free · Gratis 14 hari</h3>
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
      <div id="paket-berbayar" className="mt-6 grid scroll-mt-6 gap-4">
        <div className="grid gap-1">
          <h3 className="type-section">Paket berbayar</h3>
          <p className="text-muted-foreground">
            Bayar lewat saldo atau QRIS. Ketersediaan paket mengikuti kapasitas server.
          </p>
          {plans.filter((plan) => plan.firstMonthPriceIdr !== undefined).map((plan) => (
            <p key={plan.id} className="tabular-nums">
              {plan.name} untuk akun yang memenuhi syarat. <span>{firstMonthLine(plan)}</span>.
            </p>
          ))}
        </div>
        <div className={plans.length > 2 ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4" : "grid gap-3 sm:grid-cols-2"}>
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} />
          ))}
        </div>
      </div>
      <p role="note" className="mt-4 text-sm text-muted-foreground">
        <strong className="font-normal text-foreground">Biaya AI. </strong>
        {credits ? <>Kredit NibieRouter {credits} diberikan setiap periode yang dibayar. Kredit yang tidak terpakai tetap di saldo AI. </> : null}
        Di luar kredit itu, atau pada paket tanpa kredit, pemakaian AI ditagih terpisah oleh NibieRouter atau provider
        pilihanmu. Tidak ada janji pemakaian AI tanpa batas.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        Seluruh harga dalam Rupiah (IDR) per bulan, berlaku untuk individu maupun bisnis tanpa kontrak tahunan.
        {FIRST_MONTH_PLANS.length > 0 ? " Harga bulan pertama berlaku untuk bulan berbayar pertama setiap akun, bulan berikutnya memakai harga biasa." : ""} Lihat <a href="/kebijakan-refund" className="font-medium text-foreground hover:underline">Kebijakan Refund</a> dan{" "}
        <a href="/syarat-layanan" className="font-medium text-foreground hover:underline">Syarat Layanan</a>.
      </p>
      <aside className="mt-6 grid items-center gap-3 border-t pt-4 sm:grid-cols-[1fr_auto]">
        <div className="grid gap-1">
          <h3 className="type-section">Butuh bantuan implementasi?</h3>
          <p className="text-muted-foreground">
            Bantuan setup dan implementasi lewat Nibie Console bersifat opsional. Biayanya terpisah dari pembayaran hosting.
          </p>
        </div>
        <div>
          <Button asChild variant="outline">
            <a href={CONSOLE_IMPLEMENTATION_URL}>Buka Nibie Console</a>
          </Button>
        </div>
      </aside>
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
      <p className="type-h2 tabular-nums">
        {formatIdr(plan.priceIdr)}{" "}
        <small className="font-sans text-sm font-normal tracking-normal text-muted-foreground">/ bulan</small>
      </p>
      <dl className="grid gap-2 border-t pt-3">
        {specs.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <Button asChild size="lg" className="mt-auto h-auto min-h-10 px-2 whitespace-normal text-center">
        <a href={href.endsWith("/register") ? `${href}?package=${encodeURIComponent(plan.name)}` : href}>Pilih {plan.name}</a>
      </Button>
    </Card>
  )
}
