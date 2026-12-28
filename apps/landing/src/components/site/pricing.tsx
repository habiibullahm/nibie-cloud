import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { FreeTierCta } from "@/components/site/free-tier-cta"
import { ASSISTED_SETUP_PILOT as pilot, FIRST_MONTH_PLANS, PLAN_SPECS, PRICING_INTRO, creditAmountsText, firstMonthLine, formatIdr, formatUsd, visiblePlans, type Plan } from "@/lib/plans"
import { pilotContactHref, ctaHref, FREE_TRIAL_DEADLINE, signupOpen } from "@/lib/site"
import { Section } from "./section"

export function Pricing({ headingLevel = "section" }: { headingLevel?: "section" | "page" }) {
  const open = signupOpen()
  const plans = visiblePlans()
  const credits = creditAmountsText(plans)
  const body = (
    <>
      <aside className="mb-6 grid max-w-[840px] gap-3 rounded-md border bg-card p-5">
        <h3 className="font-heading text-xl font-semibold">Setup dibantu Asisten AI Bisnis</h3>
        <p>Pilot untuk maksimal lima pelanggan berbayar. Kami bantu satu tugas di satu kanal sampai balasan pertama. Konfirmasi dulu dengan tim. Memilih paket sendiri tidak memesan bantuan setup.</p>
        <p>Setup {formatIdr(pilot.setupFeeIdr)} sekali + {pilot.planName} {formatIdr(pilot.monthlyPriceIdr)} per 30 hari.</p>
        <p className="font-semibold">Total awal {formatIdr(pilot.setupFeeIdr + pilot.monthlyPriceIdr)}</p>
        <p className="text-muted-foreground">Perpanjangan {formatIdr(pilot.monthlyPriceIdr)} per 30 hari termasuk kredit NibieRouter US${formatUsd(pilot.creditUsd)}. Setelah kredit habis, isi saldo atau gunakan kunci API sendiri.</p>
        <div><Button asChild><a href={pilotContactHref()}>Tanya setup bisnis</a></Button></div>
      </aside>
      <div className="grid max-w-[840px] gap-4 rounded-md border bg-card p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Gratis 14 hari</Badge>
            <h3 className="font-heading text-2xl font-bold tracking-tight">Starter Free</h3>
          </div>
          <p className="text-muted-foreground">
            Tanpa pembayaran, satu kali per akun selama kapasitas server tersedia. Agen harus dibuat paling lambat{" "}
            {FREE_TRIAL_DEADLINE}. Setelah itu tidak ada pendaftaran uji coba baru.
          </p>
          <p className="text-muted-foreground">
            Uji coba yang sudah dimulai tetap berjalan penuh 14 hari, lalu agen berhenti. Data disimpan 14 hari lagi lalu dihapus permanen jika tidak upgrade.
          </p>
        </div>
        <div className="grid gap-2 md:max-w-64 md:justify-items-end md:text-right">
          {open ? (
            <FreeTierCta availableLabel="Mulai gratis" />
          ) : (
            <Button asChild>
              <a href={ctaHref("Starter Free")}>Mulai gratis</a>
            </Button>
          )}
        </div>
      </div>
      <div id="paket-berbayar" className="mt-8 grid max-w-[840px] scroll-mt-6 gap-4">
        <div className="grid gap-1">
          <h3 className="type-label text-muted-foreground">Paket berbayar</h3>
          <p className="text-muted-foreground">
            Untuk agen yang terus berjalan, dengan pilihan kredit AI bulanan. Pembayaran lewat saldo atau QRIS.
            Ketersediaan paket mengikuti kapasitas server.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} />
          ))}
        </div>
      </div>
      <p role="note" className="mt-4 max-w-[840px] rounded-md border border-input bg-elevated p-4 text-muted-foreground">
        <strong className="font-normal text-foreground">Soal pemakaian AI. </strong>
        {credits ? <>Kredit {credits} diberikan setiap periode yang dibayar. Kredit yang tidak terpakai tetap di saldo AI. </> : null}
        Di luar kredit itu, atau pada paket tanpa kredit, pemakaian AI ditagih terpisah oleh NibieRouter atau provider
        pilihanmu. Tidak ada janji pemakaian AI tanpa batas.
      </p>
      <p className="mt-4 max-w-[840px] text-[0.8125rem] text-muted-foreground">
        Seluruh harga dalam Rupiah (IDR) per bulan.
        {FIRST_MONTH_PLANS.length > 0 ? " Harga bulan pertama berlaku untuk bulan berbayar pertama setiap akun, bulan berikutnya memakai harga biasa." : ""} Lihat <a href="/kebijakan-refund" className="text-foreground underline underline-offset-4">Kebijakan Refund</a> dan{" "}
        <a href="/syarat-layanan" className="text-foreground underline underline-offset-4">Syarat Layanan</a>.
      </p>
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
    ["Kredit NibieRouter", plan.creditUsd > 0 ? `$${formatUsd(plan.creditUsd)} setiap bulan` : "tidak termasuk"],
  ]
  return (
    <article className="grid content-start gap-4 rounded-md border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="type-label text-muted-foreground">{plan.name}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{plan.audience === "byok" ? "Untuk kunci API sendiri" : "Termasuk kredit AI"}</Badge>
        </div>
      </div>
      <p className="font-heading text-[2rem] leading-tight font-bold tracking-tight">
        {formatIdr(plan.priceIdr)}{" "}
        <small className="font-sans text-sm font-normal tracking-normal text-muted-foreground">/ bulan</small>
      </p>
      {firstMonthLine(plan) ? <p className="font-medium text-foreground">{firstMonthLine(plan)}</p> : null}
      <dl className="grid gap-2">
        {specs.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b pb-2">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="type-mono text-right">{v}</dd>
          </div>
        ))}
      </dl>
      <Button asChild variant="outline">
        <a href={href.endsWith("/register") ? `${href}?package=${encodeURIComponent(plan.name)}` : href}>Pilih {plan.name}</a>
      </Button>
    </article>
  )
}
