import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ctaHref, FREE_TRIAL_DEADLINE } from "@/lib/site"
import { Section } from "./section"

const STEPS = [
  {
    title: "Buat akun",
    body: "Setujui ketentuan, lalu daftar dengan Google atau email. Jika memakai email, masukkan kode verifikasi yang kami kirim.",
  },
  {
    title: "Buat agen dan hubungkan provider AI",
    body: "Beri nama agen dan pilih paket. Bayar paket berbayar lewat saldo atau QRIS. NibieRouter terhubung otomatis. Kamu bisa memakai API key sendiri setelah agen aktif.",
  },
  {
    title: "Mulai gunakan Hermes",
    body: "Aktifkan akses Web & Mobile dan verifikasi akun Nous pribadimu. Kirim pesan pertama di web atau aplikasi Hermes Mobile. Telegram opsional.",
  },
]

export function HowItWorks() {
  return (
    <Section id="cara-kerja" label="Cara kerja" title="Dari daftar sampai balasan pertama">
      <ol className="grid gap-6 md:grid-cols-3">
        {STEPS.map(({ title, body }, index) => (
          <li key={title} className="grid content-start gap-2 border-t pt-4">
            <span aria-hidden className="type-mono text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
            <h3 className="type-section">{title}</h3>
            <p className="text-muted-foreground">{body}</p>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button asChild size="lg" className="text-base">
          <a href={ctaHref("Buat AI Agent")}>Buat AI Agent <ArrowRight aria-hidden /></a>
        </Button>
        <p className="text-sm text-muted-foreground">
          Starter Free tersedia selama ada slot hingga {FREE_TRIAL_DEADLINE}. Pemakaian model berbayar ditagih terpisah.
        </p>
      </div>
    </Section>
  )
}
