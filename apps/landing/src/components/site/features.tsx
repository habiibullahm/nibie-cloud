import { UpdraftEdge } from "./hero-contours"
import { ArrowRight, Box, DatabaseBackup, KeyRound, Server, Smartphone, SquareTerminal } from "lucide-react"
import { SITE } from "@/lib/site"
import { Section } from "./section"

const ROUTER_LINK = (
  <a href="https://router.nibie.app/models" className="ui-link">
    NibieRouter
  </a>
)

const FEATURES = [
  {
    icon: Server,
    title: "Managed hosting",
    body: "Jalankan Hermes tanpa menyiapkan server. Pantau status dan mulai ulang agen dari dashboard.",
  },
  {
    icon: Smartphone,
    title: "Web & Mobile",
    body: "Buka Hermes di web, iOS, atau Android dengan akun Nous pribadimu. Telegram opsional.",
  },
  {
    icon: KeyRound,
    title: "Pilihan model AI",
    body: (
      <>
        Pilih model lewat {ROUTER_LINK} atau gunakan API key sendiri. Pemakaian AI ditagih terpisah.
      </>
    ),
  },
  {
    icon: Box,
    title: "Lingkungan terisolasi",
    body: "Setiap pelanggan mendapat container dan volume penyimpanan sendiri. Jaringan antarpelanggan terpisah.",
  },
  {
    icon: SquareTerminal,
    title: "Akses terminal",
    body: "Hermes bisa menjalankan perintah shell di dalam container agenmu tanpa akses ke server host. Web Console belum tersedia.",
  },
  {
    icon: DatabaseBackup,
    title: "Backup & pemulihan",
    body: "Cek catatan backup di halaman agen. Untuk pemulihan, buat tiket Bantuan dengan nama agen dan tanggal backup.",
  },
]

const EN_FEATURES = [
  { icon: Server, title: "Managed hosting", body: "Check your agent’s status and restart it from the dashboard. We handle the server." },
  { icon: Smartphone, title: "Web and mobile", body: "Use your personal Nous account on the web, iOS or Android. Connect Telegram if you like." },
  {
    icon: KeyRound,
    title: "Model choice",
    body: (
      <>
        Choose a model through {ROUTER_LINK} or use your own API key. AI usage is billed separately.
      </>
    ),
  },
  { icon: Box, title: "Isolated environment", body: "Each customer gets a separate container, storage volume and network." },
  { icon: SquareTerminal, title: "Shell access", body: "Hermes can run commands inside its container without accessing the host. Web Console is not available yet." },
  { icon: DatabaseBackup, title: "Backup and recovery", body: "Review backup history on the agent page and request a restore through support." },
]

export function Features({ en = false }: { en?: boolean } = {}) {
  const headline = en ? "Focus on your agent, not the server." : "Fokus pada AI, bukan server."
  return (
    <Section
      id="fitur"
      label={en ? "Features" : "Fitur"}
      title={<span className="statement">{headline.split(" ").map(word => (
        <span key={word}>{word} </span>
      ))}</span>}
      intro={en ? "What you can manage from your dashboard." : "Semua yang kamu perlukan untuk menjalankan Hermes."}
    >
      <UpdraftEdge />
      <div className="relative grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-3">
        {(en ? EN_FEATURES : FEATURES).map(({ icon: Icon, title, body }) => (
          <article key={title} className="pt-2">
            <div className="mb-3 flex items-center gap-3">
              <Icon aria-hidden className="size-5" />
              <span aria-hidden="true" className="h-px flex-1 bg-border" />
            </div>
            <h3 className="type-section">{title}</h3>
            <p className="mt-2 text-muted-foreground">{body}</p>
          </article>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        <p className="text-muted-foreground">{en ? "Custom domains are not yet available." : "Domain sendiri belum tersedia. Verifikasi DNS masih dalam rencana."}</p>
        <a className="hit-area relative inline-flex items-center gap-2 font-medium hover:text-muted-foreground" href={SITE.docsUrl}>
          {en ? "Technical docs (ID)" : "Dokumentasi teknis"} <ArrowRight aria-hidden className="size-4" />
        </a>
      </div>
    </Section>
  )
}
