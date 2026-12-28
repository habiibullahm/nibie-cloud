import { Briefcase, UserRound } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CONSOLE_IMPLEMENTATION_URL } from "@/lib/site"
import { Section } from "./section"

export function UseCases() {
  return (
    <Section
      id="cocok-untuk"
      label="Hosting dan implementasi"
      title="Hosting AI agent di Nibie Cloud, implementasi dibantu di Nibie Console"
      intro="Individu maupun bisnis memakai paket hosting Nibie Cloud yang sama. Untuk jasa setup dibantu dan proyek implementasi, gunakan Nibie Console."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <article className="grid content-start gap-3 rounded-md border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="grid size-8 place-items-center rounded-sm border border-input bg-elevated">
              <UserRound aria-hidden className="size-4" />
            </span>
            <Badge variant="outline">Mandiri</Badge>
          </div>
          <h3 className="font-heading text-[1.125rem] font-semibold">Hosting AI Agent Mandiri</h3>
          <p className="text-muted-foreground">
            Deploy sendiri dengan satu container dan volume terisolasi. Pilih model AI lewat NibieRouter atau kunci API
            sendiri (BYOK), mulai Rp 10.000 di bulan pertama bagi akun yang memenuhi syarat lalu Rp 25.000 per bulan.
          </p>
          <div>
            <Button asChild variant="outline">
              <a href="#paket-berbayar">Lihat paket hosting</a>
            </Button>
          </div>
        </article>
        <article className="grid content-start gap-3 rounded-md border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="grid size-8 place-items-center rounded-sm border border-input bg-elevated">
              <Briefcase aria-hidden className="size-4" />
            </span>
            <Badge variant="outline">Nibie Console</Badge>
          </div>
          <h3 className="font-heading text-[1.125rem] font-semibold">Butuh bantuan implementasi?</h3>
          <p className="text-muted-foreground">
            Konsultasi, perancangan ruang lingkup, setup dibantu, dan serah terima asisten AI bisnis ditangani oleh
            Nibie Console, berjalan di atas langganan hosting Nibie Cloud.
          </p>
          <div>
            <Button asChild variant="outline">
              <a href={CONSOLE_IMPLEMENTATION_URL}>Buka Nibie Console</a>
            </Button>
          </div>
        </article>
      </div>
    </Section>
  )
}
