import type { ReactNode } from "react"
import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ctaHref } from "@/lib/site"

const ROUTER_LINK = (
  <a href="https://router.nibie.app/models" className="ui-link">
    NibieRouter
  </a>
)

const STEPS: { title: string; body: ReactNode }[] = [
  {
    title: "Buat akun",
    body: "Setujui ketentuan dan daftar dengan Google atau email. Untuk email, masukkan kode verifikasi yang kami kirim.",
  },
  {
    title: "Buat agen dan hubungkan provider AI",
    body: (
      <>
        Beri nama agen dan pilih paket. Untuk paket berbayar, gunakan saldo atau QRIS. {ROUTER_LINK} terhubung otomatis. Kamu bisa memakai API key sendiri setelah agen aktif.
      </>
    ),
  },
  {
    title: "Mulai gunakan Hermes",
    body: "Aktifkan akses Web & Mobile dan verifikasi akun Nous pribadimu. Kirim pesan pertama di web atau aplikasi Hermes Mobile. Telegram opsional.",
  },
]

const EN_STEPS: { title: string; body: ReactNode }[] = [
  { title: "Create an account", body: "Accept the terms and sign up with Google or email. If you choose email, enter the code we send you." },
  {
    title: "Set up your agent",
    body: (
      <>
        Name your agent, choose a plan and pay with your wallet or QRIS. {ROUTER_LINK} connects automatically. You can switch to your own provider key once the agent is running.
      </>
    ),
  },
  { title: "Send your first message", body: "Enable Web & Mobile and verify your personal Nous account. Open Hermes on the web or in Hermes Mobile and send a message. Telegram is optional." },
]

export function HowItWorks({ en = false }: { en?: boolean } = {}) {
  const steps = en ? EN_STEPS : STEPS
  return (
    <section className="chapters py-8" id="cara-kerja" aria-labelledby="how-title">
      <div className="cloud-container" id="how">
        <div className="chapter-track grid gap-6 lg:grid-cols-[2fr_3fr] lg:gap-10">
          <header className="self-start">
            <p className="type-label text-muted-foreground">{en ? "How it works" : "Cara kerja"}</p>
            <h2 className="type-h2 mt-2 text-balance" id="how-title">
              {en ? "From sign-up to your first reply" : "Dari daftar sampai balasan pertama"}
            </h2>
            <figure className="first-reply mt-6 grid gap-3 text-sm">
              <figcaption className="type-label text-muted-foreground">
                {en ? "Example conversation" : "Contoh percakapan"}
              </figcaption>
              <p className="max-w-[85%] justify-self-end rounded-md bg-secondary px-4 py-3">
                {en
                  ? "Sort my tasks by day. Send the invoice tomorrow and check stock today."
                  : "Urutkan tugasku per hari. Besok kirim tagihan, hari ini cek stok."}
              </p>
              <div className="reply max-w-[85%] justify-self-start rounded-md border bg-card px-4 py-3">
                <p className="type-label">Hermes</p>
                <p className="mt-1">{en ? "Check stock today." : "Hari ini, cek stok."}</p>
                <p>{en ? "Send the invoice tomorrow." : "Besok, kirim tagihan."}</p>
              </div>
            </figure>
          </header>
          <ol className="setup-steps relative grid gap-6 self-center">
            {steps.map(({ title, body }, index) => (
              <li key={title} className="relative grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1">
                {index < steps.length - 1 && <span aria-hidden className="step-line" />}
                <span aria-hidden className="type-mono relative row-span-2 grid size-8 place-items-center rounded-full border bg-card">0{index + 1}</span>
                <h3 className="type-section">{title}</h3>
                <p className="col-start-2 text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button asChild size="lg">
            <a href={ctaHref("Buat AI Agent")}>{en ? "Create an agent" : "Buat AI Agent"} <ArrowRight aria-hidden /></a>
          </Button>
          <p className="text-sm text-muted-foreground">
            {en ? "Paid model usage is billed separately." : "Pemakaian model berbayar ditagih terpisah."}
          </p>
        </div>
      </div>
    </section>
  )
}
