import { Database, Globe, KeyRound, Smartphone, SquareTerminal, type LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Section } from "./section"
import { cn } from "@/lib/utils"

/** `planned`: not built yet. The card says so in its badge and in its text, and promises nothing about plans. */
type Feature = { icon: LucideIcon; title: string; body: string; planned?: boolean; span: string }

const FEATURES: Feature[] = [
  {
    icon: SquareTerminal,
    title: "Satu container dan volume terisolasi dengan shell penuh",
    body: "Setiap pelanggan mendapat satu container terisolasi dan satu volume penyimpanan sendiri. Di dalam container tersedia shell penuh dan semua fitur Hermes. Tidak ada akses ke server host, dan jaringan antar pelanggan dipisahkan.",
    span: "lg:col-span-4",
  },
  {
    icon: Smartphone,
    title: "Web & Mobile sekarang, Telegram opsional",
    body: "Buka agen Hermes-mu di Webapp resmi atau aplikasi Hermes Mobile untuk iOS dan Android, dengan login Nous milikmu sendiri. Bot Telegram tetap didukung sebagai integrasi opsional dan tokennya disimpan terenkripsi. Platform lain tidak dibuatkan formulir khusus di dashboard.",
    span: "lg:col-span-2",
  },
  {
    icon: KeyRound,
    title: "NibieRouter atau kunci sendiri",
    body: "Pakai NibieRouter sebagai jalur AI bawaan, atau bawa API key dari provider pilihanmu. Pemakaian AI ditagih terpisah.",
    span: "lg:col-span-2",
  },
  {
    icon: Database,
    title: "Backup dan pemulihan",
    body: "Periksa catatan backup di halaman agen. Untuk meminta pemulihan, hubungi tim bantuan dengan nama agen dan tanggal yang kamu perlukan.",
    planned: false,
    span: "lg:col-span-2",
  },
  {
    icon: Globe,
    title: "Domain sendiri",
    body: "Rencananya kamu bisa mengarahkan domainmu sendiri ke instance, dengan verifikasi DNS.",
    planned: true,
    span: "lg:col-span-2",
  },
]

export function Features() {
  return (
    <Section
      id="fitur"
      label="Fitur"
      title="Yang kamu dapat, tanpa menyentuh infrastruktur"
      intro="Setiap instance berjalan sendiri. Kamu mengatur agent, kami mengurus tempat berjalannya."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {FEATURES.map(({ icon: Icon, title, body, planned, span }) => (
          <article key={title} className={cn("grid content-start gap-3 rounded-md border bg-card p-6", span)}>
            <div className="flex items-center justify-between gap-3">
              <span className="grid size-8 place-items-center rounded-sm border border-input bg-elevated">
                <Icon aria-hidden className="size-4" />
              </span>
              {planned ? <Badge variant="outline">Belum tersedia</Badge> : null}
            </div>
            <h3 className="font-heading text-[1.0625rem] font-semibold">{title}</h3>
            <p className="text-muted-foreground">{body}</p>
          </article>
        ))}
      </div>
    </Section>
  )
}
