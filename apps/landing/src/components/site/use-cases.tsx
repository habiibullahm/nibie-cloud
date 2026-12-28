import { Briefcase, UserRound } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ASSISTED_SETUP_PILOT, formatIdr } from "@/lib/plans"
import { pilotContactHref } from "@/lib/site"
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
            Kita pilih satu FAQ, atur gaya jawaban, hubungkan satu kanal, lalu uji bersama.
            Kamu memasukkan sendiri kredensialmu. Tanyakan ketersediaan sebelum membayar.
          </p>
          <p>Total awal {formatIdr(ASSISTED_SETUP_PILOT.monthlyPriceIdr + ASSISTED_SETUP_PILOT.setupFeeIdr)}. Selanjutnya hanya biaya paket dan pemakaian AI tambahan.</p>
          <div>
            <Button asChild variant="outline" size="sm">
              <a href={pilotContactHref()}>Tanya pilot setup dibantu</a>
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
          <div><Button asChild variant="outline"><a href="#paket-berbayar">Pilih paket sendiri</a></Button></div>
        </article>
      </div>
    </Section>
  )
}
