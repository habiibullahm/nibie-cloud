import { Briefcase, UserRound } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ASSISTED_SETUP_PILOT, formatIdr } from "@/lib/plans"
import { betaAccessHref } from "@/lib/site"
import { Section } from "./section"

export function UseCases() {
  return (
    <Section
      id="cocok-untuk"
      label="Penggunaan"
      title="Cocok untuk asisten bisnis maupun pribadi"
      intro="Fokus kami pada asisten AI yang siap dipakai di Webapp, Hermes Mobile, dan Telegram."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <article className="grid content-start gap-3 rounded-md border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="grid size-8 place-items-center rounded-sm border border-input bg-elevated">
              <Briefcase aria-hidden className="size-4" />
            </span>
            <Badge variant="outline">Pilot terbatas</Badge>
          </div>
          <h3 className="font-heading text-[1.125rem] font-semibold">Asisten AI Bisnis (Setup Dibantu)</h3>
          <p className="text-muted-foreground">
            Untuk tim kecil dan usaha yang butuh asisten FAQ, pencarian SOP internal, atau rekap harian di Telegram dan
            Webapp. Dibantu setup awal lewat paket {ASSISTED_SETUP_PILOT.planName}{" "}
            {formatIdr(ASSISTED_SETUP_PILOT.monthlyPriceIdr)}/bulan ditambah biaya setup satu kali{" "}
            {formatIdr(ASSISTED_SETUP_PILOT.setupFeeIdr)}. Kanal saat ini: Webapp, Hermes Mobile, dan Telegram (belum
            termasuk WhatsApp).
          </p>
          <div className="pt-1">
            <Button asChild variant="outline" size="sm">
              <a href={betaAccessHref("Pilot Setup Dibantu Asisten AI Bisnis")}>Tanya pilot setup dibantu</a>
            </Button>
          </div>
        </article>
        <article className="grid content-start gap-3 rounded-md border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="grid size-8 place-items-center rounded-sm border border-input bg-elevated">
              <UserRound aria-hidden className="size-4" />
            </span>
            <Badge variant="outline">Mandiri</Badge>
          </div>
          <h3 className="font-heading text-[1.125rem] font-semibold">Asisten AI Pribadi 24 Jam</h3>
          <p className="text-muted-foreground">
            Untuk individu, freelancer, dan developer yang ingin asisten Hermes selalu aktif untuk riset, catatan
            harian, draf cepat, atau bot Telegram pribadi tanpa mengurus VPS dan Docker.
          </p>
        </article>
      </div>
    </Section>
  )
}
