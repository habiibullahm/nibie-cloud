import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { pilotContactHref } from "@/lib/site"

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="hero-grid-bg pointer-events-none absolute inset-x-0 top-0 h-[760px]" />
      <div className="relative mx-auto grid max-w-[1120px] items-center gap-12 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:pb-20">
        <div className="min-w-0">
          <Badge className="hc-rise">
            <span aria-hidden className="size-1.5 rounded-full bg-foreground" />
            Pilot bisnis · maksimal 5 pelanggan
          </Badge>
          <h1 className="type-display hc-rise hc-rise-1 mt-4">Asisten AI untuk bisnis, siap siang dan malam</h1>
          <p className="type-lead hc-rise hc-rise-2 mt-6 max-w-[52ch] text-muted-foreground">
            Kami bantu menyiapkan Hermes untuk satu tugas usahamu. Coba dengan FAQ, konten pemasaran, ringkasan harian, atau panduan SOP.
          </p>
          <div className="hc-rise hc-rise-3 mt-6 flex flex-wrap gap-3">
            <Button asChild><a href={pilotContactHref()}>Tanya setup bisnis</a></Button>
            <Button asChild variant="outline"><a href="#paket-berbayar">Lihat paket pribadi</a></Button>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">Setup Rp 100.000 sekali. Hosting + Kredit AI Rp 50.000 per 30 hari. Konfirmasi kapasitas terlebih dahulu.</p>
          <ul className="hc-rise hc-rise-4 mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[0.8125rem] text-muted-foreground">
            <li>1 container per pelanggan</li>
            <li>Webapp + Hermes Mobile</li>
            <li>Telegram opsional</li>
          </ul>
        </div>
        <InstancePanel />
      </div>
    </section>
  )
}

/** Illustration only: static example values, labelled as such. */
function InstancePanel() {
  return (
    <aside aria-label="Contoh tugas asisten" className="hc-rise hc-rise-panel rounded-md border bg-card">
      <h2 className="type-label border-b p-4 text-muted-foreground">Contoh tugas · FAQ produk</h2>
      <dl className="grid gap-5 p-5">
        <div className="grid gap-2">
          <dt className="type-label text-muted-foreground">Pertanyaan</dt>
          <dd className="font-heading text-xl font-semibold">Kalau pesan hari Jumat sore, kapan dikirim?</dd>
        </div>
        <div className="grid gap-2">
          <dt className="type-label text-muted-foreground">Catatan toko</dt>
          <dd>Pengiriman Senin sampai Jumat. Pesanan setelah pukul 14.00 diproses pada hari kerja berikutnya.</dd>
        </div>
        <div className="grid gap-2 rounded-sm border bg-background p-4">
          <dt className="type-label text-muted-foreground">Draf untuk ditinjau</dt>
          <dd>Kalau pesanan masuk setelah pukul 14.00 hari Jumat, kami proses pada hari kerja berikutnya.</dd>
        </div>
      </dl>
    </aside>
  )
}
